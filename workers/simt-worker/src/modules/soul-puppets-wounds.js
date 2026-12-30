/** Soul Puppets (Luyện Hồn Khôi / Ngự Linh) and Dao Wounds (Đạo Thương & Dưỡng Thể). Pure ES2022. */
import { createRng } from '../core/rng.js';
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { HERO_NPCS, findHero } from './character-data.js';
import { awardGuildXp } from './guilds.js';
import { chargeLiquid } from '../core/ledger.js';

export const WOUND_DEFS = {
  minor: { severity: 'minor', titleVi: 'Khí Huyết Tổn Thương', combatPenaltyPct: 10, expPenaltyPct: 10, durationDays: 7 },
  major: { severity: 'major', titleVi: 'Kinh Mạch Đạo Thương', combatPenaltyPct: 22, expPenaltyPct: 20, durationDays: 15 }
};

function bagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function consumeBag(state, cityId, itemId, qty = 1) {
  if (!state.bag?.[cityId]) return false;
  const have = bagQty(state, cityId, itemId);
  if (have < qty) return false;
  const next = have - qty;
  delete state.bag[cityId][itemId];
  delete state.bag[cityId][String(itemId)];
  if (next > 0) state.bag[cityId][itemId] = next;
  return true;
}

export function maxPuppetCapacity(state) {
  return ['beast', 'talisman'].includes(state.cultivation?.daoPath) ? 3 : 2;
}

export function ensurePuppetsState(state) {
  if (!state.player) state.player = {};
  if (!state.player.puppets || typeof state.player.puppets !== 'object') {
    state.player.puppets = { active: [], pendingSoul: null, nextId: 1 };
  } else {
    if (!Array.isArray(state.player.puppets.active)) state.player.puppets.active = [];
    if (state.player.puppets.pendingSoul === undefined) state.player.puppets.pendingSoul = null;
    if (!Number.isInteger(state.player.puppets.nextId) || state.player.puppets.nextId < 1) {
      state.player.puppets.nextId = 1;
    }
  }
  return state.player.puppets;
}

export function ensureWoundsState(state) {
  if (!state.player) state.player = {};
  if (!Array.isArray(state.player.wounds)) state.player.wounds = [];
  return state.player.wounds;
}

export function recordDefeatedBossSoul(state, { sourceKey, nameVi, rank = 'E', basePower = 40 }) {
  const puppets = ensurePuppetsState(state);
  puppets.pendingSoul = {
    sourceKey: String(sourceKey || 'boss'),
    nameVi: String(nameVi || 'Yêu Vương'),
    rank: String(rank || 'E'),
    basePower: Math.max(20, Math.round(Number(basePower) || 40)),
    expiresDay: (state.clock?.dayIndex ?? 0) + 5
  };
  return puppets.pendingSoul;
}

export function extractSoulPuppet(state, { bonusChancePct = 0 } = {}) {
  const puppets = ensurePuppetsState(state);
  const soul = puppets.pendingSoul;
  const today = state.clock?.dayIndex ?? 0;
  if (!soul || soul.expiresDay < today) {
    puppets.pendingSoul = null;
    throw new SimError('puppet.no_soul', 'Không còn tàn hồn Yêu Vương hợp lệ để chiết xuất.');
  }
  const path = state.cultivation?.daoPath;
  const isSpecialist = path === 'beast' || path === 'talisman';
  const qiCost = isSpecialist ? 10 : 15;
  if ((state.cultivation?.spiritQi ?? 0) < qiCost) {
    throw new SimError('puppet.qi', `Cần ${qiCost} linh khí để vận trận chiết xuất Hồn Khôi.`);
  }
  state.cultivation.spiritQi -= qiCost;

  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const roll = rng.nextInt(1, 100);
  state.rngState = rng.getSeed();

  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  const chance = Math.min(95, 55 + (isSpecialist ? 15 : 0) + tier * 5 + Math.trunc(Number(bonusChancePct) || 0));
  puppets.pendingSoul = null;

  if (roll > chance) {
    return {
      ok: true,
      succeeded: false,
      puppet: null,
      message: `Tàn hồn ${soul.nameVi} phản kháng rồi tiêu tán (${roll}/${chance}%), luyện Hồn Khôi thất bại.`,
      daysAdvanced: 0
    };
  }

  const puppet = {
    id: puppets.nextId++,
    nameVi: `Hồn Khôi · ${soul.nameVi}`,
    rank: soul.rank,
    power: Math.max(8, Math.round(soul.basePower * 0.52)),
    qiUpkeep: 4,
    deployed: true
  };
  const cap = maxPuppetCapacity(state);
  if (puppets.active.length >= cap) {
    const weakestIdx = puppets.active.reduce((best, item, idx, list) => (item.power < list[best].power ? idx : best), 0);
    puppets.active.splice(weakestIdx, 1);
  }
  puppets.active.push(puppet);
  awardGuildXp(state, 'formation_guild', 15);
  logChronicle(state, `Luyện thành ${puppet.nameVi}`, `Chiết xuất tàn hồn ${soul.nameVi} thành Hồn Khôi (+${puppet.power} chiến lực).`);
  return {
    ok: true,
    succeeded: true,
    puppet,
    message: `Chiết xuất thành công ${puppet.nameVi} (+${puppet.power} chiến lực, tốn ${qiCost} linh khí)!`,
    daysAdvanced: 0
  };
}

