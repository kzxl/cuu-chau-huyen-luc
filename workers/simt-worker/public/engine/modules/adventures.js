/** Package A: 3-Wave Tribulation, 3-Floor Push-Your-Luck Mystic Delve, Lifespan & Generational Inheritance. */
import { createRng } from '../core/rng.js';
import { addDays, formatDateShort, toDayIndex } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import {
  SimError,
  ensureAbodeAndEventsState,
  ensureCultivationState,
  ensureGuildAndFavorState,
  ensureInteractiveState,
  ensureWorldSimState,
  getEffectiveLifespan,
  syncSubStage
} from '../core/state.js';
import { CULTIVATION_TIERS, findCity, findMysticRealm } from '../core/world-data.js';
import { getSpiritRootTier } from './character-data.js';
import { findItem } from './economy-data.js';
import { computeCombatBreakdown } from './character-power.js';
import { evaluateBreakthrough } from './world-mystic.js';
import { pushSessionBeat } from './event-beats.js';

const EXPLORE_COOLDOWN = 5;
const DAYS_PER_YEAR = 360;
const WARD_TALISMAN_ID = 28;
const EPIC_DELVE_DROPS = [24, 25, 26, 27, 9];
const RARE_DELVE_DROPS = [8, 14, 15, 16, 21, 22];
const BASE_DELVE_DROPS = [5, 10, 13, 17, 20];

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function qtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

function addBagItem(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Hành trang không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

function roll(state, min, max) {
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const val = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return val;
}

function logChronicle(state, title, narrative) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  const city = findCity(state.player?.currentCityId);
  state.chronicle.push({
    dayIndex: state.clock?.dayIndex ?? 0,
    dateShort: formatDateShort(state.clock),
    title,
    narrative,
    cityId: city?.id ?? 1,
    nameVi: city?.nameVi ?? ''
  });
  if (state.chronicle.length > 120) state.chronicle.splice(0, state.chronicle.length - 120);
}

function tierDef(tierIdx) {
  return CULTIVATION_TIERS.find((t) => t.tier === tierIdx) ?? CULTIVATION_TIERS[0];
}

function advanceClockLocal(state, days) {
  const span = Math.max(0, Math.trunc(days));
  if (span <= 0) return 0;
  const next = addDays(state.clock, span);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + span;
  return span;
}

function assertNoBlockingSession(state, allowedKind = null) {
  ensureInteractiveState(state);
  if (state.activeSession && (!allowedKind || state.activeSession.kind !== allowedKind)) {
    throw new SimError('session.active', `Đang có sự kiện '${state.activeSession.titleVi}' chưa hoàn tất. Hãy xử lý xong trước.`);
  }
}

function tribulationChoices(state, session) {
  const cityId = state.player?.currentCityId ?? 1;
  const c = ensureCultivationState(state);
  const hasWard = qtyAt(state, cityId, WARD_TALISMAN_ID) > 0;
  const hasProtector = (c.hiredProtectorBonus || 0) > 0 || (state.social?.retainers?.length ?? 0) > 0;
  if (session.step === 1) {
    const list = [
      { commandId: 'tribulation:act:steady_mind', label: 'Thủ Tâm Trừ Ma', desc: 'An định thần thức: +0 lực, -8 Tâm Ma, không tổn hao.', tone: 'Secondary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:burn_root', label: 'Đốt Căn Cơ Kháng Ma', desc: '+14 Đạo tâm · -6 Căn cơ · -5 năm thọ nguyên.', tone: 'Danger', screenId: 'self.cultivation' },
    ];
    if (hasWard) {
      const bonus = c.daoPath === 'talisman' ? 26 : 18;
      list.unshift({ commandId: 'tribulation:act:ward_talisman', label: 'Kích Hộ Mạch Phù', desc: `Dùng 1 Hộ Mạch Phù: +${bonus} Đạo tâm, giảm 50% phản phệ.`, tone: 'Primary', screenId: 'self.cultivation' });
    }
    if (hasProtector) {
      list.unshift({ commandId: 'tribulation:act:call_protector', label: 'Hộ Pháp Che Chở', desc: `${c.hiredProtectorBonus > 0 ? c.hiredProtectorLabel || 'Hộ pháp' : 'Môn đồ hợp lực'}: +20 Đạo tâm.`, tone: 'Primary', screenId: 'self.cultivation' });
    }
    return list;
  }
  if (session.step === 2) {
    const list = [
      { commandId: 'tribulation:act:channel_qi', label: 'Dẫn Khí Hóa Hỏa', desc: `Dùng 20 linh khí: +${c.daoPath === 'formation' ? 20 : 14} Đạo tâm.`, tone: 'Primary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:martial_break', label: 'Phá Hỏa Nghênh Kiếp', desc: `+${(c.daoPath === 'sword' || c.daoPath === 'body') ? 18 : 12} Đạo tâm · +8 mệt.`, tone: 'Secondary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:alchemy_shield', label: 'Đan Khí Hộ Thể', desc: `+${c.daoPath === 'alchemy' ? 18 : 10} Đạo tâm · -5 Đan độc.`, tone: 'Secondary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:endure', label: 'Ngưng Thần Cố Thủ', desc: '+6 Đạo tâm · +12 mệt · giảm 25% phản phệ.', tone: 'Secondary', screenId: 'self.cultivation' },
    ];
    return list;
  }
  return [
    { commandId: 'tribulation:act:deflect_array', label: 'Dựng Trận Dẫn Lôi', desc: `+${(c.daoPath === 'formation' || c.daoPath === 'talisman') ? 18 : 12} Đạo tâm.`, tone: 'Primary', screenId: 'self.cultivation' },
    { commandId: 'tribulation:act:all_out', label: 'Toàn Lực Ngạnh Kháng', desc: '+18 Đạo tâm · -8 năm thọ nguyên · +10 mệt.', tone: 'Danger', screenId: 'self.cultivation' },
    { commandId: 'tribulation:act:brace', label: 'Thu Liễm Hộ Mệnh', desc: '+8 Đạo tâm · giảm 50% phản phệ nếu bại.', tone: 'Secondary', screenId: 'self.cultivation' },
  ];
}

