/** Persistent cross-city archaeological adventures. */
import { findCity } from '../../core/world-data.js';
import { logChronicle } from '../../core/state-utils.js';

export const CLUE_SOURCES = Object.freeze({
  relic: 'Di vật cổ', inscription: 'Bia ký', witness: 'Lời nhân chứng', map: 'Địa đồ tàn quyển'
});

const chain = (id, titleVi, acts) => Object.freeze({ id, titleVi, acts: Object.freeze(acts.map((a) => Object.freeze(a))) });
export const QUEST_CHAINS = Object.freeze([
  chain('ancient_tomb_map', 'Địa Đồ Cổ Mộ', [{ cityId: 1, titleVi: 'Mảnh địa đồ Thiên Kinh' }, { cityId: 19, titleVi: 'Dấu mực ở Côn Lôn' }, { cityId: 52, titleVi: 'Lâu Lan dưới cát' }, { cityId: 30, titleVi: 'Cửa mộ Tây Vực' }]),
  chain('fallen_sword_saint', 'Di Sản Kiếm Thánh', [{ cityId: 40, titleVi: 'Kiếm ý Thanh Loan' }, { cityId: 1, titleVi: 'Bia kiếm Thiên Kinh' }, { cityId: 51, titleVi: 'Tuyết Sơn tàng kiếm' }]),
  chain('forbidden_alchemy_vault', 'Cấm Khố Luyện Đan', [{ cityId: 44, titleVi: 'Đan phương thất truyền' }, { cityId: 20, titleVi: 'Dược cốc Nam Hoang' }, { cityId: 41, titleVi: 'Long hỏa hải thành' }, { cityId: 44, titleVi: 'Cấm khố Vạn Đan' }]),
  chain('heavenly_star_relic', 'Thiên Tinh Di Vật', [{ cityId: 8, titleVi: 'Tinh đồ Bắc Minh' }, { cityId: 41, titleVi: 'Ánh sao Đông Hải' }, { cityId: 19, titleVi: 'Đài tế Côn Lôn' }, { cityId: 1, titleVi: 'Di vật Thiên Tinh' }, { cityId: 30, titleVi: 'Phong ấn cuối cùng' }]),
  chain('npc_legacy_tomb', 'Di Vật Cổ Mộ Danh Sư', [{ cityId: 1, titleVi: 'Bia mộ cổ sư' }, { cityId: 19, titleVi: 'Khắc ấn lưu lại' }, { cityId: 30, titleVi: 'Khai mở địa cung' }])
]);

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
  return ensureQuestChainsState(state).active.flatMap((run) => run.clues.filter((c) => !c.verified && c.expiresDay >= (Number(state.clock?.dayIndex) || 0)).map(clueDto));
}