function requirePuppet(state, id) {
  const puppet = ensurePuppetsState(state).active.find((x) => String(x.id) === String(id));
  if (!puppet) throw new SimError('puppet.missing', 'Không tìm thấy Hồn Khôi này.');
  return puppet;
}

export function togglePuppetDeploy(state, id) {
  const puppet = requirePuppet(state, id);
  puppet.deployed = !puppet.deployed;
  return {
    message: `${puppet.nameVi} đã chuyển sang trạng thái ${puppet.deployed ? 'xuất chiến' : 'thu về dưỡng hồn'}.`,
    daysAdvanced: 0
  };
}

export function dismissPuppet(state, id) {
  const puppets = ensurePuppetsState(state);
  const puppet = requirePuppet(state, id);
  puppets.active = puppets.active.filter((x) => x !== puppet);
  return { message: `Đã tán hồn giải trừ ${puppet.nameVi}.`, daysAdvanced: 0 };
}

const PUPPET_CORE_IDS = [34, 35, 36];
const PUPPET_PART_IDS = [45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55];

export function reinforceSoulPuppet(state, id) {
  const puppet = requirePuppet(state, id);
  const curLv = Math.max(0, Math.trunc(Number(puppet.reinforceLevel) || 0));
  if (curLv >= 3) {
    throw new SimError('puppet.max_reinforce', `${puppet.nameVi} đã tế luyện tới đỉnh cấp 3.`);
  }
  const nextLv = curLv + 1;
  const fee = 120 * nextLv;
  const qiCost = 10 * nextLv;
  if ((state.cultivation?.spiritQi ?? 0) < qiCost) {
    throw new SimError('puppet.qi', `Cần ${qiCost} linh khí để tế luyện Hồn Khôi cấp ${nextLv}.`);
  }
  const cityId = state.player?.currentCityId ?? 1;
  const coreId = PUPPET_CORE_IDS.find((cid) => bagQty(state, cityId, cid) >= 1) ?? null;
  let partPicks = null;
  if (!coreId) {
    const avail = PUPPET_PART_IDS.filter((pid) => bagQty(state, cityId, pid) >= 1);
    const totalParts = avail.reduce((s, pid) => s + bagQty(state, cityId, pid), 0);
    if (totalParts < 2) {
      throw new SimError('puppet.materials', 'Cần 1 Yêu Hạch (#34-36) hoặc 2 Yêu Tài (#45-55) để tế luyện Hồn Khôi.');
    }
    partPicks = [];
    let need = 2;
    for (const pid of avail) {
      const take = Math.min(need, bagQty(state, cityId, pid));
      partPicks.push({ id: pid, qty: take });
      need -= take;
      if (need <= 0) break;
    }
  }
  chargeLiquid(state, fee, 'PUPPET.REINFORCE', `Tế luyện ${puppet.nameVi} cấp ${nextLv}`, 'economy');
  state.cultivation.spiritQi -= qiCost;
  if (coreId) consumeBag(state, cityId, coreId, 1);
  else for (const p of partPicks) consumeBag(state, cityId, p.id, p.qty);

  puppet.power = Math.round((Number(puppet.power) || 0) + 4);
  puppet.reinforceLevel = nextLv;
  if (nextLv === 3) {
    puppet.qiUpkeep = Math.max(2, (Number(puppet.qiUpkeep) || 4) - 2);
  }
  awardGuildXp(state, 'formation_guild', 12);
  awardGuildXp(state, 'forger_guild', 10);
  logChronicle(state, `Tế luyện ${puppet.nameVi}`, `Thăng cấp tế luyện ${nextLv}/3 (+4 chiến lực${nextLv === 3 ? ', giảm linh khí duy trì' : ''}).`);
  return {
    ok: true,
    reinforceLevel: nextLv,
    power: puppet.power,
    message: `Tế luyện ${puppet.nameVi} lên cấp ${nextLv}/3 (+4 chiến lực${nextLv === 3 ? ', giảm duy trì xuống ' + puppet.qiUpkeep + ' khí' : ''})!`,
    daysAdvanced: 1,
  };
}