function refreshTribulationView(state, session) {
  const waveNames = ['', 'Đợt 1: Tâm Ma Kiếp', 'Đợt 2: Địa Hỏa Kiếp', 'Đợt 3: Cửu Tiêu Thần Lôi'];
  session.subtitleVi = `${waveNames[session.step] || 'Kết toán'} · Độ kiếp ${session.nextNameVi}`;
  session.metrics = [
    { label: 'Đạo Tâm', value: `${session.accumulatedScore}/${session.target}`, tone: session.accumulatedScore >= session.target ? 'Positive' : 'Neutral' },
    { label: 'Phản Phệ', value: `${Math.round(session.backlashMult * 100)}%`, tone: session.backlashMult <= 0.5 ? 'Positive' : 'Warning' },
    { label: 'Chế Độ', value: session.modeLabelVi, tone: 'Neutral' },
  ];
  session.choices = tribulationChoices(state, session);
}

export function startTribulation(state, modeRaw = 'steady') {
  assertNoBlockingSession(state);
  const mode = ['steady', 'pill', 'dao', 'force'].includes(modeRaw) ? modeRaw : 'steady';
  const c = ensureCultivationState(state);
  const f = evaluateBreakthrough(state);
  if (f.currentTier >= 5) throw new SimError('mystic.breakthrough', 'Hóa Thần đã là đỉnh cảnh hiện tại.');
  if (!f.ready) {
    throw new SimError('mystic.breakthrough', `Tu Vi còn thiếu. Cần ${tierDef(f.currentTier).expMax}, đang có ${c.cultivationExp}.`);
  }
  const cityId = state.player?.currentCityId ?? 1;
  let initialScore = f.totalScore;
  const log = [];
  const modeLabels = { steady: 'Ổn Đạo', pill: 'Phục Đan', dao: 'Ngộ Đạo', force: 'Cưỡng Hành' };

  if (mode === 'pill') {
    const pillId = qtyAt(state, cityId, f.recommendedPillId) > 0
      ? f.recommendedPillId
      : (qtyAt(state, cityId, 24) > 0 ? 24 : 0);
    if (!pillId) {
      throw new SimError('mystic.pill_missing', `Cần ${f.recommendedPillNameVi} hoặc Phá Cảnh Đan để Phục Đan Độ Kiếp.`);
    }
    const pillItem = findItem(pillId);
    addBagItem(state, cityId, pillId, -1);
    initialScore += 20;
    c.foundation = clamp((c.foundation ?? 80) + 8, 0, 100);
    const toxGain = c.daoPath === 'alchemy' ? 3 : 6;
    c.pillToxicity = clamp((c.pillToxicity ?? 0) + toxGain, 0, 100);
    log.push(`Phục ${pillItem?.nameVi ?? 'đan dược'}: +20 Đạo tâm nền, +8 Căn cơ, +${toxGain} Đan độc.`);
  } else if (mode === 'dao') {
    if ((c.foundation ?? 80) < 80 || (c.heartDemon ?? 0) > 25 || (c.daoInsights ?? 0) < 2) {
      throw new SimError('mystic.dao_requirements', `Ngộ Đạo Hợp Thiên cần Căn cơ ≥ 80 (${c.foundation}), Tâm ma ≤ 25 (${c.heartDemon}), Ngộ đạo ≥ 2 (${c.daoInsights}).`);
    }
    c.daoInsights -= 2;
    initialScore += 14;
    log.push('Ngộ Đạo Hợp Thiên: +14 Đạo tâm nền (đạt chuẩn chắc chắn ngưng Thiên Đạo Phẩm).');
  } else if (mode === 'force') {
    c.lifespanPenalty = (c.lifespanPenalty || 0) + 8;
    initialScore += 10;
    log.push('Cưỡng Hành Độ Kiếp: tổn hao 8 năm thọ nguyên đổi +10 Đạo tâm nền.');
  } else {
    log.push('Khởi động Thiên Kiếp Ổn Đạo. Vượt qua 3 đợt kiếp để phá cảnh.');
  }

  // Reserve protector bonus cleanly so Wave 1 can deploy it or consume automatically
  const protectorBonus = Math.max(0, Math.trunc(c.hiredProtectorBonus || 0));
  const session = {
    kind: 'tribulation',
    titleVi: `Thiên Kiếp · ${f.nextNameVi}`,
    subtitleVi: '',
    step: 1,
    totalSteps: 3,
    mode,
    modeLabelVi: modeLabels[mode],
    nextTier: f.nextTier,
    nextNameVi: f.nextNameVi,
    target: f.target + 16,
    accumulatedScore: initialScore,
    backlashMult: c.daoPath === 'formation' ? 0.65 : 1.0,
    protectorBonus,
    protectorDeployed: false,
    narrativeVi: 'Mây kiếp đen đặc tụ trên đỉnh đầu. Tâm Ma bắt đầu gặm nhấm thức hải — hãy chọn đối sách cho đợt thứ nhất!',
    log: [],
    beats: [],
    metrics: [],
    choices: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Khởi Kiếp',
    actorVi: 'Thiên Đạo',
    tone: 'warn',
    textVi: log.join(' ') || 'Mây kiếp kéo về cuồn cuộn trên đỉnh đầu!',
    deltaVi: `Đạo tâm ${initialScore}/${session.target}`
  });
  refreshTribulationView(state, session);
  state.activeSession = session;
  return {
    message: `Thiên kiếp ${f.nextNameVi} giáng xuống! Chọn đối sách Đợt 1: Tâm Ma Kiếp.`,
    daysAdvanced: 0
  };
}

