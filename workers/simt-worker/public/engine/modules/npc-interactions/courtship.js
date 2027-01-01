/**
 * NPC courtship: hero NPCs who already care about the player may take the first step.
 *
 * Two stages, both delivered as `npcProposals` entries:
 *   - `courtship_gift`    (affinity >= COURTSHIP_MIN_AFFINITY): a token of affection with a real item.
 *   - `courtship_propose` (affinity >= PROPOSE_MIN_AFFINITY):   an offer to become dao companions.
 *
 * Eligibility is grounded in gender preference, reach (only familiar/co-located NPCs write), life state,
 * existing bonds, grudges, companion capacity, affinity, cooldowns and realm gap.
 * Pure ES2022, browser-safe. Never imports `proposals.js` (that module imports this one).
 */
import { SimError, ensureCultivationState, ensureWorldSimState } from '../../core/state.js';
import { logChronicle } from '../../core/state-utils.js';
import { HERO_NPCS, findHero, getNpcPersona } from '../character-data.js';
import { findItem } from '../economy-data.js';
import { adjustNpcGrudge, ensureNpcStates } from '../world-sim.js';
import { MAX_COMPANIONS, activeBonds, ensureCompanionState, heroRealmTier, makeBond, syncPrimary } from '../companion/core.js';
import { int, roll, addBagItem, adjustAffinity, recordNpcMemory, pushWorldFeed, npcCityOf, npcMayReachPlayer } from './shared.js';

export const COURTSHIP_MIN_AFFINITY = 35;
export const PROPOSE_MIN_AFFINITY = 60;
export const COURTSHIP_COOLDOWN_DAYS = 25;
export const COURTSHIP_SOFT_DECLINE_COOLDOWN_DAYS = 45;
export const COURTSHIP_PROPOSE_DECLINE_COOLDOWN_DAYS = 90;
export const COURTSHIP_MAX_GRUDGE = 40;
export const COURTSHIP_MAX_REALM_GAP = 2;
/** A deep enough bond bridges any realm gap. */
export const COURTSHIP_REALM_GAP_AFFINITY_OVERRIDE = 55;
export const COURTSHIP_KINDS = Object.freeze(['courtship_gift', 'courtship_propose']);

/** Gifts keyed by the suitor's gender; ids are real `economy-data.js` items resolved through `findItem`. */
const GIFT_IDS_BY_GENDER = {
  female: [102, 110, 25],
  male: [11, 28, 30]
};

const GENTLE_PERSONAS = new Set(['kind', 'gentle', 'righteous']);
const SPITEFUL_PERSONAS = new Set(['proud', 'scheming']);

export function isCourtshipKind(kind) {
  return COURTSHIP_KINDS.includes(kind);
}

export function normalizeCourtshipPreference(pref) {
  const v = String(pref ?? '').trim().toLowerCase();
  return v === 'any' || v === 'same' ? v : 'opposite';
}

function normalizeGender(g) {
  return String(g ?? '').trim().toLowerCase() === 'female' ? 'female' : 'male';
}

export function genderMatchesPreference(playerGender, npcGender, preference = 'opposite') {
  const pref = normalizeCourtshipPreference(preference);
  if (pref === 'any') return true;
  const player = normalizeGender(playerGender);
  const npc = normalizeGender(npcGender);
  return pref === 'same' ? player === npc : player !== npc;
}

function dayNowOf(state) {
  return Math.max(0, int(state?.clock?.dayIndex, 0));
}

function readAffinity(state, npcId) {
  const book = state?.social?.affinity;
  if (!book || typeof book !== 'object') return 0;
  return int(book[npcId] ?? book[String(npcId)], 0);
}

function readNpcState(state, npcId) {
  const states = state?.worldSim?.npcStates;
  if (!states || typeof states !== 'object') return null;
  return states[npcId] ?? states[String(npcId)] ?? null;
}