export function computePuppetCombatBonus(state) {
  const puppets = ensurePuppetsState(state);
  const deployed = puppets.active.filter((x) => x.deployed);
  const qiUpkeep = deployed.reduce((sum, x) => sum + (Number(x.qiUpkeep) || 4), 0);
  const lowQi = (state.cultivation?.spiritQi ?? 0) < qiUpkeep;
  const raw = deployed.reduce((sum, x) => sum + (Number(x.power) || 0), 0);
  const combatBonus = lowQi ? Math.round(raw * 0.5) : Math.round(raw);
  return {
    combatBonus,
    qiUpkeep,
    deployedCount: deployed.length,
    maxCap: maxPuppetCapacity(state),
    deployedNames: deployed.map((x) => x.nameVi),
    lowQi
  };
}

export function inflictDaoWound(state, severity = 'minor', causeVi = 'giao chiến thất lợi') {
  const wounds = ensureWoundsState(state);
  const def = WOUND_DEFS[severity] ?? WOUND_DEFS.minor;
  const today = state.clock?.dayIndex ?? 0;
  const wound = {
    id: state.player.nextWoundId ?? 1,
    ...def,
    causeVi: String(causeVi || 'giao chiến thất lợi'),
    healDay: today + def.durationDays
  };
  state.player.nextWoundId = wound.id + 1;
  if (wounds.length >= 2) {
    const minIdx = wounds.reduce((best, x, idx, list) => (x.combatPenaltyPct < list[best].combatPenaltyPct ? idx : best), 0);
    if (wounds[minIdx].severity === 'major' && def.severity === 'minor') {
      return { wound: wounds[minIdx], message: 'Đạo thương nặng sẵn có khiến vết thương nhẹ không tăng thêm.' };
    }
    wounds.splice(minIdx, 1);
  }
  wounds.push(wound);
  logChronicle(state, `Chịu ${wound.titleVi}`, `${wound.titleVi} do ${wound.causeVi} (-${wound.combatPenaltyPct}% chiến lực).`);
  return { wound, message: `Chịu ${wound.titleVi} (${wound.causeVi}, -${wound.combatPenaltyPct}% chiến lực).` };
}

export function tickWoundsDays(state) {
  const wounds = ensureWoundsState(state);
  const today = state.clock?.dayIndex ?? 0;
  const before = wounds.length;
  state.player.wounds = wounds.filter((w) => w.healDay > today);
  return before - state.player.wounds.length;
}

export function computeWoundPenalties(state, { mitigationPct = 0 } = {}) {
  const today = state.clock?.dayIndex ?? 0;
  const active = ensureWoundsState(state).filter((w) => w.healDay > today);
  const rawCombat = Math.min(30, active.reduce((sum, w) => sum + (Number(w.combatPenaltyPct) || 0), 0));
  const rawExp = Math.min(30, active.reduce((sum, w) => sum + (Number(w.expPenaltyPct) || 0), 0));
  const mit = Math.max(0, Math.min(15, Math.trunc(Number(mitigationPct) || 0)));
  return {
    count: active.length,
    combatPenaltyPct: Math.max(0, rawCombat - (active.length > 0 ? mit : 0)),
    expPenaltyPct: Math.max(0, rawExp - (active.length > 0 ? mit : 0)),
    labels: active.map((w) => w.titleVi)
  };
}