export function actTribulation(state, choiceKey) {
  ensureInteractiveState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'tribulation') {
    throw new SimError('tribulation.none', 'Hiện không có thiên kiếp nào đang diễn ra.');
  }
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;
  const key = String(choiceKey || '').trim();

  if (session.step === 1) {
    if (key === 'ward_talisman') {
      if (qtyAt(state, cityId, WARD_TALISMAN_ID) < 1) throw new SimError('bag.insufficient', 'Không có Hộ Mạch Phù.');
      addBagItem(state, cityId, WARD_TALISMAN_ID, -1);
      const gain = c.daoPath === 'talisman' ? 26 : 18;
      session.accumulatedScore += gain;
      session.backlashMult *= 0.5;
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: 'Ngươi', tone: 'positive', textVi: 'Kích Hộ Mạch Phù kết thành màn vàng chắn sạch tâm ma xâm nhập.', deltaVi: `+${gain} Đạo tâm · -50% phản phệ` });
    } else if (key === 'call_protector') {
      let who = 'Môn đồ hợp trận';
      if ((c.hiredProtectorBonus || 0) > 0) {
        who = c.hiredProtectorLabel || 'Hộ pháp';
        c.hiredProtectorBonus = 0;
        c.hiredProtectorLabel = '';
      } else if ((state.social?.retainers?.length ?? 0) === 0) {
        throw new SimError('tribulation.no_protector', 'Chưa thuê hộ pháp và chưa có môn đồ.');
      }
      session.accumulatedScore += 20;
      session.protectorDeployed = true;
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: who, tone: 'positive', textVi: `${who} đồng loạt kết ấn che chở, đẩy lùi huyễn ảnh tâm ma.`, deltaVi: '+20 Đạo tâm' });
    } else if (key === 'burn_root') {
      session.accumulatedScore += 14;
      c.foundation = clamp((c.foundation ?? 80) - 6, 20, 100);
      c.lifespanPenalty = (c.lifespanPenalty || 0) + 5;
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: 'Ngươi', tone: 'danger', textVi: 'Nghiến răng đốt một phần căn cơ, lấy ý chí sắt đá thiêu rụi tâm ma.', deltaVi: '+14 Đạo tâm · -5 năm thọ' });
    } else if (key === 'steady_mind') {
      c.heartDemon = clamp((c.heartDemon ?? 0) - 8, 0, 100);
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: 'Ngươi', tone: 'info', textVi: 'Thủ tâm như gương cổ, mặc huyễn ảnh tan biến vô thanh.', deltaVi: '-8 Tâm ma' });
    } else {
      throw new SimError('tribulation.choice', `Lựa chọn Đợt 1 không hợp lệ: ${key}`);
    }
    session.step = 2;
    session.narrativeVi = 'Tâm Ma vừa tan, Địa Hỏa từ lòng đất bùng lên thiêu đốt kinh mạch! Chọn đối sách Đợt 2!';
    refreshTribulationView(state, session);
    return { message: 'Đã vượt Đợt 1 (Tâm Ma Kiếp). Tiến sang Đợt 2: Địa Hỏa Kiếp!', daysAdvanced: 0 };
  }

  if (session.step === 2) {
    if (key === 'channel_qi') {
      const spend = Math.min(20, c.spiritQi || 0);
      const gain = spend >= 20 ? (c.daoPath === 'formation' ? 20 : 14) : 6;
      c.spiritQi = Math.max(0, (c.spiritQi || 0) - spend);
      session.accumulatedScore += gain;
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'positive', textVi: `Dẫn ${spend} linh khí xoay chuyển, hóa giải ngọn địa hỏa cuộn trào.`, deltaVi: `+${gain} Đạo tâm` });
    } else if (key === 'martial_break') {
      const gain = (c.daoPath === 'sword' || c.daoPath === 'body') ? 18 : 12;
      session.accumulatedScore += gain;
      state.player.fatigue = clamp((state.player.fatigue || 0) + 8, 0, 100);
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'info', textVi: 'Xung thẳng qua biển lửa bằng cương kình, mở toang đường thông mạch.', deltaVi: `+${gain} Đạo tâm · +8 mệt` });
    } else if (key === 'alchemy_shield') {
      const gain = c.daoPath === 'alchemy' ? 18 : 10;
      session.accumulatedScore += gain;
      c.pillToxicity = clamp((c.pillToxicity || 0) - 5, 0, 100);
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'positive', textVi: 'Mượn dư nhiệt địa hỏa luyện tan cặn đan độc trong kinh mạch.', deltaVi: `+${gain} Đạo tâm · -5 Đan độc` });
    } else if (key === 'endure') {
      session.accumulatedScore += 6;
      session.backlashMult *= 0.75;
      state.player.fatigue = clamp((state.player.fatigue || 0) + 12, 0, 100);
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'warn', textVi: 'Thu liễm chân nguyên cố thủ giữa biển lửa rực nóng.', deltaVi: '+6 Đạo tâm · -25% phản phệ' });
    } else {
      throw new SimError('tribulation.choice', `Lựa chọn Đợt 2 không hợp lệ: ${key}`);
    }
    session.step = 3;
    session.narrativeVi = 'Đợt cuối cùng! Cửu Tiêu Thần Lôi giáng thẳng xuống đỉnh đầu — quyết định thành bại trong gang tấc!';
    refreshTribulationView(state, session);
    return { message: 'Đã vượt Đợt 2 (Địa Hỏa Kiếp). Tiến sang Đợt 3: Cửu Tiêu Thần Lôi!', daysAdvanced: 0 };
  }

  // Wave 3 resolution
  if (key === 'deflect_array') {
    const gain = (c.daoPath === 'formation' || c.daoPath === 'talisman') ? 18 : 12;
    session.accumulatedScore += gain;
    pushSessionBeat(session, { step: 3, phaseVi: 'Đợt 3 · Thần Lôi', actorVi: 'Ngươi', tone: 'epic', textVi: 'Dựng trận kỳ dẫn lôi nhập địa, bẻ cong cột sét Cửu Tiêu!', deltaVi: `+${gain} Đạo tâm` });
  } else if (key === 'all_out') {
    session.accumulatedScore += 18;
    c.lifespanPenalty = (c.lifespanPenalty || 0) + 8;
    state.player.fatigue = clamp((state.player.fatigue || 0) + 10, 0, 100);
    pushSessionBeat(session, { step: 3, phaseVi: 'Đợt 3 · Thần Lôi', actorVi: 'Ngươi', tone: 'danger', textVi: 'Dốc cạn sinh cơ nghênh đón cột lôi cuối cùng!', deltaVi: '+18 Đạo tâm · -8 năm thọ' });
  } else if (key === 'brace') {
    session.accumulatedScore += 8;
    session.backlashMult *= 0.5;
    pushSessionBeat(session, { step: 3, phaseVi: 'Đợt 3 · Thần Lôi', actorVi: 'Ngươi', tone: 'info', textVi: 'Cuộn tròn chân nguyên bảo toàn đạo đài giữa biển sét trắng xóa.', deltaVi: '+8 Đạo tâm · -50% phản phệ' });
  } else {
    throw new SimError('tribulation.choice', `Lựa chọn Đợt 3 không hợp lệ: ${key}`);
  }

  // Ensure any unused hired protector is cleared post-tribulation
  if (c.hiredProtectorBonus > 0 && !session.protectorDeployed) {
    c.hiredProtectorBonus = 0;
    c.hiredProtectorLabel = '';
  }

  const score = session.accumulatedScore;
  const target = session.target;
  const mult = session.backlashMult;
  state.activeSession = null;
  advanceClockLocal(state, 1);

  if (score < target) {
    c.breakthroughAttempts = (c.breakthroughAttempts || 0) + 1;
    const qiLoss = Math.round(14 * mult);
    const demonGain = Math.round(14 * mult);
    const fatGain = Math.round(16 * mult);
    c.spiritQi = Math.max(0, (c.spiritQi || 0) - qiLoss);
    c.heartDemon = clamp((c.heartDemon || 0) + demonGain, 0, 100);
    state.player.fatigue = clamp((state.player.fatigue || 0) + fatGain, 0, 100);
    if (session.mode === 'force') {
      const expLoss = Math.round((c.cultivationExp || 0) * 0.1);
      c.cultivationExp = Math.max(tierDef(c.realmTier).minExp, (c.cultivationExp || 0) - expLoss);
    }
    logChronicle(state, 'Độ kiếp thất bại', `Không vượt qua 3 đợt kiếp ${session.nextNameVi} (${score}/${target}). Hao ${qiLoss} khí, tâm ma +${demonGain}.`);
    return {
      message: `Thiên kiếp chưa qua (${score}/${target})! Hao ${qiLoss} linh khí, mệt +${fatGain}, tâm ma +${demonGain}. Lần sau +14 Đạo tâm.`,
      daysAdvanced: 1
    };
  }

  const margin = score - target;
  const quality = (session.mode === 'dao' || (margin >= 16 && c.foundation >= 85 && c.heartDemon <= 20))
    ? 'Thiên Đạo Phẩm'
    : (margin >= 6 && c.foundation >= 65)
      ? 'Địa Phẩm'
      : 'Phàm Phẩm';
  const statGain = quality === 'Thiên Đạo Phẩm' ? 4 : quality === 'Địa Phẩm' ? 2 : 1;
  const qiBonusGain = quality === 'Thiên Đạo Phẩm' ? 25 : quality === 'Địa Phẩm' ? 10 : 0;
  const dpGain = quality === 'Thiên Đạo Phẩm' ? 2 : 1;

  c.realmTier = session.nextTier;
  c.subStage = 0;
  c.breakthroughAttempts = 0;
  c.maxQiBonus = (c.maxQiBonus || 0) + qiBonusGain;
  c.heartDemon = clamp((c.heartDemon || 0) - 18, 0, 100);
  const next = tierDef(c.realmTier);
  c.spiritQi = next.maxQi + c.maxQiBonus;
  c.realmQualities.push({ tier: next.tier, nameVi: next.nameVi, quality });

  if (state.player?.attributes) {
    for (const k of ['war', 'int', 'wil', 'con']) {
      state.player.attributes[k] = Math.min(150, (state.player.attributes[k] ?? 50) + statGain);
    }
  }
  state.player.stamina = state.player.maxStamina ?? 120;
  state.player.destinyPoints = Math.trunc((state.player?.destinyPoints ?? 0) + dpGain);
  state.player.fame = Math.min(99999, (state.player.fame ?? 0) + 50 * next.tier + (quality === 'Thiên Đạo Phẩm' ? 40 : 0));
  const life = getEffectiveLifespan(state);
  logChronicle(state, `Vượt 3 đợt kiếp · ${quality}`, `Ngưng thành ${next.nameVi} (${quality}) · Đạo tâm ${score}/${target}. Thọ nguyên đạt ${life.maxYears} năm!`);
  return {
    message: `Vượt trọn 3 đợt Thiên Kiếp! Phá cảnh lên ${next.nameVi} [${quality}] (${score}/${target}). +${statGain} tứ duy, +${dpGain} điểm mệnh, thọ nguyên nâng lên ${life.maxYears} năm!`,
    daysAdvanced: 1
  };
}

