/** Persistent cross-city archaeological adventures. */
import { CULTIVATION_TIERS, continentOfCityId, findCity } from '../../core/world-data.js';
import { ensureCultivationState, syncSubStage } from '../../core/state.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { EXP_CAP } from '../../core/time-balance.js';

export const CLUE_SOURCES = Object.freeze({
  relic: 'Di vật cổ', inscription: 'Bia ký', witness: 'Lời nhân chứng', map: 'Địa đồ tàn quyển'
});

const chain = (id, titleVi, continent, acts) => Object.freeze({ id, titleVi, continent, acts: Object.freeze(acts.map((a) => Object.freeze(a))) });
/** One chain per continent; the first four are the original heartland chains (ids and acts unchanged). */
export const QUEST_CHAINS = Object.freeze([
  chain('ancient_tomb_map', 'Địa Đồ Cổ Mộ', 'central_earth', [{ cityId: 1, titleVi: 'Mảnh địa đồ Thiên Kinh' }, { cityId: 19, titleVi: 'Dấu mực ở Côn Lôn' }, { cityId: 52, titleVi: 'Lâu Lan dưới cát' }, { cityId: 30, titleVi: 'Cửa mộ Tây Vực' }]),
  chain('fallen_sword_saint', 'Di Sản Kiếm Thánh', 'far_north', [{ cityId: 64, titleVi: 'Kiếm bia Vạn Lý Thiết Sơn' }, { cityId: 136, titleVi: 'Dấu kiếm rừng Hổ Phách' }, { cityId: 135, titleVi: 'Sống núi Bạch Lang' }, { cityId: 61, titleVi: 'Kiếm mộ dưới Cực Quang' }]),
  chain('forbidden_alchemy_vault', 'Cấm Khố Luyện Đan', 'crimson_sun', [{ cityId: 90, titleVi: 'Đan phương Nhật Luân' }, { cityId: 149, titleVi: 'Bến lau Nhật Lô' }, { cityId: 151, titleVi: 'Giếng muối Diêm Tỉnh' }, { cityId: 148, titleVi: 'Cấm khố Hắc Diệu' }]),
  chain('heavenly_star_relic', 'Thiên Tinh Di Vật', 'star_sands', [{ cityId: 158, titleVi: 'Tinh đồ Quan Tinh Dịch' }, { cityId: 78, titleVi: 'Thư khố Tuệ Tinh' }, { cityId: 156, titleVi: 'Tháp gió Phong Thực' }, { cityId: 77, titleVi: 'Phong ấn Hồng Nham' }]),
  chain('palm_leaf_pilgrimage', 'Hành Hương Bối Diệp', 'sacred_chant', [{ cityId: 65, titleVi: 'Chữ khắc trên hoa đăng' }, { cityId: 67, titleVi: 'Kinh văn Hang Vạn Phật' }, { cityId: 115, titleVi: 'Trang cuối bên hồ đao tự' }, { cityId: 69, titleVi: 'Bối diệp dưới lưng thạch sư' }]),
  chain('dragon_pearl_tide', 'Long Châu Thủy Triều', 'myriad_isles', [{ cityId: 72, titleVi: 'Ngọc rồng trong hang nhũ' }, { cityId: 70, titleVi: 'Bia đá đền búp sen' }, { cityId: 117, titleVi: 'Điềm chim mỏ sừng' }, { cityId: 74, titleVi: 'Hỏa đàn chín tầng' }]),
  chain('megalith_fog_oath', 'Lời Thề Cự Thạch', 'mist_hidden', [{ cityId: 84, titleVi: 'Vòng cự thạch thức giấc' }, { cityId: 86, titleVi: 'Bia đá cổ tự bến long thuyền' }, { cityId: 81, titleVi: 'Lời thề trên điện vách mây' }]),
  chain('thunderbird_feather_rite', 'Nghi Lễ Lông Chim Sấm', 'thunder_plain', [{ cityId: 98, titleVi: 'Dấu vuốt trên tháp đá' }, { cityId: 97, titleVi: 'Nhà trên vách vực đỏ' }, { cityId: 122, titleVi: 'Vòng cột đón mặt trời' }, { cityId: 96, titleVi: 'Tổ chim sấm sau màn nước' }]),
  chain('sacred_cenote_offering', 'Lễ Vật Giếng Thiêng', 'feathered_serpent', [{ cityId: 101, titleVi: 'Hải đồ cờ đen' }, { cityId: 102, titleVi: 'Đáy giếng thiêng Vũ Xà' }, { cityId: 104, titleVi: 'Đá buộc mặt trời' }, { cityId: 105, titleVi: 'Hồ thiêng ẩn quốc' }]),
  chain('dreamtime_songline', 'Lối Ca Mộng Thời', 'primordial_wilds', [{ cityId: 108, titleVi: 'Tranh chấm trong hang' }, { cityId: 109, titleVi: 'Khúc ca dưới rạn dài' }, { cityId: 111, titleVi: 'Tượng đá nhìn vào đất' }]),
  chain('whale_song_seal', 'Phong Ấn Kình Ca', 'endless_night', [{ cityId: 129, titleVi: 'Cổng băng cất tiếng' }, { cityId: 127, titleVi: 'Lò mỡ nguội trăm năm' }, { cityId: 128, titleVi: 'Hỏa sơn ngủ trong băng' }, { cityId: 113, titleVi: 'Phong ấn trên đài cực dạ' }]),
  chain('npc_legacy_tomb', 'Di Vật Cổ Mộ Danh Sư', 'central_earth', [{ cityId: 1, titleVi: 'Bia mộ cổ sư' }, { cityId: 19, titleVi: 'Khắc ấn lưu lại' }, { cityId: 30, titleVi: 'Khai mở địa cung' }])
]);

