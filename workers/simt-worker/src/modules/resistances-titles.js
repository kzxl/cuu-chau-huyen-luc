// Resistances (use-based skill growth) & automatic achievement titles (Đạo Hiệu).
// Pure ES2022 web module: never touches state.rngState, no host globals.
import { ensureCultivationState } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';

export const RESISTANCE_XP_THRESHOLDS = Object.freeze([0, 20, 50, 90, 140, 200]);
export const RESISTANCE_MAX_LV = RESISTANCE_XP_THRESHOLDS.length - 1;
const RESISTANCE_MAX_XP = RESISTANCE_XP_THRESHOLDS[RESISTANCE_MAX_LV];

const PERSEVERANCE_QI_COST = 12;

function emptyEffects() {
  return {
    toxicityMultCut: 0,
    heartDemonMultCut: 0,
    breakthroughBonus: 0,
    woundMitigationPct: 0,
    defeatFatigueCut: 0,
    elementCuts: { 'thủy': 0, 'lôi': 0 }
  };
}

function freezeDef(def) {
  return Object.freeze(def);
}

export const RESISTANCE_DEFS = Object.freeze({
  poison: freezeDef({
    code: 'poison',
    nameVi: 'Kháng Độc',
    apexVi: 'Bách Độc Bất Xâm',
    descVi: 'Càng nếm độc càng lì độc: giảm đan độc tích tụ và ngưỡng nguy hiểm vùng đầm lầy / thủy khí.',
    // Per level: -6% pill toxicity multiplier (max -30%), thủy threshold cut = lv * 3 (max 15).
    effects(lv) {
      const e = emptyEffects();
      e.toxicityMultCut = 0.06 * lv;
      e.elementCuts['thủy'] = lv * 3;
      return e;
    },
    summaryVi(lv) {
      return `-${6 * lv}% đan độc · giảm ngưỡng thủy ${lv * 3}`;
    }
  }),
  thunder: freezeDef({
    code: 'thunder',
    nameVi: 'Kháng Lôi',
    apexVi: 'Lôi Kiếp Bất Diệt',
    descVi: 'Thân thể được lôi đình tôi luyện: dễ vượt thiên kiếp và chịu lôi khí.',
    // Per level: +2 breakthrough score, lôi threshold cut = lv * 3 (max 15).
    effects(lv) {
      const e = emptyEffects();
      e.breakthroughBonus = 2 * lv;
      e.elementCuts['lôi'] = lv * 3;
      return e;
    },
    summaryVi(lv) {
      return `+${2 * lv} điểm đột phá · giảm ngưỡng lôi ${lv * 3}`;
    }
  }),
  pain: freezeDef({
    code: 'pain',
    nameVi: 'Nhẫn Thống',
    apexVi: 'Bất Khuất Đạo Thể',
    descVi: 'Chịu đau thành quen: giảm thương thế và mệt mỏi sau bại trận.',
    // Per level: +3% wound mitigation (max +15%), -1 defeat fatigue.
    effects(lv) {
      const e = emptyEffects();
      e.woundMitigationPct = 3 * lv;
      e.defeatFatigueCut = lv;
      return e;
    },
    summaryVi(lv) {
      return `+${3 * lv}% giảm thương · -${lv} mệt mỏi khi bại`;
    }
  }),
  mind: freezeDef({
    code: 'mind',
    nameVi: 'Định Tâm',
    apexVi: 'Thái Sơn Bất Động',
    descVi: 'Tâm như bàn thạch: giảm tâm ma và vững đạo tâm khi đột phá.',
    // Per level: -6% heart demon multiplier (max -30%), +1 breakthrough score.
    effects(lv) {
      const e = emptyEffects();
      e.heartDemonMultCut = 0.06 * lv;
      e.breakthroughBonus = lv;
      return e;
    },
    summaryVi(lv) {
      return `-${6 * lv}% tâm ma · +${lv} điểm đột phá`;
    }
  })
});

export const RESISTANCE_KINDS = Object.freeze(Object.keys(RESISTANCE_DEFS));

const DEFAULT_TITLE_STATS = Object.freeze({
  underdogWins: 0,
  highToxSurvived: 0,
  woundsEndured: 0,
  beastsTamed: 0,
  evolutionsDone: 0,
  wildWins: 0,
  gatesCleared: 0
});

