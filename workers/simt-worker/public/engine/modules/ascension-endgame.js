import { SimError } from '../core/state.js';
import { clampFinite, logChronicle } from '../core/state-utils.js';
import { CULTIVATION_TIERS, findContinent } from '../core/world-data.js';

export const REGIONAL_WORLD_EVENTS = Object.freeze([
  Object.freeze({ id: 'thunder_tide', nameVi: 'Thiên Lôi Triều Tịch', continentCode: 'thunder_plain', effectVi: '+25% tu vi lôi pháp' }),
  Object.freeze({ id: 'myriad_sea_market', nameVi: 'Vạn Đảo Hải Thị', continentCode: 'myriad_isles', effectVi: '+20% lợi nhuận thương hội' }),
  Object.freeze({ id: 'star_sand_vein', nameVi: 'Tinh Sa Dẫn Mạch', continentCode: 'star_sands', effectVi: '+30% linh khí bế quan' }),
  Object.freeze({ id: 'mist_ancient_gate', nameVi: 'Mê Vụ Cổ Cảnh Khai', continentCode: 'mist_hidden', effectVi: '+15% cơ duyên dị văn' }),
  Object.freeze({ id: 'crimson_pill_assembly', nameVi: 'Hỏa Nhật Đan Hội', continentCode: 'crimson_sun', effectVi: '+20% hiệu suất luyện đan' }),
  Object.freeze({ id: 'sacred_spirit_tide', nameVi: 'Thánh Vịnh Linh Trào', continentCode: 'sacred_chant', effectVi: '-20% tâm ma khi tĩnh tọa' })
]);

const ASCENSION_DEFAULTS = Object.freeze({ stage: 0, attunement: 0, heartDemonCleared: false, ascended: false, guardianVow: false });
const COMMANDS = Object.freeze(['ascend:attune', 'ascend:face_demon', 'ascend:ascend_heaven', 'ascend:guard_mortal']);

function realmName(tier) {
  return CULTIVATION_TIERS.find((entry) => entry.tier === tier)?.nameVi ?? 'Chưa rõ cảnh giới';
}

function eventAt(dayIndex) {
  const safeDay = Math.max(0, Number(dayIndex) || 0);
  const cycleIndex = Math.floor(safeDay / 15) % REGIONAL_WORLD_EVENTS.length;
  const startDay = Math.floor(safeDay / 15) * 15;
  const event = REGIONAL_WORLD_EVENTS[cycleIndex];
  return {
    ...event,
    cycleIndex,
    daysRemaining: 15 - (safeDay - startDay),
    startDay,
    endDay: startDay + 14,
    continentNameVi: findContinent(event.continentCode)?.nameVi ?? event.continentCode
  };
}

export function getActiveRegionalEvent(dayIndex) {
  return eventAt(dayIndex);
}

export function renderRegionalEventSection(state) {
  const dayIndex = Math.max(0, Number(state?.clock?.dayIndex) || 0);
  const active = eventAt(dayIndex);
  const upcoming = eventAt(active.endDay + 1);
  const row = (event, label) => ({
    key: `regional:${event.id}:${label ? 'active' : 'next'}`,
    title: event.nameVi,
    subtitle: event.continentNameVi,
    cells: [label ? `${event.nameVi} (${label})` : event.nameVi, event.continentNameVi, event.effectVi, `${event.daysRemaining} ngày`],
    details: [
      { label: 'Đại lục', value: event.continentNameVi },
      { label: 'Hiệu ứng', value: event.effectVi },
      { label: 'Thời hạn', value: `${event.daysRemaining} ngày` },
    ],
    commands: [],
    tags: ['chronicle'],
  });
  return {
    heading: 'Thiên Tượng Hải Ngoại (15 Ngày)',
    columns: ['Dị tượng', 'Đại lục', 'Hiệu ứng', 'Thời hạn'],
    viewMode: 'DefaultTable',
    rows: [row(active, 'đang diễn ra'), row(upcoming, 'sắp tới')]
  };
}

export function ensureAscensionState(state) {
  if (!state.ascension || typeof state.ascension !== 'object' || Array.isArray(state.ascension)) {
    state.ascension = { ...ASCENSION_DEFAULTS };
  } else {
    for (const [key, value] of Object.entries(ASCENSION_DEFAULTS)) state.ascension[key] ??= value;
  }
  state.ascension.attunement = clampFinite(Number(state.ascension.attunement), 0, 100);
  return state.ascension;
}