function worstWoundIndex(list) {
  return list.reduce((best, x, idx, arr) => (x.combatPenaltyPct > arr[best].combatPenaltyPct ? idx : best), 0);
}

export function healWound(state, method, arg = null) {
  const today = state.clock?.dayIndex ?? 0;
  const active = ensureWoundsState(state).filter((w) => w.healDay > today);
  if (!active.length) throw new SimError('wound.none', 'Đạo thể đang vô thương.');

  const cityId = state.player?.currentCityId ?? 1;
  if (method === 'pill') {
    const pick = [25, 11].find((id) => bagQty(state, cityId, id) > 0);
    if (!pick) throw new SimError('wound.pill', 'Trong túi cần 1 Thanh Tâm Đan hoặc Hồi Nguyên Đan để trị Đạo Thương.');
    consumeBag(state, cityId, pick, 1);
    const target = active[worstWoundIndex(active)];
    state.player.wounds = state.player.wounds.filter((w) => w !== target);
    const pillName = pick === 25 ? 'Thanh Tâm Đan' : 'Hồi Nguyên Đan';
    return { message: `Phục 1 ${pillName}, hóa giải hoàn toàn ${target.titleVi}!`, healedCount: 1, daysAdvanced: 0 };
  }

  if (method === 'meditate') {
    if ((state.cultivation?.spiritQi ?? 0) < 15) {
      throw new SimError('wound.qi', 'Cần 15 linh khí để vận công điều tức chữa Đạo Thương.');
    }
    state.cultivation.spiritQi -= 15;
    state.cultivation.foundation = Math.min(100, (state.cultivation.foundation ?? 80) + 4);
    const target = active[worstWoundIndex(active)];
    state.player.wounds = state.player.wounds.filter((w) => w !== target);
    return { message: `Vận công 2 ngày (tốn 15 linh khí), chữa lành ${target.titleVi} và củng cố +4 Căn cơ.`, healedCount: 1, daysAdvanced: 2 };
  }

  if (method === 'ally') {
    const favors = state.social?.favors ?? {};
    const pickedId = arg ?? Object.keys(favors).find((k) => Number(favors[k]) >= 15);
    const hero = findHero(pickedId);
    const key = favors[pickedId] !== undefined ? pickedId : String(pickedId);
    if (!hero || Number(favors[key] ?? 0) < 15) {
      throw new SimError('wound.ally', 'Cần ít nhất 15 điểm ân tình với một danh sĩ để nhờ vận công trị thương.');
    }
    favors[key] = Number(favors[key]) - 15;
    if (!state.social.affinity) state.social.affinity = {};
    state.social.affinity[key] = Math.min(100, (Number(state.social.affinity[key]) || 0) + 3);
    const healedCount = active.length;
    state.player.wounds = [];
    return { message: `${hero.nameVi} xuất thủ vận công chữa dứt toàn bộ ${healedCount} Đạo Thương (-15 ân tình, +3 hảo cảm)!`, healedCount, daysAdvanced: 0 };
  }

  throw new SimError('wound.method', 'Phương pháp trị thương không hợp lệ.');
}