function stat(rt, key) {
  return Number(rt?.titleStats?.[key]) || 0;
}

function resLv(rt, kind) {
  return Number(rt?.resistances?.[kind]?.lv) || 0;
}

export const TITLE_DEFS = Object.freeze([
  freezeDef({
    code: 'underdog_slayer',
    nameVi: 'Nghịch Cảnh Trảm Yêu',
    descVi: 'Lấy yếu thắng mạnh, chém hạ đối thủ vượt cấp.',
    summaryVi: '+6 chiến lực · lộ dấu dị thú ẩn',
    isTaboo: false,
    unlocksHiddenBeast: true,
    bonuses: Object.freeze({ combatBonus: 6 }),
    check: (state, rt) => stat(rt, 'underdogWins') >= 1
  }),
  freezeDef({
    code: 'venom_immune',
    nameVi: 'Bách Độc Bất Xâm',
    descVi: 'Độc khí khó xâm, sống sót qua kịch độc đan dược.',
    summaryVi: '+4 chiến lực · -15% đan độc · lộ dấu dị thú ẩn',
    isTaboo: false,
    unlocksHiddenBeast: true,
    bonuses: Object.freeze({ combatBonus: 4, toxicityCutPct: 15 }),
    check: (state, rt) => resLv(rt, 'poison') >= 3 || stat(rt, 'highToxSurvived') >= 1
  }),
  freezeDef({
    code: 'wound_endurer',
    nameVi: 'Bất Khuất Chiến Hồn',
    descVi: 'Nhẫn Nại Đạo Ấn: tiêu 12 linh khí để hóa trọng thương thành khinh thương.',
    summaryVi: '+6% giảm thương · Nhẫn Nại Đạo Ấn (12 linh khí)',
    isTaboo: false,
    unlocksHiddenBeast: false,
    bonuses: Object.freeze({ woundMitigationPct: 6, perseveranceQiCost: PERSEVERANCE_QI_COST }),
    check: (state, rt) => resLv(rt, 'pain') >= 3 || stat(rt, 'woundsEndured') >= 2
  }),
  freezeDef({
    code: 'thunder_tempered',
    nameVi: 'Độ Kiếp Đạo Tâm',
    descVi: 'Đã nếm lôi kiếp, đạo tâm vững như thép tôi.',
    summaryVi: '+5 điểm đột phá · +4 chiến lực',
    isTaboo: false,
    unlocksHiddenBeast: false,
    bonuses: Object.freeze({ breakthroughBonus: 5, combatBonus: 4 }),
    check: (state, rt) => resLv(rt, 'thunder') >= 3 || (Number(state?.cultivation?.realmTier) || 0) >= 2
  }),
  freezeDef({
    code: 'beast_sovereign',
    nameVi: 'Vạn Thú Chi Chủ',
    descVi: 'Thuần phục và dẫn dắt linh thú tiến hóa.',
    summaryVi: '+10% sức linh thú · +10% thuần thú · lộ dấu dị thú ẩn',
    isTaboo: false,
    unlocksHiddenBeast: true,
    bonuses: Object.freeze({ petPowerPct: 10, tameBonusPct: 10 }),
    check: (state, rt) => stat(rt, 'beastsTamed') >= 2 || stat(rt, 'evolutionsDone') >= 1
  }),
  freezeDef({
    code: 'slaughter_path',
    nameVi: 'Sát Lục Hung Danh',
    descVi: 'Cấm kỵ: sát nghiệp chồng chất, chiến lực tăng mạnh nhưng mỗi trận chiến khơi dậy tâm ma.',
    summaryVi: '+12 chiến lực · +15% kinh nghiệm thuần thục · +1 tâm ma mỗi trận',
    isTaboo: true,
    unlocksHiddenBeast: false,
    bonuses: Object.freeze({ combatBonus: 12, masteryXpPct: 15, fightHeartDemonDelta: 1 }),
    check: (state, rt) =>
      ((Number(state?.arena?.wins) || 0) + stat(rt, 'wildWins')) >= 12
      || (Number(state?.worldSim?.karma?.sin) || 0) >= 40
  }),
  freezeDef({
    code: 'abyss_walker',
    nameVi: 'Liệt Phùng Hành Giả',
    descVi: 'Bước qua nhiều liệt phùng mà vẫn trở về.',
    summaryVi: '+8% chiến lợi phẩm liệt phùng · +5 chiến lực',
    isTaboo: false,
    unlocksHiddenBeast: false,
    bonuses: Object.freeze({ gateRewardPct: 8, combatBonus: 5 }),
    check: (state, rt) => stat(rt, 'gatesCleared') >= 3
  }),
  freezeDef({
    code: 'dao_insight_sage',
    nameVi: 'Thiên Nhãn Thông Minh',
    descVi: 'Ngộ đạo nhiều lần, mắt nhìn thấu vạn vật.',
    summaryVi: '-5% phí giám định · +5% thuần thú',
    isTaboo: false,
    unlocksHiddenBeast: false,
    bonuses: Object.freeze({ appraisalCutPct: 5, tameBonusPct: 5 }),
    check: (state, rt) => (Number(state?.cultivation?.daoInsights) || 0) >= 3 || resLv(rt, 'mind') >= 3
  })
]);