function readAscension(state) {
  const raw = state?.ascension;
  return {
    ...ASCENSION_DEFAULTS,
    ...(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}),
    attunement: clampFinite(Number(raw?.attunement ?? ASCENSION_DEFAULTS.attunement), 0, 100)
  };
}

function requireCommand(commandId) {
  const id = String(commandId ?? '');
  if (!COMMANDS.includes(id)) throw new SimError('ascend.command', 'Nghi thức Phi Thăng không hợp lệ.');
  return id;
}

export function previewAscensionCommand(state, commandId) {
  const id = requireCommand(commandId);
  const ascension = readAscension(state);
  const qi = Number(state?.cultivation?.spiritQi) || 0;
  const previews = {
    'ascend:attune': `Điều hòa thiên địa: tiêu hao ${Math.min(20, Math.max(0, qi))} linh khí, tăng 25 điểm cảm ứng (hiện ${ascension.attunement}/100).`,
    'ascend:face_demon': `Đối diện tâm ma: cần cảm ứng đạt 60/100; tâm ma hiện tại ${Math.max(0, Number(state?.cultivation?.heartDemon) || 0)}.`,
    'ascend:ascend_heaven': `Phi thăng tiên giới: cần cảm ứng 100/100 và đã vượt tâm ma; phần thưởng +80 Điểm luân hồi.`,
    'ascend:guard_mortal': `Lưu lại hộ thế: cần cảm ứng 60/100; nhận +100 danh vọng để bảo hộ phàm trần.`
  };
  return previews[id];
}

function fail(code, message) {
  throw new SimError(code, message);
}

export function executeAscensionCommand(state, commandId) {
  const id = requireCommand(commandId);
  if ((state.cultivation?.realmTier ?? 0) < 5) {
    fail('ascend.realm', 'Cần đạt Hóa Thần mới có thể chuẩn bị Phi Thăng.');
  }
  const ascension = ensureAscensionState(state);
  if (id === 'ascend:attune') {
    if (ascension.ascended || ascension.guardianVow) fail('ascend.closed', 'Đạo lộ này đã định, không thể tiếp tục điều hòa thiên địa.');
    const qi = Number(state.cultivation.spiritQi) || 0;
    if (qi < 15) fail('ascend.qi', 'Cần ít nhất 15 linh khí để điều hòa thiên địa.');
    const cost = Math.min(20, qi);
    state.cultivation.spiritQi = qi - cost;
    ascension.attunement = clampFinite(ascension.attunement + 25, 0, 100);
    ascension.stage = ascension.attunement >= 60 ? 1 : 0;
    const message = `Thiên địa cộng minh, cảm ứng tăng lên ${ascension.attunement}/100.`;
    logChronicle(state, 'Điều Hòa Thiên Địa', message);
    return { ok: true, message, daysAdvanced: 0 };
  }
  if (id === 'ascend:face_demon') {
    if (ascension.attunement < 60) fail('ascend.attunement', 'Cần cảm ứng thiên địa đạt ít nhất 60/100.');
    if (ascension.heartDemonCleared) fail('ascend.demon_cleared', 'Tâm ma đã được hóa giải.');
    ascension.heartDemonCleared = true;
    ascension.stage = 2;
    state.cultivation.heartDemon = Math.max(0, (Number(state.cultivation.heartDemon) || 0) - 15);
    const message = 'Đạo tâm sáng tỏ, tâm ma đã được hóa giải.';
    logChronicle(state, 'Đối Diện Tâm Ma', message);
    return { ok: true, message, daysAdvanced: 0 };
  }
  if (id === 'ascend:ascend_heaven') {
    if (ascension.attunement < 100 || !ascension.heartDemonCleared || ascension.ascended || ascension.guardianVow) {
      fail('ascend.requirements', 'Cần cảm ứng 100/100, hóa giải tâm ma và chưa chọn kết cục đạo lộ.');
    }
    ascension.ascended = true;
    ascension.stage = 3;
    const reincarnation = state.reincarnation && typeof state.reincarnation === 'object' && !Array.isArray(state.reincarnation)
      ? state.reincarnation
      : (state.reincarnation = { lifeNumber: 1, points: 0, totalPointsEarned: 0, pathRecords: {}, pastLives: [], pendingDeath: null });
    reincarnation.points = Math.max(0, Number(reincarnation.points) || 0) + 80;
    reincarnation.totalPointsEarned = Math.max(Number(reincarnation.totalPointsEarned) || 0, reincarnation.points);
    const message = 'Phi thăng tiên giới, lưu danh vạn cổ. Nhận 80 Điểm luân hồi.';
    logChronicle(state, 'Phi Thăng Tiên Giới', message);
    return { ok: true, message, daysAdvanced: 0, ascended: true };
  }
  if (ascension.attunement < 60 || ascension.ascended || ascension.guardianVow) {
    fail('ascend.requirements', 'Cần cảm ứng 60/100 và chưa chọn kết cục đạo lộ.');
  }
  ascension.guardianVow = true;
  ascension.stage = 3;
  state.player ??= {};
  state.player.fame = (Number(state.player.fame) || 0) + 100;
  const message = 'Lập lời thề hộ thế, lưu lại bảo hộ chúng sinh. Nhận 100 danh vọng.';
  logChronicle(state, 'Lời Thề Hộ Thế', message);
  return { ok: true, message, daysAdvanced: 0, guardianVow: true };
}