function liveNpcState(sim, npcId) {
  ensureNpcStates(sim);
  return sim.npcStates[npcId] ?? sim.npcStates[String(npcId)] ?? null;
}

function isBondedTo(state, npcId) {
  const id = int(npcId, 0);
  if (int(state?.worldSim?.lineage?.spouseNpcId, 0) === id) return true;
  return activeBonds(state).some((b) => int(b.npcId, 0) === id);
}

/** Strictly read-only eligibility check (apart from the shape guard inside `npcMayReachPlayer`). */
export function isCourtshipEligible(state, npc, options = {}) {
  if (!npc || int(npc.id, 0) <= 0 || !npc.nameVi) return false;
  if (npc.gender !== 'male' && npc.gender !== 'female') return false;
  if (npc.isDynamic && int(npc.ageYears ?? 18, 18) < 18) return false;

  const preference = options.preference ?? state?.player?.courtshipPreference;
  if (!genderMatchesPreference(state?.player?.gender, npc.gender, preference)) return false;
  if (options.skipReachCheck !== true && !npcMayReachPlayer(state, npc.id)) return false;

  const npcState = readNpcState(state, npc.id);
  if (npcState?.alive === false || npcState?.dead === true) return false;
  if (npc.isDynamic && (npc.alive === false || npc.dead === true)) return false;
  if (isBondedTo(state, npc.id)) return false;
  if (npcState?.bloodFeud === true || int(npcState?.grudge, 0) >= COURTSHIP_MAX_GRUDGE) return false;
  if (activeBonds(state).length >= MAX_COMPANIONS) return false;

  const affinity = readAffinity(state, npc.id);
  if (affinity < COURTSHIP_MIN_AFFINITY) return false;

  const dayNow = dayNowOf(state);
  if (npcState?.courtshipCooldownUntil != null && dayNow < int(npcState.courtshipCooldownUntil, 0)) return false;
  if (npcState?.lastCourtshipDay != null && dayNow - int(npcState.lastCourtshipDay, 0) < COURTSHIP_COOLDOWN_DAYS) return false;

  const playerTier = int(state?.cultivation?.realmTier, 0);
  const npcTier = npcState?.realmTier != null ? int(npcState.realmTier, playerTier)
    : (npc.realmNameVi ? heroRealmTier(npc) : playerTier);
  if (Math.abs(npcTier - playerTier) > COURTSHIP_MAX_REALM_GAP && affinity < COURTSHIP_REALM_GAP_AFFINITY_OVERRIDE) return false;
  return true;
}

/**
 * Highest-affinity eligible hero not already holding a proposal. Only hero NPCs qualify: reach,
 * portraits, dialogue and companion bonds are all keyed to `HERO_NPCS`. Ties break through `roll`.
 */
export function pickCourtshipCandidate(state, sim, usedNpcIds = new Set()) {
  const used = usedNpcIds instanceof Set ? usedNpcIds : new Set(usedNpcIds || []);
  const eligible = HERO_NPCS.filter((h) => !used.has(h.id) && isCourtshipEligible(state, h));
  if (eligible.length === 0) return null;
  let best = -1;
  for (const h of eligible) best = Math.max(best, readAffinity(state, h.id));
  const top = eligible.filter((h) => readAffinity(state, h.id) === best);
  return top.length === 1 ? top[0] : top[roll(state, 0, top.length - 1)];
}

function honorifics(state, npc, personaCode) {
  const playerFemale = normalizeGender(state?.player?.gender) === 'female';
  const npcFemale = normalizeGender(npc.gender) === 'female';
  const address = playerFemale ? 'tiên tử' : 'công tử';
  let self;
  if (personaCode === 'proud') self = npcFemale ? 'bổn cô nương' : 'bổn tọa';
  else if (personaCode === 'martial') self = 'ta';
  else self = npcFemale ? 'thiếp' : 'tại hạ';
  return { address, self };
}