/** Fallback when a clue names no continent and no city: clue kind -> chain id. */
const KIND_TO_CHAIN = Object.freeze({ map: 'ancient_tomb_map', ruin: 'heavenly_star_relic', inscription: 'fallen_sword_saint', relic: 'forbidden_alchemy_vault' });
/** Completion reward: fame and exp grow with the chain length, virtue is flat. */
const COMPLETION_REWARD = Object.freeze({ famePerAct: 6, expPerAct: 25, virtue: 3 });
const FAME_CAP = 99999;

export function ensureQuestChainsState(state) {
  if (!state.worldSim || typeof state.worldSim !== 'object') state.worldSim = {};
  const q = state.worldSim.questChains;
  if (!q || typeof q !== 'object') state.worldSim.questChains = { active: [], archived: [], nextId: 1 };
  const store = state.worldSim.questChains;
  if (!Array.isArray(store.active)) store.active = [];
  if (!Array.isArray(store.archived)) store.archived = [];
  store.active = store.active.slice(-6); store.archived = store.archived.slice(-12);
  store.nextId = Math.max(1, Math.trunc(Number(store.nextId) || 1));
  return store;
}

const reliability = (state, act) => ['low', 'mid', 'high'][Math.abs((Number(state.rngState) || 1) + act * 17) % 3];
const clueDto = (c) => ({ id: c.id, cityId: c.cityId, label: c.titleVi, reliability: c.reliability, act: c.act, totalActs: c.totalActs });
const dayOf = (state) => Number(state.clock?.dayIndex) || 0;

export function unlockClue(state, clue) {
  const store = ensureQuestChainsState(state);
  const def = QUEST_CHAINS.find((x) => x.id === clue?.chainId);
  if (!def) return null;
  let run = store.active.find((x) => x.chainId === def.id);
  if (!run) {
    if (store.active.length >= 6) return null;
    run = { id: `qc${store.nextId++}`, chainId: def.id, act: 1, totalActs: def.acts.length, startedDay: Number(state.clock?.dayIndex) || 0, clues: [] };
    store.active.push(run);
  }
  const actDef = def.acts[run.act - 1];
  if (!actDef || run.clues.some((c) => c.act === run.act)) return run.clues.at(-1) || null;
  const cityId = Number(clue.cityId) || actDef.cityId;
  const c = { id: `${run.id}-a${run.act}`, chainId: def.id, act: run.act, totalActs: run.totalActs,
    titleVi: String(clue.titleVi || actDef.titleVi), cityId, reliability: ['low', 'mid', 'high'].includes(clue.reliability) ? clue.reliability : reliability(state, run.act),
    verified: Boolean(clue.verified), expiresDay: Number(clue.expiresDay) || (Number(state.clock?.dayIndex || 0) + 45), choices: [] };
  c.choices = [{ key: 'study', label: 'Khảo cứu kỹ' }, { key: 'rush', label: 'Tiến nhanh' }];
  run.clues.push(c); return c;
}