export function renderAscensionSection(state) {
  const tier = state?.cultivation?.realmTier ?? 0;
  if (tier < 3) return null;
  const ascension = readAscension(state);
  const closed = ascension.ascended || ascension.guardianVow;
  const outcome = ascension.ascended ? 'Đã phi thăng' : ascension.guardianVow ? 'Đã lập lời thề hộ thế' : 'Chưa quyết định';
  const isHoaThan = tier >= 5;
  const rows = [
    {
      key: 'ascend:attune',
      title: 'Điều hòa thiên địa',
      cells: ['Điều hòa thiên địa', `${ascension.attunement}/100`, `${realmName(5)}; cần ít nhất 15 linh khí`, ascension.attunement >= 100 ? 'Viên mãn' : closed ? outcome : 'Sẵn sàng'],
      details: [{ label: 'Cảm ứng', value: `${ascension.attunement}/100` }],
      tags: ['tu'],
      commands: isHoaThan && !closed && ascension.attunement < 100
        ? [{ id: 'ascend:attune', label: 'Điều hòa thiên địa', kind: 'Primary', requiresQuantity: false, hasPreview: true }]
        : [],
    },
    {
      key: 'ascend:face_demon',
      title: 'Đối diện tâm ma',
      cells: ['Đối diện tâm ma', ascension.heartDemonCleared ? 'Đã hóa giải' : 'Chưa hóa giải', 'Cảm ứng đạt 60/100', ascension.heartDemonCleared ? 'Hoàn tất' : closed ? outcome : 'Chờ cảm ứng'],
      details: [{ label: 'Tâm ma', value: ascension.heartDemonCleared ? 'Đã hóa giải' : 'Chưa hóa giải' }],
      tags: ['tu'],
      commands: isHoaThan && !closed && !ascension.heartDemonCleared && ascension.attunement >= 60
        ? [{ id: 'ascend:face_demon', label: 'Đối diện tâm ma', kind: 'Primary', requiresQuantity: false, hasPreview: true }]
        : [],
    },
    {
      key: 'ascend:ascend_heaven',
      title: 'Phi thăng tiên giới',
      cells: ['Phi thăng tiên giới', outcome, 'Cảm ứng 100/100; đã hóa giải tâm ma', closed ? outcome : 'Chờ điều kiện'],
      details: [{ label: 'Thưởng', value: '+80 Điểm luân hồi' }],
      tags: ['tu'],
      commands: isHoaThan && !closed && ascension.attunement >= 100 && ascension.heartDemonCleared
        ? [{ id: 'ascend:ascend_heaven', label: 'Phi thăng tiên giới', kind: 'Primary', requiresQuantity: false, hasPreview: true }]
        : [],
    },
    {
      key: 'ascend:guard_mortal',
      title: 'Lập lời thề hộ thế',
      cells: ['Lập lời thề hộ thế', outcome, 'Cảm ứng đạt 60/100', closed ? outcome : 'Chờ điều kiện'],
      details: [{ label: 'Thưởng', value: '+100 danh vọng' }],
      tags: ['tu'],
      commands: isHoaThan && !closed && ascension.attunement >= 60
        ? [{ id: 'ascend:guard_mortal', label: 'Lập lời thề hộ thế', kind: 'Secondary', requiresQuantity: false, hasPreview: true }]
        : [],
    },
  ];
  return { heading: 'Phi Thăng Tiên Lộ', columns: ['Nghi thức', 'Tiến độ', 'Điều kiện', 'Trạng thái'], viewMode: 'DefaultTable', rows };
}