export function previewPuppetCommand(state, commandId) {
  if (commandId === 'puppet:extract') {
    const soul = ensurePuppetsState(state).pendingSoul;
    if (!soul) return 'Chưa có tàn hồn Yêu Vương để luyện Hồn Khôi.';
    const cost = ['beast', 'talisman'].includes(state.cultivation?.daoPath) ? 10 : 15;
    return `Chiết xuất tàn hồn ${soul.nameVi} thành Hồn Khôi (tốn ${cost} linh khí).`;
  }
  const [, action, key] = String(commandId ?? '').split(':');
  const puppet = ensurePuppetsState(state).active.find((x) => String(x.id) === String(key));
  if (!puppet) return 'Không tìm thấy Hồn Khôi này.';
  if (action === 'reinforce') {
    const nextLv = Math.max(0, Math.trunc(Number(puppet.reinforceLevel) || 0)) + 1;
    if (nextLv > 3) return `${puppet.nameVi} đã đạt cấp tế luyện tối đa.`;
    return `Tế luyện ${puppet.nameVi} lên cấp ${nextLv}/3: ${120 * nextLv} linh thạch, ${10 * nextLv} linh khí, 1 Yêu Hạch hoặc 2 Yêu Tài, 1 ngày (+4 lực).`;
  }
  return action === 'toggle'
    ? `Chuyển ${puppet.nameVi} sang ${puppet.deployed ? 'thu về dưỡng hồn' : 'xuất chiến trợ lực'}.`
    : `Tán hồn giải trừ ${puppet.nameVi} để trống ô Hồn Khôi.`;
}

export function executePuppetCommand(state, commandId, options = {}) {
  if (commandId === 'puppet:extract') return extractSoulPuppet(state, options);
  const [, action, key] = String(commandId ?? '').split(':');
  if (action === 'toggle') return togglePuppetDeploy(state, key);
  if (action === 'dismiss') return dismissPuppet(state, key);
  if (action === 'reinforce') return reinforceSoulPuppet(state, key);
  throw new SimError('puppet.command', 'Lệnh Hồn Khôi không hợp lệ.');
}

export function previewWoundCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  const method = parts[2];
  if (method === 'pill') return 'Dùng 1 Thanh Tâm Đan hoặc Hồi Nguyên Đan trị dứt ngay Đạo Thương nặng nhất (0 ngày).';
  if (method === 'meditate') return 'Vận công 2 ngày (tốn 15 linh khí) chữa Đạo Thương và củng cố +4 Căn cơ.';
  if (method === 'ally') return 'Nhờ danh sĩ có ≥15 Ân Tình vận công chữa sạch toàn bộ Đạo Thương (0 ngày).';
  return 'Phương pháp trị thương không hợp lệ.';
}

export function executeWoundCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'wound' || parts[1] !== 'heal') throw new SimError('wound.command', 'Lệnh trị thương không hợp lệ.');
  return healWound(state, parts[2], parts[3] ?? null);
}