function refreshDelveView(state, session) {
  const floorNames = ['', 'Tầng 1: Ngoại Vi', 'Tầng 2: Nội Điện', 'Tầng 3: Cấm Địa Cổ Tích'];
  const cityId = state.player?.currentCityId ?? 1;
  const hasWard = qtyAt(state, cityId, WARD_TALISMAN_ID) > 0;
  session.subtitleVi = `${floorNames[session.step] || ''} · ${session.realmNameVi}`;
  session.metrics = [
    { label: 'Tu Vi gom', value: String(session.loot.exp), tone: 'Positive' },
    { label: 'Ngân lượng', value: `${session.loot.cash} quan`, tone: 'Positive' },
    { label: 'Bảo vật', value: `${session.loot.items.length} món`, tone: 'Neutral' },
  ];
  const choices = [];
  if (session.step < 3) {
    choices.push({ commandId: 'delve:act:deeper', label: `Tiến xuống Tầng ${session.step + 1}`, desc: session.step === 1 ? 'Cơ hội ×1.8 thưởng + kỳ vật hiếm.' : 'Thử thách thủ hộ thú: ×2.6 thưởng + bảo vật cực phẩm!', tone: 'Danger', screenId: 'world.realms' });
    if (hasWard) {
      choices.push({ commandId: 'delve:act:use_ward', label: 'Dùng Hộ Mạch Phù', desc: 'Mở đường an toàn 100%, chắc chắn thắng tầng kế tiếp + thưởng phụ.', tone: 'Primary', screenId: 'world.realms' });
    }
    choices.push({ commandId: 'delve:act:retreat', label: 'Thu Bảo Rút Lui', desc: 'Giữ trọn 100% chiến lợi phẩm hiện tại và rời bí cảnh.', tone: 'Secondary', screenId: 'world.realms' });
  } else {
    choices.push({ commandId: 'delve:act:retreat', label: 'Mang Bảo Trở Về', desc: 'Kết toán chiến lợi phẩm Cấm Địa.', tone: 'Primary', screenId: 'world.realms' });
  }
  session.choices = choices;
}

