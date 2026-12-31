/** Companions: people in the player's city who agree to come along. They add power, take a share of the loot, and can be hurt. */
import { chargeLiquid } from '../core/ledger.js';
import { SimError, ensureWorldSimState } from '../core/state.js';
import { findCity } from '../core/world-data.js';
import { HERO_NPCS, findHero, getNpcPersona } from './character-data.js';
import { findLocalNpc, localNpcsForCity, portraitForHero } from './local-npcs.js';
import { adjustAffinity, adjustFavor, npcCityOf, pushWorldFeed, recordNpcMemory, roll } from './npc-interactions/shared.js';
import { isEscorted } from './town-jobs.js';
import { getNpcDynamicState } from './world-sim.js';

export const PARTY_SIZE = 2;
const TRIP_DAYS = 15;
const REST_DAYS = 10;
/** From here on people come as friends: no fee, a smaller share. */
const FRIEND_AFFINITY = 50;
const SHARE_PCT = { friend: 15, hired: 20 };
/** Fighting together brings people closer, but one trip only by so much. */
const BOND = { perWin: 2, perTrip: 10 };
const WOUND = { chancePct: 50, chanceWithHealerPct: 25, healDays: 12, careDays: 5 };

/** Affinity each temperament asks for. Those who love a fight need little persuading. */
const HERO_NEEDS = { martial: 10, pragmatic: 10, righteous: 20, proud: 30, scheming: 35 };
/** A hero more than one realm above the player only comes for a close friend. */
const FAR_ABOVE_AFFINITY = 60;

/** Small numbers on purpose: fights turn on a few points, and two strong friends must not carry a whole realm. */
const LOCAL_ROLES = {
  guard: { power: 4, affinity: 0 },
  sword: { power: 4, affinity: 0 },
  monk: { power: 3, affinity: 0 },
  beast: { power: 3, affinity: 0 },
  youth: { power: 2, affinity: 0 },
  elder: { power: 3, affinity: 15 },
  healer: { power: 2, affinity: 10 },
  merchant: { power: 1, affinity: 20 },
  scholar: { power: 1, affinity: 20 },
};

const today = (state) => Math.trunc(Number(state.clock?.dayIndex) || 0);
const cityHere = (state) => Number(state.player?.currentCityId ?? 1);
const realmTierOf = (state) => Math.max(0, Math.min(5, Math.trunc(Number(state.cultivation?.realmTier) || 0)));
const affinityOf = (state, npcId) => Math.trunc(Number(state.social?.affinity?.[npcId]) || 0);
const isRetainer = (state, npcId) => (state.social?.retainers ?? []).some((r) => Number(r.npcId) === npcId);
const isSpouse = (state, npcId) => Number(state.worldSim?.lineage?.spouseNpcId) === npcId;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function partyOf(state) {
  state.party ??= {};
  state.party.members ??= [];
  state.party.wounded ??= [];
  state.party.restUntil ??= {};
  return state.party;
}

/** People walking with the player. A disciple already lends power as a disciple, so they do not count twice. */
export function companionsOf(state) {
  return (state.party?.members ?? []).filter((member) => !isRetainer(state, member.npcId));
}

export function isCompanion(state, npcId) {
  return companionsOf(state).some((member) => member.npcId === Number(npcId));
}

export function partyPower(state) {
  return companionsOf(state).reduce((sum, member) => sum + member.power, 0);
}

/** A named hero or a townsperson, in one shape. */
function findPerson(npcId) {
  const id = Number(npcId);
  const hero = findHero(id);
  if (hero) return { id, hero, nameVi: hero.nameVi, titleVi: hero.titleVi, portrait: portraitForHero(hero) };
  const local = findLocalNpc(id);
  if (!local) throw new SimError('party.unknown', 'Không tìm thấy người này.');
  return { id, local, nameVi: local.nameVi, titleVi: local.titleVi, portrait: local.portrait };
}

function isInCity(state, person) {
  const cityId = person.hero ? npcCityOf(ensureWorldSimState(state), person.hero) : person.local.cityId;
  return cityId === cityHere(state);
}