function pickGift(state, npc) {
  const ids = GIFT_IDS_BY_GENDER[normalizeGender(npc.gender)];
  const items = ids.map((id) => findItem(id)).filter(Boolean);
  if (items.length === 0) return null;
  return items[roll(state, 0, items.length - 1)];
}

function giftLine(code, self, address, giftName) {
  switch (code) {
    case 'proud':
      return `${cap(self)} xưa nay chẳng để ai vào mắt, riêng ${address} là ngoại lệ. ${giftName} này cứ nhận lấy, đừng bắt ${self} nói lần thứ hai.`;
    case 'scheming':
      return `Thiên hạ lắm kẻ mưu toan, ${self} chỉ mong giữ ${address} bình an bên mình. Xin giữ ${giftName} này làm tín vật riêng.`;
    case 'martial':
      return `${cap(self)} vụng lời, chỉ quen múa kiếm. Từ lần thấy ${address} xuất chiêu, lòng cứ mãi không yên. Tặng ${giftName}, mong ${address} nhận.`;
    case 'righteous':
      return `${cap(self)} hành sự quang minh nên xin nói thẳng: mến ${address} đã lâu. Gửi ${giftName} làm tín vật kết giao.`;
    default:
      return `Trăng thanh gió mát, ${self} chợt nhớ tới ${address}. Chút ${giftName} mọn, mong ${address} đừng chê.`;
  }
}

function proposeLine(code, self, address) {
  switch (code) {
    case 'proud':
      return `${cap(self)} chưa từng cúi đầu trước ai. Nay chỉ hỏi một câu: ${address} có dám cùng ${self} kết làm đạo lữ, sánh bước trường sinh?`;
    case 'scheming':
      return `Đường tu hiểm ác, lòng người khó dò. ${cap(self)} đã tính trăm đường, đường nào cũng muốn có ${address}. Xin kết duyên đạo lữ.`;
    case 'martial':
      return `Trăm trận sinh tử, ${self} chỉ muốn có ${address} đứng sau lưng. Kết làm đạo lữ, cùng nhau phá cảnh, được chăng?`;
    case 'righteous':
      return `Trời đất chứng giám, ${self} nguyện cùng ${address} kết duyên đạo lữ, đồng tâm hộ đạo, không phụ nhau.`;
    default:
      return `Bao mùa hoa nở, ${self} đều mong có ${address} bên cạnh. Nếu ${address} bằng lòng, xin cùng ${self} kết duyên đạo lữ.`;
  }
}