function finalizeDelve(state, session, noteVi) {
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;
  const loot = session.loot;
  c.cultivationExp = clamp((c.cultivationExp || 0) + Math.round(loot.exp), 0, 2500);
  syncSubStage(state, CULTIVATION_TIERS);
  const tier = tierDef(c.realmTier);
  c.spiritQi = clamp((c.spiritQi || 0) + Math.round(loot.qi), 0, tier.maxQi + Math.max(0, c.maxQiBonus || 0));
  if (loot.cash > 0) {
    payLiquid(state, Math.round(loot.cash), 'MYSTIC.DELVE', `Thu hoạch bí cảnh ${session.realmNameVi}`, 'world');
  }
  if (loot.insights > 0) c.daoInsights = clamp((c.daoInsights || 0) + loot.insights, 0, 99);
  if (loot.foundation > 0) c.foundation = clamp((c.foundation || 80) + loot.foundation, 0, 100);
  if (loot.fame > 0) state.player.fame = Math.min(99999, (state.player.fame || 0) + loot.fame);
  for (const itemId of loot.items) addBagItem(state, cityId, itemId, 1);

  const days = Math.max(1, session.step);
  advanceClockLocal(state, days);
  if (!state.mysticVisits) state.mysticVisits = {};
  const prev = state.mysticVisits[session.realmId] || { discoveredDay: state.clock.dayIndex, lastExploredDay: null, exploreCount: 0 };
  prev.lastExploredDay = state.clock.dayIndex;
  prev.exploreCount = (prev.exploreCount || 0) + 1;
  state.mysticVisits[session.realmId] = prev;
  state.activeSession = null;

  const itemNames = loot.items.map((id) => findItem(id)?.nameVi || `#${id}`).join(', ');
  logChronicle(state, `Thám hiểm ${session.realmNameVi}`, `${noteVi} Thu +${loot.exp} Tu Vi, +${loot.cash} quan${itemNames ? `, ${itemNames}` : ''}.`);
  return {
    message: `${noteVi} Rời ${session.realmNameVi}: +${Math.round(loot.exp)} Tu Vi, +${Math.round(loot.qi)} khí, +${Math.round(loot.cash)} quan${itemNames ? `, ${itemNames}` : ''}. Phong ấn ${EXPLORE_COOLDOWN} ngày.`,
    daysAdvanced: days
  };
}