export function renderPuppetsSection(state) {
  const puppets = ensurePuppetsState(state);
  const today = state.clock?.dayIndex ?? 0;
  const rows = [];
  if (puppets.pendingSoul && puppets.pendingSoul.expiresDay >= today) {
    const soul = puppets.pendingSoul;
    const cost = ['beast', 'talisman'].includes(state.cultivation?.daoPath) ? 10 : 15;
    rows.push({
      key: `soul:${soul.sourceKey}`,
      cells: [`Tàn hồn · ${soul.nameVi}`, `Bậc ${soul.rank}`, `~+${Math.max(8, Math.round(soul.basePower * 0.52))} lực`, `Còn ${soul.expiresDay - today} ngày`],
      commands: [{ id: 'puppet:extract', label: 'Chiết xuất Hồn Khôi', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${cost} linh khí` }],
      title: `Tàn hồn ${soul.nameVi}`,
      details: [{ label: 'Ghi chú', value: 'Vận trận chiết xuất trước khi tàn hồn tiêu tán; Ngự Thú & Phù Đạo tăng mạnh tỷ lệ.' }],
      rarityHint: 'epic',
      tags: ['gate'],
      isMuted: false
    });
  }
  for (const x of puppets.active) {
    rows.push({
      key: `puppet:${x.id}`,
      cells: [x.nameVi, `Bậc ${x.rank}`, `+${x.power} chiến lực`, x.deployed ? 'Xuất chiến' : 'Thu về'],
      commands: [
        { id: `puppet:toggle:${x.id}`, label: x.deployed ? 'Thu về' : 'Xuất chiến', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${x.qiUpkeep} khí duy trì` },
        { id: `puppet:dismiss:${x.id}`, label: 'Giải khôi', kind: 'Danger', requiresQuantity: false, hasPreview: true, cost: 'Trống ô' }
      ],
      title: x.nameVi,
      details: [
        { label: 'Chiến lực trợ chiến', value: `+${x.power} (giảm một nửa nếu linh khí dưới ${x.qiUpkeep})` },
        { label: 'Giới hạn Hồn Khôi', value: `${puppets.active.length}/${maxPuppetCapacity(state)} (Ngự Thú / Phù Đạo tối đa 3)` }
      ],
      rarityHint: 'rare',
      tags: ['gate'],
      isMuted: !x.deployed
    });
  }
  return {
    heading: `Luyện Hồn Khôi & Ngự Linh (${puppets.active.length}/${maxPuppetCapacity(state)})`,
    columns: ['Hồn Khôi', 'Cấp', 'Chiến lực', 'Trạng thái'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable'
  };
}

/** Workshop section for reinforcing existing Soul Puppets using Yêu Tài/Yêu Hạch. Hidden when empty. */
export function renderPuppetForgeSection(state) {
  const puppets = ensurePuppetsState(state);
  const rows = puppets.active.map((x) => {
    const curLv = Math.max(0, Math.trunc(Number(x.reinforceLevel) || 0));
    const commands = curLv < 3
      ? [{ id: `puppet:reinforce:${x.id}`, label: `Tế luyện ${curLv + 1}/3`, kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${120 * (curLv + 1)} LT · Yêu Tài` }]
      : [];
    return {
      key: `puppet_forge:${x.id}`,
      cells: [x.nameVi, `Tế luyện ${curLv}/3`, `+${x.power} chiến lực`, curLv < 3 ? 'Duy trì ' + x.qiUpkeep + ' khí' : 'Viên mãn'],
      commands,
      title: `Tế luyện · ${x.nameVi}`,
      details: [{ label: 'Hiệu quả', value: 'Mỗi cấp tăng +4 chiến lực; cấp 3 giảm linh khí duy trì.' }],
      rarityHint: curLv >= 3 ? 'legendary' : curLv >= 1 ? 'epic' : 'rare',
      tags: ['craft'],
      isMuted: curLv >= 3,
    };
  });
  return {
    heading: 'Tế Luyện Hồn Khôi',
    columns: ['Hồn Khôi', 'Bậc tế luyện', 'Chiến lực', 'Tình trạng'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable',
  };
}

export function renderWoundsSection(state) {
  const today = state.clock?.dayIndex ?? 0;
  const active = ensureWoundsState(state).filter((w) => w.healDay > today);
  const favors = state.social?.favors ?? {};
  const helperHero = HERO_NPCS.find((h) => Number(favors[h.id] ?? favors[String(h.id)] ?? 0) >= 15);
  const rows = active.map((w) => {
    const cmds = [
      { id: 'wound:heal:pill', label: 'Phục đan trị thương', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 Thanh Tâm/Hồi Nguyên Đan' },
      { id: 'wound:heal:meditate', label: 'Vận công điều tức', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '15 khí · 2 ngày' }
    ];
    if (helperHero) {
      cmds.push({ id: `wound:heal:ally:${helperHero.id}`, label: `Nhờ ${helperHero.nameVi} trị`, kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '15 ân tình' });
    }
    return {
      key: `wound:${w.id}`,
      cells: [w.titleVi, `-${w.combatPenaltyPct}% lực · -${w.expPenaltyPct}% tu`, `Còn ${Math.max(1, w.healDay - today)} ngày`, 'Có thể trị ngay'],
      commands: cmds,
      title: w.titleVi,
      details: [
        { label: 'Nguyên nhân', value: w.causeVi },
        { label: 'Cách chữa', value: 'Dùng đan dược, vận công điều tức, hoặc tiêu 15 ân tình nhờ danh sĩ chữa sạch.' }
      ],
      rarityHint: w.severity === 'major' ? 'legendary' : 'rare',
      tags: ['tu'],
      isMuted: false
    };
  });
  return {
    heading: active.length > 0 ? `Đạo Thương & Dưỡng Thể (${active.length} vết thương)` : 'Đạo Thương & Dưỡng Thể',
    columns: ['Thương tích', 'Ảnh hưởng', 'Tự lành', 'Trị thương'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable'
  };
}