/** Small tangible payout for finishing a chain. Returns the granted amounts. */
function grantCompletionReward(state, def) {
  const acts = def.acts.length;
  const reward = { fame: COMPLETION_REWARD.famePerAct * acts, exp: COMPLETION_REWARD.expPerAct * acts, virtue: COMPLETION_REWARD.virtue };
  if (state.player && typeof state.player === 'object') state.player.fame = clamp((Number(state.player.fame) || 0) + reward.fame, 0, FAME_CAP);
  else reward.fame = 0;
  const c = ensureCultivationState(state);
  c.cultivationExp = clamp((Number(c.cultivationExp) || 0) + reward.exp, 0, EXP_CAP);
  syncSubStage(state, CULTIVATION_TIERS);
  state.worldSim.karma ||= { virtue: 0, sin: 0 };
  state.worldSim.karma.virtue = Math.min(100000, (state.worldSim.karma.virtue || 0) + reward.virtue);
  return reward;
}

export function advanceQuestChainAct(state, chainId, choiceKey = 'study') {
  const store = ensureQuestChainsState(state); const run = store.active.find((x) => x.chainId === chainId);
  const def = QUEST_CHAINS.find((x) => x.id === chainId); const clue = run?.clues.at(-1);
  if (!run || !def || !clue || clue.act !== run.act || !['study', 'rush'].includes(choiceKey)) return { ok: false, reason: 'invalid_progression' };
  clue.verified = true;
  if (choiceKey === 'study') { state.worldSim.karma ||= { virtue: 0, sin: 0 }; state.worldSim.karma.virtue = Math.min(100000, (state.worldSim.karma.virtue || 0) + 1); }
  else if (state.cultivation) state.cultivation.heartDemon = Math.min(100, (state.cultivation.heartDemon || 0) + 2);
  state.worldSim.relicHint = { chainId, act: run.act, cityId: clue.cityId };
  if (run.act === run.totalActs) {
    store.active.splice(store.active.indexOf(run), 1); run.completed = true; run.completedDay = Number(state.clock?.dayIndex) || 0;
    store.archived.push(run); store.archived = store.archived.slice(-12);
    logChronicle(state, `Kết thúc đại adventure: ${def.titleVi}`, `Hoàn tất ${run.totalActs} hồi tại ${findCity(clue.cityId)?.nameVi || 'cổ tích'}.`, clue.cityId);
    return { ok: true, completed: true, run };
  }
  run.act += 1; const next = unlockClue(state, { chainId, cityId: def.acts[run.act - 1].cityId, titleVi: def.acts[run.act - 1].titleVi });
  return { ok: true, completed: false, nextClue: next };
}

export function getActiveMapClues(state) {
  const active = state?.worldSim?.questChains?.active;
  if (!Array.isArray(active)) return [];
  const today = dayOf(state);
  return active.flatMap((run) => Array.isArray(run?.clues)
    ? run.clues.filter((c) => !c.verified && c.expiresDay >= today).map(clueDto)
    : []);
}