export function startDelve(state, realmCode) {
  assertNoBlockingSession(state);
  const realm = findMysticRealm(realmCode);
  if (!realm) throw new SimError('mystic.realm', 'Không tìm thấy bí cảnh này.');
  const tier = state.cultivation?.realmTier ?? 0;
  if (tier < realm.minRealmTier) throw new SimError('mystic.tier', `${realm.nameVi} yêu cầu cảnh giới bậc ${realm.minRealmTier}.`);
  if ((state.player?.fatigue ?? 0) >= 92) throw new SimError('mystic.fatigue', 'Mệt ≥92%, chưa đủ sức vào bí cảnh.');
  if ((state.player?.stamina ?? 0) < 10) throw new SimError('mystic.stamina', 'Cần tối thiểu 10 thể lực.');
  const visit = state.mysticVisits?.[realm.id] ?? state.mysticVisits?.[String(realm.id)];
  const cd = visit?.lastExploredDay != null ? Math.max(0, visit.lastExploredDay + EXPLORE_COOLDOWN - (state.clock?.dayIndex ?? 0)) : 0;
  if (cd > 0) throw new SimError('mystic.cooldown', `${realm.nameVi} còn ${cd} ngày phong ấn.`);

  const rootMult = getSpiritRootTier(ensureCultivationState(state).rootGrade).expMult;
  const baseExp = Math.round((14 + realm.dangerLevel * 7) * rootMult);
  const baseQi = 8 + realm.dangerLevel * 3;
  const baseCash = 30 + realm.dangerLevel * 18;
  const firstItem = BASE_DELVE_DROPS[roll(state, 0, BASE_DELVE_DROPS.length - 1)];

  const session = {
    kind: 'delve',
    titleVi: `Thám Hiểm · ${realm.nameVi}`,
    subtitleVi: '',
    step: 1,
    totalSteps: 3,
    realmId: realm.id,
    realmCode: realm.code,
    realmNameVi: realm.nameVi,
    dangerLevel: realm.dangerLevel,
    loot: { exp: baseExp, qi: baseQi, cash: baseCash, insights: 0, foundation: 2, fame: 4, items: [firstItem] },
    narrativeVi: `Đặt chân vào Ngoại Vi ${realm.nameVi}. Ngươi đã nhặt được +${baseExp} Tu Vi, +${baseCash} quan và 1 ${findItem(firstItem)?.nameVi}. Tiến sâu hay thu bảo rút lui?`,
    log: [],
    beats: [],
    metrics: [],
    choices: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Tầng 1 · Ngoại Vi',
    actorVi: realm.nameVi,
    tone: 'positive',
    textVi: `Khói linh khí tan ra nơi Ngoại Vi, phát hiện bảo túi tán tu để lại: 1 ${findItem(firstItem)?.nameVi}.`,
    deltaVi: `+${baseExp} TV · +${baseCash}q`
  });
  refreshDelveView(state, session);
  state.activeSession = session;
  return { message: `Bước vào Ngoại Vi ${realm.nameVi}. Có thể rút lui giữ bảo hoặc mạo hiểm xuống tầng 2.`, daysAdvanced: 0 };
}