function heroTerms(state, hero, affinity) {
  const persona = getNpcPersona(hero.id).code;
  const npc = getNpcDynamicState(state, hero.id);
  const above = npc.realmTier - realmTierOf(state);
  const skill = (hero.stats?.war ?? 50) * 0.04 + (hero.stats?.ldr ?? 50) * 0.015;
  const fee = (60 + npc.realmTier * 60) * (1 - affinity / FRIEND_AFFINITY) * (persona === 'pragmatic' ? 1.3 : 1);
  return {
    power: clamp(Math.round(skill + above), 3, 7),
    needs: above > 1 ? FAR_ABOVE_AFFINITY : HERO_NEEDS[persona],
    needsVi: above > 1 ? 'Tu vi cao hơn ngươi nhiều' : 'Chưa đủ thân',
    fee,
    refusalVi: npc.isNemesis ? 'Đang thù ghét ngươi' : npc.escortPending ? 'Đang lo độ kiếp' : '',
  };
}

function localTerms(state, local, affinity) {
  const role = LOCAL_ROLES[local.role] ?? LOCAL_ROLES.scholar;
  return {
    power: Math.max(1, role.power - Math.floor(realmTierOf(state) / 2)),
    needs: role.affinity,
    needsVi: 'Chưa đủ thân',
    fee: (20 + role.power * 5) * (1 - affinity / FRIEND_AFFINITY),
    refusalVi: local.placeKind ? 'Phải trông quán' : local.isGovernor ? 'Bận việc trong vùng' : '',
  };
}

/** What it takes to bring someone along now. `refusalVi` is empty when they would say yes. */
export function companionTerms(state, npcId) {
  const person = findPerson(npcId);
  const affinity = affinityOf(state, person.id);
  const spouse = isSpouse(state, person.id);
  const terms = person.hero ? heroTerms(state, person.hero, affinity) : localTerms(state, person.local, affinity);
  const { members = [], wounded = [], restUntil = {} } = state.party ?? {};
  const restDays = (restUntil[person.id] ?? 0) - today(state);
  const refusals = [
    [isRetainer(state, person.id), 'Đã là môn đồ, vốn luôn góp sức'],
    [members.some((m) => m.npcId === person.id), 'Đang đi cùng ngươi'],
    [isEscorted(state, person.id), 'Đang nhờ ngươi hộ tống'],
    [(state.notices?.list ?? []).some((n) => n.status === 'taken' && n.takerId === person.id), 'Đang làm việc theo tờ thưởng của ngươi'],
    [wounded.some((w) => w.npcId === person.id), 'Đang dưỡng thương'],
    [!isInCity(state, person), 'Không ở thành này'],
    [terms.refusalVi, terms.refusalVi],
    [restDays > 0, `Vừa đi về, còn nghỉ ${restDays} ngày`],
    [!spouse && affinity < terms.needs, `${terms.needsVi}, cần hảo cảm ${terms.needs} (đang ${affinity})`],
    [members.length >= PARTY_SIZE, `Đã đủ ${PARTY_SIZE} người đi cùng`],
  ];
  const isFriend = spouse || affinity >= FRIEND_AFFINITY;
  return {
    person,
    power: terms.power,
    fee: isFriend ? 0 : Math.max(10, Math.round(terms.fee / 10) * 10),
    sharePct: spouse ? 0 : isFriend ? SHARE_PCT.friend : SHARE_PCT.hired,
    refusalVi: refusals.find(([applies]) => applies)?.[1] ?? '',
  };
}

const shareText = (sharePct) => (sharePct > 0 ? `chia ${sharePct}% linh thạch` : 'không chia phần');
const termsText = ({ power, sharePct }) => `+${power} chiến lực, ${shareText(sharePct)}, đi ${TRIP_DAYS} ngày`;

/** The invitation as a row command, or null when they would refuse. */
export function inviteCommand(state, npcId, terms = companionTerms(state, npcId)) {
  if (terms.refusalVi) return null;
  return {
    id: `party:invite:${terms.person.id}`,
    label: 'Rủ đi cùng',
    kind: 'Secondary',
    requiresQuantity: false,
    hasPreview: true,
    cost: terms.fee > 0 ? `${terms.fee} linh thạch` : 'không lấy công',
  };
}