/** Refreshes or archives active runs whose latest unverified clue has expired. */
export function reconcileExpiredQuestChains(state, options = {}) {
  if (!state || typeof state !== 'object') return [];
  const store = ensureQuestChainsState(state);
  const today = dayOf(state);
  const changed = [];
  for (const run of [...store.active]) {
    const clues = Array.isArray(run?.clues) ? run.clues : [];
    const clue = [...clues].reverse().find((item) => !item?.verified);
    if (!clue || !(Number(clue.expiresDay) < today)) continue;
    if (options.archive === true || (Number(run.refreshCount) || 0) >= 2) {
      store.active.splice(store.active.indexOf(run), 1);
      run.completed = false;
      run.expiredDay = today;
      run.status = 'stalled_archived';
      store.archived.push(run);
      store.archived = store.archived.slice(-12);
      const def = QUEST_CHAINS.find((item) => item.id === run.chainId);
      logChronicle(state, `Quest chain stalled: ${def?.titleVi || run.chainId}`, `Expired clue archived on day ${today}.`, clue.cityId);
      changed.push(run);
      continue;
    }
    clue.expired = true;
    run.refreshCount = (Number(run.refreshCount) || 0) + 1;
    const def = QUEST_CHAINS.find((item) => item.id === run.chainId);
    const actDef = def?.acts?.[run.act - 1];
    const refreshed = {
      id: `${run.id}-a${run.act}-r${run.refreshCount}`, chainId: run.chainId, act: run.act,
      totalActs: run.totalActs, titleVi: actDef?.titleVi || clue.titleVi, cityId: actDef?.cityId || clue.cityId,
      reliability: reliability(state, run.act), verified: false, expiresDay: today + 45,
      choices: [{ key: 'study', label: 'Khảo cứu kỹ' }, { key: 'rush', label: 'Tiến nhanh' }]
    };
    run.clues.push(refreshed);
    changed.push(run);
  }
  return changed;
}

/**
 * Deterministic chain for a stroll/road clue: its continent first, then the continent of its city,
 * then its kind. Returns the QUEST_CHAINS entry or null.
 */
export function matchChainForClue(clue) {
  if (!clue || typeof clue !== 'object') return null;
  const continent = typeof clue.continent === 'string' && clue.continent
    ? clue.continent
    : (Number(clue.cityId) > 0 ? continentOfCityId(Number(clue.cityId)) : '');
  const byContinent = continent ? QUEST_CHAINS.find((c) => c.continent === continent) : null;
  if (byContinent) return byContinent;
  const kindId = KIND_TO_CHAIN[String(clue.kind || '')];
  return kindId ? QUEST_CHAINS.find((c) => c.id === kindId) ?? null : null;
}

/**
 * Links a freshly recorded stroll/road clue to its continent chain. Starts the chain at act 1 (clue pinned
 * to the act's own city) or, when already running, pushes the current act clue's expiry out. A chain that
 * was already completed is not restarted. Never throws; returns `{ chainId, clueId, started }` or null.
 */
export function linkUnlockedClueToChain(state, clue) {
  if (!state || typeof state !== 'object') return null;
  reconcileExpiredQuestChains(state);
  const def = matchChainForClue(clue);
  if (!def) return null;
  const store = ensureQuestChainsState(state);
  if (store.archived.some((run) => run?.chainId === def.id && run.completed)) return null;
  const running = store.active.find((run) => run?.chainId === def.id);
  if (running) {
    const current = Array.isArray(running.clues) ? running.clues.at(-1) : null;
    if (!current) return null;
    if (!current.verified) current.expiresDay = Math.max(Number(current.expiresDay) || 0, dayOf(state) + 45);
    return { chainId: def.id, clueId: current.id, started: false };
  }
  const started = unlockClue(state, { chainId: def.id });
  return started ? { chainId: def.id, clueId: started.id, started: true } : null;
}

/**
 * Resolves the active, unverified, unexpired chain clue pinned to `cityId`. Advances that chain one act;
 * a finished chain also pays a small fame/exp/virtue reward on top of the chronicle entry.
 */
export function resolveQuestChainAtCity(state, cityId, choiceKey = 'study') {
  const store = ensureQuestChainsState(state);
  const id = Number(cityId);
  const today = dayOf(state);
  const run = store.active.find((r) => {
    const clue = Array.isArray(r?.clues) ? r.clues.at(-1) : null;
    return clue && !clue.verified && clue.act === r.act && Number(clue.cityId) === id && (Number(clue.expiresDay) || 0) >= today;
  });
  if (!run) return { ok: false, reason: 'no_clue_at_city' };
  const result = advanceQuestChainAct(state, run.chainId, choiceKey);
  if (!result.ok || !result.completed) return result;
  const def = QUEST_CHAINS.find((x) => x.id === run.chainId);
  return { ...result, reward: grantCompletionReward(state, def) };
}