const TITLE_BY_CODE = new Map(TITLE_DEFS.map((def) => [def.code, def]));

export function findTitleDef(code) {
  return TITLE_BY_CODE.get(code) ?? null;
}

function toNonNegInt(value, max = Number.MAX_SAFE_INTEGER) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function levelFromXp(xp) {
  let lv = 0;
  for (let i = 0; i < RESISTANCE_XP_THRESHOLDS.length; i++) {
    if (xp >= RESISTANCE_XP_THRESHOLDS[i]) lv = i;
  }
  return lv;
}

function nextXpFor(lv) {
  return RESISTANCE_XP_THRESHOLDS[Math.min(lv + 1, RESISTANCE_MAX_LV)];
}

function safeChronicle(state, title, narrative) {
  // logChronicle formats state.clock; skip when the save has no clock at all.
  if (!isPlainObject(state.clock)) return;
  logChronicle(state, title, narrative);
}

function normalizeTitles(raw) {
  const out = {};
  const put = (code, entry) => {
    if (typeof code !== 'string' || !code) return;
    const day = isPlainObject(entry) ? toNonNegInt(entry.unlockedDay) : toNonNegInt(entry);
    out[code] = { unlockedDay: day };
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') put(item, null);
      else if (isPlainObject(item)) put(item.code, item);
    }
  } else if (isPlainObject(raw)) {
    for (const [code, entry] of Object.entries(raw)) {
      if (entry === null || entry === undefined || entry === false) continue;
      put(code, entry);
    }
  }
  return out;
}

function titlesNeedRepair(raw) {
  if (!isPlainObject(raw)) return true;
  for (const entry of Object.values(raw)) {
    if (!isPlainObject(entry)) return true;
    const d = entry.unlockedDay;
    if (!Number.isInteger(d) || d < 0) return true;
  }
  return false;
}

export function ensureResistancesTitlesState(state) {
  const c = ensureCultivationState(state);

  if (!isPlainObject(c.resistances)) c.resistances = {};
  for (const kind of RESISTANCE_KINDS) {
    const r = c.resistances[kind];
    if (!isPlainObject(r)) {
      c.resistances[kind] = { lv: 0, xp: 0 };
      continue;
    }
    r.xp = toNonNegInt(r.xp, RESISTANCE_MAX_XP);
    r.lv = Math.max(toNonNegInt(r.lv, RESISTANCE_MAX_LV), levelFromXp(r.xp));
  }

  if (titlesNeedRepair(c.titles)) c.titles = normalizeTitles(c.titles);

  if (!isPlainObject(c.titleStats)) c.titleStats = {};
  for (const key of Object.keys(DEFAULT_TITLE_STATS)) {
    c.titleStats[key] = toNonNegInt(c.titleStats[key]);
  }

  return { resistances: c.resistances, titles: c.titles, titleStats: c.titleStats };
}

export function evaluateAndUnlockTitles(state) {
  const rt = ensureResistancesTitlesState(state);
  const day = state.clock?.dayIndex ?? 0;
  const unlocked = [];
  for (const def of TITLE_DEFS) {
    if (rt.titles[def.code]) continue;
    if (!def.check(state, rt)) continue;
    rt.titles[def.code] = { unlockedDay: day };
    unlocked.push(def);
    safeChronicle(
      state,
      `Đạo hiệu: ${def.nameVi}`,
      def.isTaboo
        ? `Hung danh lan xa, thiên hạ gọi là "${def.nameVi}". ${def.descVi}`
        : `Thiên đạo ghi danh "${def.nameVi}". ${def.descVi}`
    );
  }
  return unlocked;
}