export function actDelve(state, choiceKey) {
  ensureInteractiveState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'delve') throw new SimError('delve.none', 'Không có chuyến thám hiểm bí cảnh nào đang mở.');
  const key = String(choiceKey || '').trim();
  const cityId = state.player?.currentCityId ?? 1;

  if (key === 'retreat') {
    return finalizeDelve(state, session, `Thu bảo rút lui từ Tầng ${session.step}.`);
  }

  let guaranteed = false;
  if (key === 'use_ward') {
    if (qtyAt(state, cityId, WARD_TALISMAN_ID) < 1) throw new SimError('bag.insufficient', 'Không có Hộ Mạch Phù.');
    addBagItem(state, cityId, WARD_TALISMAN_ID, -1);
    guaranteed = true;
    pushSessionBeat(session, { step: session.step, phaseVi: 'Phá Trận', actorVi: 'Ngươi', tone: 'positive', textVi: 'Đốt Hộ Mạch Phù soi rọi cổ trận, mở thông lối an toàn!', deltaVi: '-1 Hộ Mạch Phù' });
  } else if (key !== 'deeper') {
    throw new SimError('delve.choice', `Lựa chọn bí cảnh không hợp lệ: ${key}`);
  }

  const nextFloor = session.step + 1;
  const combat = computeCombatBreakdown(state).total;
  const lck = state.player?.attributes?.lck ?? 50;
  const dao = state.cultivation?.daoPath;
  const pathBonus = (dao === 'formation' || dao === 'talisman' || dao === 'beast') ? 15 : 0;

  if (nextFloor === 2) {
    session.step = 2;
    const threshold = session.dangerLevel * 20 + 38;
    const score = combat + Math.floor(lck * 0.4) + pathBonus + roll(state, 1, 20);
    if (guaranteed || score >= threshold) {
      const addExp = Math.round(session.loot.exp * 0.8);
      const addCash = Math.round(session.loot.cash * 0.8);
      const drop = RARE_DELVE_DROPS[roll(state, 0, RARE_DELVE_DROPS.length - 1)];
      session.loot.exp += addExp;
      session.loot.qi += 12;
      session.loot.cash += addCash;
      session.loot.insights += 1;
      session.loot.fame += 8;
      session.loot.items.push(drop);
      session.narrativeVi = `Vượt qua trận cổ Nội Điện! Thu thêm +${addExp} Tu Vi, +${addCash} quan, +1 Ngộ đạo và 1 ${findItem(drop)?.nameVi}. Tiến vào Cấm Địa cuối cùng?`;
      pushSessionBeat(session, { step: 2, phaseVi: 'Tầng 2 · Nội Điện', actorVi: 'Ngươi', tone: 'epic', textVi: `Phá giải trận cổ Nội Điện, nhặt được ${findItem(drop)?.nameVi} phát linh quang rực rỡ!`, deltaVi: `+${addExp} TV · +1 Ngộ đạo` });
    } else {
      const lostCash = Math.round(session.loot.cash * 0.2);
      session.loot.cash = Math.max(0, session.loot.cash - lostCash);
      state.player.fatigue = clamp((state.player.fatigue || 0) + 14, 0, 100);
      state.player.stamina = Math.max(0, (state.player.stamina || 0) - 14);
      session.narrativeVi = `Sập bẫy cổ trận ở Nội Điện! Mệt +14, rơi ${lostCash} quan. Nên rút lui hay mạo hiểm tiến vào Cấm Địa?`;
      pushSessionBeat(session, { step: 2, phaseVi: 'Tầng 2 · Cạm Bẫy', actorVi: 'Cổ Trận', tone: 'danger', textVi: `Vấp phải sát trận ẩn dưới gạch đá, buộc phải xả linh lực thoát thân.`, deltaVi: `-${lostCash}q · +14 mệt` });
    }
    refreshDelveView(state, session);
    return { message: `Đã vào Tầng 2 (Nội Điện) của ${session.realmNameVi}.`, daysAdvanced: 0 };
  }

  // Floor 3 guardian trial
  session.step = 3;
  const bossThreshold = session.dangerLevel * 24 + 55;
  const bossScore = combat + Math.floor(lck * 0.5) + pathBonus + roll(state, 1, 25);
  if (guaranteed || bossScore >= bossThreshold) {
    const addExp = Math.round(session.loot.exp * 0.6) + 25;
    const addCash = Math.round(session.loot.cash * 0.6) + 60;
    const drop = EPIC_DELVE_DROPS[roll(state, 0, EPIC_DELVE_DROPS.length - 1)];
    session.loot.exp += addExp;
    session.loot.qi += 20;
    session.loot.cash += addCash;
    session.loot.insights += 2;
    session.loot.foundation += 6;
    session.loot.fame += 25;
    session.loot.items.push(drop);
    return finalizeDelve(state, session, `Phá giải Cấm Địa Cổ Tích, trảm thủ hộ thú! (+1 ${findItem(drop)?.nameVi}, +2 Ngộ đạo)`);
  }

  // Defeat keeps 45% of accumulated loot
  session.loot.exp = Math.round(session.loot.exp * 0.45);
  session.loot.qi = Math.round(session.loot.qi * 0.45);
  session.loot.cash = Math.round(session.loot.cash * 0.45);
  session.loot.items = session.loot.items.slice(0, Math.max(1, Math.floor(session.loot.items.length / 2)));
  state.player.fatigue = clamp((state.player.fatigue || 0) + 22, 0, 100);
  state.player.stamina = Math.max(0, (state.player.stamina || 0) - 20);
  return finalizeDelve(state, session, 'Bị thủ hộ thú Cấm Địa đẩy lùi, giữ lại 45% chiến lợi phẩm.');
}