/** One fact line for someone's own page. */
export function companionFact(state, npcId) {
  const terms = companionTerms(state, npcId);
  return { label: 'Rủ đi cùng', value: terms.refusalVi || `Nhận lời: ${termsText(terms)}` };
}

function invite(state, npcId) {
  const terms = companionTerms(state, npcId);
  const { person, power, fee, sharePct, refusalVi } = terms;
  if (refusalVi) throw new SimError('party.refused', `${person.nameVi} không đi được. ${refusalVi}.`);
  if (fee > 0) {
    if ((state.ledger?.liquid ?? 0) < fee) throw new SimError('party.cash_low', `${person.nameVi} xin ${fee} linh thạch tiền công, ngươi chưa đủ.`);
    chargeLiquid(state, fee, 'PARTY.FEE', `Tiền công mời ${person.nameVi}`, 'character');
  }
  const day = today(state);
  partyOf(state).members.push({ npcId: person.id, power, sharePct, joinedDay: day, untilDay: day + TRIP_DAYS, bond: 0 });
  recordNpcMemory(state, person.id, 'party', `Nhận lời đi cùng ngươi từ ${findCity(cityHere(state)).nameVi}.`);
  return { message: `${person.nameVi} nhận lời đi cùng: ${termsText(terms)}${fee > 0 ? `, tiền công ${fee} linh thạch` : ''}.`, daysAdvanced: 0 };
}

function leave(state, npcId, restDays) {
  const party = partyOf(state);
  party.members = party.members.filter((member) => member.npcId !== npcId);
  party.restUntil[npcId] = today(state) + restDays;
}

function dismiss(state, npcId) {
  const id = Number(npcId);
  if (!(state.party?.members ?? []).some((member) => member.npcId === id)) throw new SimError('party.absent', 'Người này không đi cùng ngươi.');
  leave(state, id, REST_DAYS);
  return { message: `${findPerson(id).nameVi} chắp tay từ biệt, hẹn dịp khác lại đi cùng.`, daysAdvanced: 0 };
}

function payCare(state, npcId) {
  const party = partyOf(state);
  const wound = party.wounded.find((entry) => entry.npcId === Number(npcId));
  if (!wound || wound.isCaredFor) throw new SimError('party.no_care', 'Người này không cần ngươi lo thuốc nữa.');
  const { nameVi } = findPerson(npcId);
  if ((state.ledger?.liquid ?? 0) < wound.careCost) throw new SimError('party.cash_low', `Tiền thuốc cho ${nameVi} là ${wound.careCost} linh thạch, ngươi chưa đủ.`);
  chargeLiquid(state, wound.careCost, 'PARTY.CARE', `Tiền thuốc cho ${nameVi}`, 'character');
  wound.isCaredFor = true;
  adjustAffinity(state, wound.npcId, 8);
  adjustFavor(state, wound.npcId, 5);
  recordNpcMemory(state, wound.npcId, 'party_care', 'Được ngươi lo thuốc thang chu đáo khi bị thương.');
  return { message: `Ngươi lo thuốc cho ${nameVi}. Hảo cảm +8, ân tình +5.`, daysAdvanced: 0 };
}

/**
 * Splits coins won with companions. Returns what is left for the player and a sentence for the result.
 * `isWin` also brings the companions closer.
 */
export function sharePartyLoot(state, cash, { isWin = true } = {}) {
  const parts = [];
  let left = Math.max(0, Math.round(cash));
  const total = left;
  for (const member of companionsOf(state)) {
    const share = Math.round((total * member.sharePct) / 100);
    left -= share;
    if (isWin && member.bond < BOND.perTrip) {
      member.bond += BOND.perWin;
      adjustAffinity(state, member.npcId, BOND.perWin);
    }
    if (share > 0) parts.push(`${findPerson(member.npcId).nameVi} ${share}`);
  }
  return { cash: left, noteVi: parts.length > 0 ? ` Chia phần: ${parts.join(', ')} linh thạch.` : '' };
}