function cap(s) {
  const str = String(s || '');
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/** Builds a courtship proposal and stamps `lastCourtshipDay` on the NPC. */
export function buildCourtshipProposal(state, sim, npc, allocProposalId) {
  const dayNow = dayNowOf(state);
  const affinity = readAffinity(state, npc.id);
  const kind = affinity >= PROPOSE_MIN_AFFINITY ? 'courtship_propose' : 'courtship_gift';
  const persona = getNpcPersona(npc.id);
  const { address, self } = honorifics(state, npc, persona.code);
  const gift = kind === 'courtship_gift' ? pickGift(state, npc) : null;
  const giftName = gift?.nameVi ?? 'linh dược';

  const st = liveNpcState(sim, npc.id);
  if (st) st.lastCourtshipDay = dayNow;

  const isPropose = kind === 'courtship_propose';
  return {
    id: allocProposalId(sim),
    kind,
    npcId: npc.id,
    npcNameVi: npc.nameVi,
    npcGender: npc.gender,
    personaLabelVi: persona.labelVi,
    cityId: npcCityOf(sim, npc),
    giftItemId: gift?.id ?? null,
    giftItemNameVi: gift?.nameVi ?? '',
    createdDay: dayNow,
    expiresDay: dayNow + (isPropose ? 10 : 7),
    titleVi: isPropose ? `Tâm thư kết duyên: ${npc.nameVi}` : `Tâm ý từ ${npc.nameVi}`,
    bodyVi: `${npc.nameVi} (${persona.labelVi}) gửi ngọc giản: "${isPropose ? proposeLine(persona.code, self, address) : giftLine(persona.code, self, address, giftName)}"`,
    rewardHintVi: isPropose ? 'Kết duyên đạo lữ · +20 Hảo Cảm' : `Nhận 1 ${giftName} · +12 Hảo Cảm`
  };
}

function dropProposal(sim, propId) {
  sim.npcProposals = (sim.npcProposals || []).filter((p) => p.id !== propId);
}

function declineCourtship(state, sim, prop, st) {
  const dayNow = dayNowOf(state);
  const isPropose = prop.kind === 'courtship_propose';
  const persona = getNpcPersona(prop.npcId);
  dropProposal(sim, prop.id);
  const cooldown = isPropose ? COURTSHIP_PROPOSE_DECLINE_COOLDOWN_DAYS : COURTSHIP_SOFT_DECLINE_COOLDOWN_DAYS;
  if (st) st.courtshipCooldownUntil = dayNow + cooldown;

  let affinityDelta = 0;
  let grudgeDelta = 0;
  if (isPropose) {
    affinityDelta = -5;
    if (SPITEFUL_PERSONAS.has(persona.code)) grudgeDelta = 4;
  } else if (!GENTLE_PERSONAS.has(persona.code)) {
    affinityDelta = -2;
  }
  if (affinityDelta !== 0) adjustAffinity(state, prop.npcId, affinityDelta);
  if (grudgeDelta > 0) adjustNpcGrudge(state, prop.npcId, grudgeDelta, 'Bị khước từ lời kết duyên', { ripple: false });
  recordNpcMemory(state, prop.npcId, 'courtship_declined',
    isPropose ? 'Từng ngỏ lời kết duyên nhưng bị khước từ.' : 'Từng gửi tâm ý nhưng bị từ chối khéo.');

  const parts = [];
  if (affinityDelta !== 0) parts.push(`${affinityDelta} Hảo Cảm`);
  if (grudgeDelta > 0) parts.push(`+${grudgeDelta} Oán Hận`);
  const tail = parts.length ? ` (${parts.join(', ')})` : '';
  return {
    message: isPropose
      ? `Đã khéo léo khước từ lời kết duyên của ${prop.npcNameVi}. Người ấy lặng lẽ thu lại ngọc giản${tail}.`
      : `Đã từ chối khéo tâm ý của ${prop.npcNameVi}${tail}.`,
    rewardVi: parts.join(' · ') || 'Giữ hòa khí',
    verdictTone: isPropose ? 'warn' : 'info',
    daysAdvanced: 0
  };
}

function acceptGift(state, sim, prop) {
  const cityId = int(state.player?.currentCityId, 1) || 1;
  const item = prop.giftItemId != null ? findItem(prop.giftItemId) : null;
  let gainVi;
  if (item) {
    addBagItem(state, cityId, item.id, 1);
    gainVi = `1 ${item.nameVi}`;
  } else {
    const c = ensureCultivationState(state);
    c.spiritQi = Math.max(0, int(c.spiritQi, 0)) + 10;
    gainVi = '+10 Linh Khí';
  }
  adjustAffinity(state, prop.npcId, 12);
  recordNpcMemory(state, prop.npcId, 'courtship_accepted', `Tâm ý được đón nhận: ${gainVi}.`);
  dropProposal(sim, prop.id);
  pushWorldFeed(state, {
    kind: 'courtship',
    cityId: prop.cityId || cityId,
    npcId: prop.npcId,
    titleVi: `${prop.npcNameVi} gửi gắm tâm ý`,
    bodyVi: `${state.player?.name ?? 'Đạo hữu'} nhận tín vật ${gainVi} từ ${prop.npcNameVi}, giới tu sĩ rỉ tai nhau lời đồn ngọt ngào.`,
    tone: 'positive'
  });
  return {
    message: `Đã nhận tâm ý của ${prop.npcNameVi}: ${gainVi} · +12 Hảo Cảm.`,
    rewardVi: `${gainVi} · +12 Hảo`,
    verdictTone: 'positive',
    daysAdvanced: 0
  };
}

function acceptPropose(state, sim, prop, st) {
  const hero = findHero(prop.npcId);
  const nameVi = hero?.nameVi || prop.npcNameVi || 'Đạo lữ';
  const blocked = (reasonVi) => {
    dropProposal(sim, prop.id);
    return { message: reasonVi, rewardVi: 'Không thể kết duyên', verdictTone: 'warn', daysAdvanced: 0 };
  };
  if (!hero) return blocked(`Không tìm thấy ${nameVi} để kết duyên.`);
  if (st?.alive === false || st?.dead === true) return blocked(`${nameVi} đã không còn trên cõi đời.`);
  if (isBondedTo(state, hero.id)) return blocked(`${nameVi} vốn đã là đạo lữ của đạo hữu.`);
  if (activeBonds(state).length >= MAX_COMPANIONS) {
    return blocked(`Đạo hữu đã đủ ${MAX_COMPANIONS} đạo lữ, không thể nhận thêm lời kết duyên của ${nameVi}.`);
  }
  const lineage = ensureCompanionState(state);
  if (!lineage) throw new SimError('companion.no_lineage', 'Gia phả chưa sẵn sàng để kết duyên.');

  const dayNow = dayNowOf(state);
  const isPrimary = activeBonds(state).length === 0;
  lineage.bonds.push(makeBond({ npcId: hero.id, nameVi: hero.nameVi, role: isPrimary ? 'primary' : 'secondary', bondedDay: dayNow }));
  syncPrimary(state);
  if (isPrimary && int(lineage.spouseNpcId, 0) !== hero.id) {
    lineage.spouseNpcId = hero.id;
    lineage.spouseNameVi = hero.nameVi;
    lineage.marriedDay = dayNow;
  }

  adjustAffinity(state, hero.id, 20);
  recordNpcMemory(state, hero.id, 'courtship_bonded', 'Chủ động ngỏ lời và kết duyên đạo lữ.');
  dropProposal(sim, prop.id);
  const cityId = prop.cityId || int(state.player?.currentCityId, 1) || 1;
  const playerName = state.player?.name ?? 'Đạo hữu';
  const title = `Kết duyên đạo lữ: ${nameVi}`;
  const narrative = `${nameVi} chủ động ngỏ lời, ${playerName} gật đầu nhận duyên. Từ nay ${isPrimary ? 'chính thất' : 'đạo lữ'} đồng hành, hộ đạo trường sinh.`;
  logChronicle(state, title, narrative, cityId);
  pushWorldFeed(state, { kind: 'courtship', cityId, npcId: hero.id, titleVi: title, bodyVi: narrative, tone: 'epic' });
  return {
    message: `${nameVi} cùng đạo hữu kết duyên đạo lữ${isPrimary ? ' (chính thất)' : ''}! +20 Hảo Cảm.`,
    rewardVi: 'Kết duyên đạo lữ · +20 Hảo',
    verdictTone: 'epic',
    daysAdvanced: 0
  };
}

/** Settles a courtship proposal. `action` is `'accept'` or `'decline'`. */
export function settleCourtshipAction(state, prop, action) {
  if (!prop || !isCourtshipKind(prop.kind)) throw new SimError('npc.invalid_kind', 'Đây không phải lời kết duyên.');
  if (action !== 'accept' && action !== 'decline') {
    throw new SimError('npc.invalid_action', 'Hành động không hợp lệ cho lời kết duyên này.');
  }
  const sim = ensureWorldSimState(state);
  const st = liveNpcState(sim, prop.npcId);
  if (action === 'decline') return declineCourtship(state, sim, prop, st);
  if (prop.kind === 'courtship_gift') return acceptGift(state, sim, prop);
  return acceptPropose(state, sim, prop, st);
}