export function recordResistanceXp(state, kind, amount = 10) {
  const def = RESISTANCE_DEFS[kind];
  if (!def || !Object.hasOwn(RESISTANCE_DEFS, kind)) return null;
  const rt = ensureResistancesTitlesState(state);
  const r = rt.resistances[kind];
  const gain = Number(amount);
  if (!Number.isFinite(gain) || gain <= 0) {
    return { kind, nameVi: def.nameVi, lv: r.lv, xp: r.xp, maxXp: nextXpFor(r.lv), leveledUp: false, newlyUnlockedTitles: [] };
  }

  const prevLv = r.lv;
  r.xp = Math.min(RESISTANCE_MAX_XP, r.xp + Math.floor(gain));
  r.lv = Math.max(prevLv, levelFromXp(r.xp));
  const leveledUp = r.lv > prevLv;

  if (leveledUp) {
    const label = r.lv >= RESISTANCE_MAX_LV ? `${def.nameVi} viên mãn — ${def.apexVi}` : `${def.nameVi} tầng ${r.lv}`;
    safeChronicle(state, `Kháng tính: ${label}`, `Trải qua tôi luyện, ${def.nameVi} đột phá lên tầng ${r.lv}: ${def.summaryVi(r.lv)}.`);
  }

  const newlyUnlockedTitles = evaluateAndUnlockTitles(state);
  return { kind, nameVi: def.nameVi, lv: r.lv, xp: r.xp, maxXp: nextXpFor(r.lv), leveledUp, newlyUnlockedTitles };
}

export function recordTitleProgress(state, statKey, delta = 1) {
  const rt = ensureResistancesTitlesState(state);
  const d = Math.floor(Number(delta));
  if (typeof statKey === 'string' && statKey && Number.isFinite(d) && d > 0
    && statKey !== '__proto__' && statKey !== 'constructor' && statKey !== 'prototype') {
    rt.titleStats[statKey] = toNonNegInt(rt.titleStats[statKey]) + d;
  }
  return evaluateAndUnlockTitles(state);
}

export function hasTitle(state, code) {
  const titles = state?.cultivation?.titles;
  if (isPlainObject(titles)) return Boolean(titles[code]) && Object.hasOwn(titles, code);
  if (titles === undefined || titles === null) return false;
  return Object.hasOwn(normalizeTitles(titles), code);
}

export function getUnlockedTitleCodes(state) {
  const titles = state?.cultivation?.titles;
  if (titles === undefined || titles === null) return [];
  return Object.keys(normalizeTitles(titles));
}

function readResistances(state) {
  const raw = state?.cultivation?.resistances;
  return RESISTANCE_KINDS.map((kind) => {
    const r = isPlainObject(raw?.[kind]) ? raw[kind] : {};
    const xp = toNonNegInt(r.xp, RESISTANCE_MAX_XP);
    const lv = Math.max(toNonNegInt(r.lv, RESISTANCE_MAX_LV), levelFromXp(xp));
    return { def: RESISTANCE_DEFS[kind], lv, xp };
  });
}

export function computeResistanceBonuses(state) {
  let toxicityCut = 0;
  let heartDemonCut = 0;
  let breakthroughBonus = 0;
  let woundMitigationPct = 0;
  let defeatFatigueCut = 0;
  const elementCuts = { 'thủy': 0, 'lôi': 0 };
  const items = [];

  for (const { def, lv, xp } of readResistances(state)) {
    if (lv <= 0) continue;
    const e = def.effects(lv);
    toxicityCut += e.toxicityMultCut;
    heartDemonCut += e.heartDemonMultCut;
    breakthroughBonus += e.breakthroughBonus;
    woundMitigationPct += e.woundMitigationPct;
    defeatFatigueCut += e.defeatFatigueCut;
    elementCuts['thủy'] += e.elementCuts['thủy'];
    elementCuts['lôi'] += e.elementCuts['lôi'];
    items.push({
      code: def.code,
      nameVi: def.nameVi,
      lv,
      maxLv: RESISTANCE_MAX_LV,
      xp,
      maxXp: nextXpFor(lv),
      isApex: lv >= RESISTANCE_MAX_LV,
      apexVi: def.apexVi,
      summaryVi: def.summaryVi(lv)
    });
  }

  const round = (v) => Math.round(v * 1000) / 1000;
  return {
    toxicityMult: Math.max(0.5, round(1 - toxicityCut)),
    heartDemonMult: Math.max(0.5, round(1 - heartDemonCut)),
    breakthroughBonus,
    woundMitigationPct,
    defeatFatigueCut,
    elementCuts,
    activeCount: items.length,
    items
  };
}