/** After a lost fight one companion may be hurt and has to stop. Returns a sentence, or ''. */
export function riskCompanion(state, placeVi) {
  const members = companionsOf(state);
  if (members.length === 0) return '';
  const hasHealer = members.some((member) => findLocalNpc(member.npcId)?.role === 'healer');
  if (roll(state, 1, 100) > (hasHealer ? WOUND.chanceWithHealerPct : WOUND.chancePct)) return '';
  const { npcId } = members[roll(state, 0, members.length - 1)];
  const careCost = layUp(state, npcId, 'Bị thương vì đi cùng ngươi', `Bị thương khi đi cùng ngươi ở ${placeVi}.`);
  return ` ${findPerson(npcId).nameVi} bị thương, phải dừng bước. Tiền thuốc ${careCost} linh thạch, lo trong ${WOUND.careDays} ngày.`;
}

/** Puts someone to bed for the player's sake. Returns what their medicine costs. */
function layUp(state, npcId, causeVi, memoryVi) {
  const day = today(state);
  const careCost = 40 + realmTierOf(state) * 60;
  leave(state, npcId, WOUND.healDays);
  partyOf(state).wounded.push({ npcId, careCost, causeVi, careUntil: day + WOUND.careDays, healsDay: day + WOUND.healDays });
  recordNpcMemory(state, npcId, 'party_wound', memoryVi);
  return careCost;
}

/** Someone hurt while working for the player rather than walking with them. Returns a sentence. */
export function hurtHelper(state, npcId, causeVi) {
  const careCost = layUp(state, npcId, causeVi, `${causeVi}.`);
  return ` ${findPerson(npcId).nameVi} bị thương, tiền thuốc ${careCost} linh thạch, lo trong ${WOUND.careDays} ngày.`;
}

/** Not in the party, not nursing a wound, not resting from a trip, and not an enemy. */
export function isFreeToHelp(state, npcId) {
  const { members = [], wounded = [], restUntil = {} } = state.party ?? {};
  return !isRetainer(state, npcId) && !(restUntil[npcId] > today(state))
    && ![...members, ...wounded].some((entry) => entry.npcId === npcId)
    && !(findHero(npcId) && getNpcDynamicState(state, npcId).isNemesis);
}

/** Ends trips that ran out, and remembers who was left to nurse a wound alone. Idempotent within a day. */
export function tickParty(state) {
  if (!state.party) return;
  const party = partyOf(state);
  const day = today(state);
  const here = cityHere(state);
  party.members = companionsOf(state);
  for (const { npcId, untilDay } of party.members) {
    if (untilDay > day) continue;
    leave(state, npcId, REST_DAYS);
    pushWorldFeed(state, { kind: 'party', cityId: here, npcId, titleVi: 'Chia tay bạn đường', bodyVi: `${findPerson(npcId).nameVi} đã đi trọn ${TRIP_DAYS} ngày cùng ngươi, nay về lo việc riêng.` });
  }
  for (const entry of party.wounded) {
    if (entry.isCaredFor || entry.careUntil >= day) continue;
    entry.isCaredFor = true;
    adjustAffinity(state, entry.npcId, -12);
    recordNpcMemory(state, entry.npcId, 'party_abandoned', 'Bị thương vì ngươi mà không được đoái hoài.');
    pushWorldFeed(state, { kind: 'party', cityId: here, npcId: entry.npcId, titleVi: 'Người giúp ngươi lạnh lòng', bodyVi: `${findPerson(entry.npcId).nameVi} tự lo thuốc thang, trách ngươi vô tình. Hảo cảm -12.`, tone: 'warn' });
  }
  party.wounded = party.wounded.filter((wound) => wound.healsDay > day);
  for (const [npcId, until] of Object.entries(party.restUntil)) if (until <= day) delete party.restUntil[npcId];
  // Heroes wander on their own; those in the party stay at the player's side.
  const { npcLocations } = ensureWorldSimState(state);
  for (const { npcId } of party.members) if (findHero(npcId)) npcLocations[npcId] = here;
}

/** Wounded companions still waiting for the player to pay for medicine. */
export function awaitingCare(state) {
  return (state.party?.wounded ?? []).filter((wound) => !wound.isCaredFor && wound.careUntil >= today(state))
    .map((wound) => ({ npcId: wound.npcId, nameVi: findPerson(wound.npcId).nameVi, careCost: wound.careCost, causeVi: wound.causeVi ?? 'Bị thương vì đi cùng ngươi', daysRemaining: wound.careUntil - today(state) }));
}