export function executeInheritance(state, heirIdRaw, isForced = false) {
  ensureCultivationState(state);
  ensureAbodeAndEventsState(state);
  ensureGuildAndFavorState(state);
  const sim = ensureWorldSimState(state);
  const life = getEffectiveLifespan(state);
  const heirs = Array.isArray(sim.lineage?.heirs) ? sim.lineage.heirs : [];
  let heir = heirs.find((h) => String(h.id) === String(heirIdRaw));

  if (!isForced && life.remainingYears > 30 && !(heir && (heir.realmExp || 0) >= 40 && life.ageYears >= 50)) {
    throw new SimError('succession.too_early', `Thọ nguyên còn ${life.remainingYears} năm (truyền thừa tự nguyện mở khi còn ≤30 năm, hoặc truyền nhân ≥40 Tu Vi & bạn ≥50 tuổi).`);
  }

  if (!heir) {
    if (heirs.length > 0) {
      heir = [...heirs].sort((a, b) => (b.talent + b.realmExp) - (a.talent + a.realmExp))[0];
    } else if (isForced) {
      heir = { id: 0, nameVi: 'Tân Truyền Nhân', talent: 70, realmExp: 20, age: 18 };
    } else {
      throw new SimError('succession.no_heir', 'Hãy thu nhận ít nhất 1 truyền nhân ở Gia Tộc trước khi truyền thừa.');
    }
  }

  const prevName = state.player?.name || 'Tiền Bối';
  const prevGen = life.generation;
  const keepLiquid = Math.round((state.ledger?.liquid ?? 0) * 0.75);
  const keepSafe = Math.round((state.ledger?.safe ?? 0) * 0.75);
  state.ledger.liquid = keepLiquid;
  state.ledger.safe = keepSafe;

  // Transfer 50% of guild ranks (rounded up, min 1 if joined)
  for (const m of Object.values(state.guilds.memberships)) {
    if (m && m.rank > 1) m.rank = Math.max(1, Math.ceil(m.rank * 0.5));
  }

  const c = state.cultivation;
  c.generation = prevGen + 1;
  c.ageYears = 18;
  c.ageDayCarry = 0;
  c.lifespanPenalty = 0;
  c.rootGrade = Math.min(5, Math.max(c.rootGrade || 1, 1) + 1);
  c.realmTier = Math.min(2, Math.floor((heir.realmExp || 0) / 60));
  c.subStage = 0;
  c.cultivationExp = Math.min(250, (heir.realmExp || 0) * 2);
  c.foundation = 88;
  c.heartDemon = 0;
  c.pillToxicity = 0;
  c.breakthroughAttempts = 0;
  const nextTier = tierDef(c.realmTier);
  c.spiritQi = nextTier.maxQi + Math.max(0, c.maxQiBonus || 0);

  if (state.player) {
    state.player.name = heir.nameVi;
    state.player.spiritRoot = getSpiritRootTier(c.rootGrade).nameVi;
    state.player.fatigue = 0;
    state.player.stress = 0;
    state.player.stamina = state.player.maxStamina ?? 120;
    state.player.fame = Math.max(100, Math.round((state.player.fame || 0) * 0.45));
  }

  if (heir.id !== 0) {
    sim.lineage.heirs = heirs.filter((h) => h.id !== heir.id);
  }
  sim.lineage.spouseNpcId = null;
  sim.lineage.spouseNameVi = '';
  sim.lineage.marriedDay = null;
  state.activeSession = null;

  logChronicle(state, `Truyền thừa Thế hệ ${c.generation}`, `${prevName} tọa hóa, truyền lại Động phủ, 75% gia sản & ${state.player.spiritRoot} cho ${heir.nameVi}!`);
  return {
    message: `Truyền thừa hoàn tất! Thế hệ ${c.generation}: ${heir.nameVi} kế thừa Động phủ, hành trang, 75% gia sản và ${state.player.spiritRoot}!`,
    daysAdvanced: 0
  };
}

export function tickLifespanDays(state, days) {
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (span <= 0) return;
  const c = ensureCultivationState(state);
  c.ageDayCarry = (c.ageDayCarry || 0) + span;
  while (c.ageDayCarry >= DAYS_PER_YEAR) {
    c.ageDayCarry -= DAYS_PER_YEAR;
    c.ageYears = (c.ageYears ?? 22) + 1;
    const life = getEffectiveLifespan(state);
    if (life.ageYears >= life.maxYears) {
      executeInheritance(state, null, true);
      break;
    }
  }
}

export function executeAdventureCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'tribulation' && parts[1] === 'start') return startTribulation(state, parts[2] || 'steady');
  if (parts[0] === 'tribulation' && parts[1] === 'act') return actTribulation(state, parts[2]);
  if (parts[0] === 'delve' && parts[1] === 'start') return startDelve(state, parts[2]);
  if (parts[0] === 'delve' && parts[1] === 'act') return actDelve(state, parts[2]);
  if (parts[0] === 'succession' && parts[1] === 'inherit') return executeInheritance(state, parts[2], false);
  throw new SimError('adventure.unknown', `Lệnh lịch luyện không hợp lệ: ${commandId}`);
}

export function previewAdventureCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'tribulation') return 'Vượt 3 đợt Thiên Kiếp (Tâm Ma → Địa Hỏa → Cửu Tiêu Lôi) để phá cảnh giới và tăng thọ nguyên.';
  if (parts[0] === 'delve') return 'Thám hiểm 3 tầng (Ngoại Vi → Nội Điện → Cấm Địa): có thể rút lui giữ bảo hoặc mạo hiểm lấy thưởng cực phẩm.';
  if (parts[0] === 'succession') return 'Truyền thừa sang đời sau: giữ 100% Động phủ & hành trang, 75% gia sản, 50% phẩm hội, +1 bậc linh căn.';
  return `Thực hiện ${commandId}.`;
}