export function computeTitleBonuses(state) {
  const out = {
    combatBonus: 0,
    breakthroughBonus: 0,
    woundMitigationPct: 0,
    toxicityCutPct: 0,
    petPowerPct: 0,
    tameBonusPct: 0,
    gateRewardPct: 0,
    masteryXpPct: 0,
    appraisalCutPct: 0,
    fightHeartDemonDelta: 0,
    hasPerseverance: false,
    perseveranceQiCost: 0,
    unlockedCodes: [],
    items: []
  };
  for (const code of getUnlockedTitleCodes(state)) {
    const def = findTitleDef(code);
    if (!def) continue;
    out.unlockedCodes.push(code);
    for (const [key, value] of Object.entries(def.bonuses)) {
      if (key === 'perseveranceQiCost') continue;
      out[key] += value;
    }
    if (def.bonuses.perseveranceQiCost) {
      out.hasPerseverance = true;
      out.perseveranceQiCost = def.bonuses.perseveranceQiCost;
    }
    out.items.push({ code, nameVi: def.nameVi, summaryVi: def.summaryVi, isTaboo: def.isTaboo });
  }
  return out;
}

export function applyPerseveranceWoundGuard(state, severity) {
  const qi = Number(state?.cultivation?.spiritQi ?? 0) || 0;
  if (severity === 'major' && hasTitle(state, 'wound_endurer') && qi >= PERSEVERANCE_QI_COST) {
    state.cultivation.spiritQi = qi - PERSEVERANCE_QI_COST;
    return {
      downgraded: true,
      nextSeverity: 'minor',
      noteVi: 'Nhẫn Nại Đạo Ấn tiêu 12 linh khí hóa giải trọng thương thành khinh thương.'
    };
  }
  return { downgraded: false, nextSeverity: severity, noteVi: '' };
}

export function buildResistancesTitlesView(state) {
  const resistances = computeResistanceBonuses(state).items.map((it) => ({
    code: it.code,
    nameVi: it.nameVi,
    lv: it.lv,
    maxLv: it.maxLv,
    xp: it.xp,
    maxXp: it.maxXp,
    isApex: it.isApex,
    summaryVi: it.summaryVi
  }));
  const titles = computeTitleBonuses(state).items.map((it) => ({ ...it }));
  return { hasAny: resistances.length > 0 || titles.length > 0, resistances, titles };
}

export function renderResistancesTitlesSection(state) {
  const view = buildResistancesTitlesView(state);
  const rows = [];
  for (const r of view.resistances) {
    const def = RESISTANCE_DEFS[r.code];
    rows.push({
      cells: [
        r.isApex ? `${r.nameVi} · ${def.apexVi}` : r.nameVi,
        `Tầng ${r.lv}/${r.maxLv} · ${r.summaryVi}`,
        r.isApex ? 'Viên mãn' : `${r.xp}/${r.maxXp} lịch luyện`
      ],
      title: r.nameVi,
      details: [{ label: 'Mô tả', value: def.descVi }],
      rarityHint: r.isApex ? 'legendary' : 'common',
      isMuted: false
    });
  }
  for (const t of view.titles) {
    const def = findTitleDef(t.code);
    rows.push({
      cells: [`Đạo hiệu: ${t.nameVi}`, t.summaryVi, t.isTaboo ? 'Cấm kỵ' : 'Đã đắc'],
      title: t.nameVi,
      details: [{ label: 'Mô tả', value: def?.descVi ?? '' }],
      rarityHint: t.isTaboo ? 'cursed' : 'rare',
      isMuted: false
    });
  }
  return {
    heading: 'Kháng Tính & Đạo Hiệu',
    columns: ['Hạng mục', 'Cảnh giới / Hiệu ứng', 'Trạng thái'],
    rows,
    viewMode: 'DefaultTable',
    isHiddenWhenEmpty: true
  };
}