const simpleCommand = (id, label, kind, cost, isQuick = true) => ({ id, label, kind, requiresQuantity: false, hasPreview: true, cost, isQuick });

function personRow(person, cells, extra) {
  return { key: `party:${person.id}`, title: person.nameVi, cells: [person.nameVi, ...cells], portrait: person.portrait, commands: [], details: [], isMuted: false, tags: ['party'], ...extra };
}

/** Who is along, who is hurt, and who could be asked here. Read-only. */
export function renderPartySection(state) {
  const day = today(state);
  const here = cityHere(state);
  const memberRows = companionsOf(state).map((member) => {
    const person = findPerson(member.npcId);
    return personRow(person, [`+${member.power} chiến lực`, shareText(member.sharePct), `còn ${member.untilDay - day} ngày`], {
      commands: [simpleCommand(`party:leave:${person.id}`, 'Chia tay', 'Secondary', null)],
      flag: { text: 'Đang đi cùng', tone: 'good' },
      details: [{ label: 'Thân phận', value: person.titleVi }],
    });
  });
  const careRows = awaitingCare(state).map((wound) => {
    const person = findPerson(wound.npcId);
    return personRow(person, [wound.causeVi, `còn ${wound.daysRemaining} ngày để lo thuốc`, ''], {
      commands: [simpleCommand(`party:care:${person.id}`, 'Lo thuốc', 'Primary', `${wound.careCost} linh thạch`)],
      flag: { text: 'Bị thương', tone: 'danger' },
      details: [{ label: 'Nếu bỏ mặc', value: 'Hảo cảm -12' }],
    });
  });
  const sim = ensureWorldSimState(state);
  const asked = [
    ...HERO_NPCS.filter((hero) => npcCityOf(sim, hero) === here),
    ...localNpcsForCity(here).filter((local) => !local.placeKind && !local.isGovernor),
  ]
    .filter((npc) => !isRetainer(state, npc.id) && !isCompanion(state, npc.id))
    .map((npc) => companionTerms(state, npc.id))
    .sort((a, b) => Number(Boolean(a.refusalVi)) - Number(Boolean(b.refusalVi)) || b.power - a.power);
  const askRows = asked.map((terms) => {
    const command = inviteCommand(state, terms.person.id, terms);
    return personRow(terms.person, [`+${terms.power} chiến lực`, terms.refusalVi || shareText(terms.sharePct), ''], {
      commands: command ? [{ ...command, isQuick: true }] : [],
      details: [{ label: 'Thân phận', value: terms.person.titleVi }, { label: 'Điều kiện', value: terms.refusalVi || termsText(terms) }],
      isMuted: !command,
      isMore: true,
    });
  });
  const members = memberRows.length;
  return {
    heading: `Người đi cùng (${members}/${PARTY_SIZE})`,
    columns: ['Người', 'Góp sức', 'Chia phần', 'Thời hạn'],
    rows: [...careRows, ...memberRows, ...askRows],
    moreLabel: `Rủ người ở ${findCity(here).nameVi}`,
    emptyText: 'Ngươi đang đi một mình.',
    viewMode: 'DefaultTable',
  };
}

export function previewPartyCommand(state, commandId) {
  const [, action, npcId] = String(commandId).split(':');
  const { nameVi } = findPerson(npcId);
  if (action === 'invite') {
    const terms = companionTerms(state, npcId);
    return terms.refusalVi ? `${nameVi} không đi được. ${terms.refusalVi}.` : `${nameVi} góp ${termsText(terms)}. Thua trận họ có thể bị thương.`;
  }
  if (action === 'care') return `Trả tiền thuốc cho ${nameVi}: hảo cảm +8, ân tình +5. Bỏ mặc thì hảo cảm -12.`;
  return `Chia tay ${nameVi}. Họ nghỉ ${REST_DAYS} ngày rồi mới đi tiếp được.`;
}

/** `party:<invite|leave|care>:<npcId>` */
export function executePartyCommand(state, commandId) {
  const [, action, npcId] = String(commandId).split(':');
  if (action === 'invite') return invite(state, npcId);
  if (action === 'leave') return dismiss(state, npcId);
  if (action === 'care') return payCare(state, npcId);
  throw new SimError('party.unknown_command', `Lệnh không hợp lệ: ${commandId}`);
}
