/** Split from npc-interactions.js — sessions. */
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { assertCanActAtCity, npcCityIdOf } from '../../core/presence-guards.js';
import { GATE_RANKS, findCity } from '../../core/world-data.js';
import { logChronicle } from '../../core/state-utils.js';
import { findHero, getNpcPersona } from '../character-data.js';
import { findItem } from '../economy-data.js';
import { scaleFatigueGain } from '../constitutions.js';
import { computeCombatBreakdown } from '../character-power.js';
import { adjustNpcGrudge, getNpcDynamicState } from '../world-sim.js';
import { gateGrade } from '../gates.js';
import { pushSessionBeat } from '../event-beats.js';
import { int, roll, qtyAt, addBagItem, adjustAffinity, adjustFavor, recordNpcMemory, pushWorldFeed, applyNpcRipple } from './shared.js';
import { SPAR_ROLLS, settleSpar } from '../sparring.js';
import { findProposal, removeProposal } from './proposals.js';
import { settleCourtshipAction } from './courtship.js';
import { buildCombatClash } from '../skills/combat.js';

function refreshCoopChoices(session) {
  session.choices = [
    { commandId: 'npc_coop:act:combo', label: 'Hợp Kích Trảm Phá', desc: 'Phối hợp sát chiêu với đồng đạo (+điểm lớn, tốn 12 thể lực).', tone: 'Primary', screenId: 'social.letters' },
    { commandId: 'npc_coop:act:shield', label: 'Dựng Trận Hộ Thế', desc: 'Bọc lót cho đồng đội phản công (+điểm ổn, ít hao tổn).', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_coop:act:flank', label: 'Tập Kích Sườn Địch', desc: 'Dùng thân pháp phá hạch yêu thú (+cơ hội thưởng cao).', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_coop:act:retreat', label: 'Thu Quân Bảo Toàn', desc: 'Chủ động rút lui giữ tính mạng và hảo cảm.', tone: 'Danger', screenId: 'social.letters' }
  ];
}

function refreshRescueChoices(session) {
  session.choices = [
    { commandId: 'npc_rescue:act:charge', label: 'Trực Diện Phá Vây', desc: 'Dốc toàn lực mở đường máu (tốn 14 thể lực, hiệu quả cao).', tone: 'Primary', screenId: 'social.letters' },
    { commandId: 'npc_rescue:act:array', label: 'Bày Mê Trận Chắn Địch', desc: 'Tiêu 10 linh khí ngăn truy binh mà không tổn thể lực.', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_rescue:act:decoy', label: 'Dương Đông Kích Tây', desc: 'Đánh lạc hướng địch thủ bằng mưu trí.', tone: 'Secondary', screenId: 'social.letters' }
  ];
}

function refreshSparChoices(session) {
  session.choices = [
    { commandId: 'npc_spar:act:fierce', label: 'Cương Mãnh Phá Chiêu', desc: 'Dùng uy lực trực diện áp đảo thế công.', tone: 'Primary', screenId: 'social.letters' },
    { commandId: 'npc_spar:act:fluid', label: 'Nhu Trung Hữu Cương', desc: 'Hóa giải kình lực rồi mượn đà phản kích.', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_spar:act:break', label: 'Nhắm Sơ Hở Luận Đạo', desc: 'Tìm khe hở trong đạo ý đối phương (tăng Ngộ Đạo).', tone: 'Secondary', screenId: 'social.letters' }
  ];
}

function startCoopSession(state, prop) {
  const sim = ensureWorldSimState(state);
  const gate = (sim.gates || []).find((g) => g.id === prop.gateId);
  const meta = GATE_RANKS[prop.gateRank] ?? GATE_RANKS.E;
  const { rankVi } = gateGrade(prop.gateRank);
  const session = {
    kind: 'npc_coop',
    titleVi: `Đồng Hành Phong Ấn · ${prop.gateTitleVi}`,
    subtitleVi: `Đồng hành cùng ${prop.npcNameVi} · ${rankVi}`,
    step: 1,
    totalSteps: 3,
    proposalId: prop.id,
    gateId: prop.gateId,
    gateRank: prop.gateRank,
    gateRankVi: rankVi,
    gateTitleVi: prop.gateTitleVi,
    anchorCityId: prop.cityId,
    npcId: prop.npcId,
    npcNameVi: prop.npcNameVi,
    score: 0,
    hp: 100,
    rewardCash: Math.round((meta.baseCash ?? 120) * 0.65),
    rewardExp: Math.round((meta.baseExp ?? 40) * 0.65),
    coreItemId: meta.coreItemId,
    metrics: [
      { label: 'Tiến độ tầng', value: '1/3', tone: 'Neutral' },
      { label: 'Sinh lực', value: '100%', tone: 'Positive' },
      { label: 'Chiến ý', value: '0/60', tone: 'Neutral' }
    ],
    narrativeVi: `${prop.npcNameVi} đã chờ sẵn trước khe nứt ${prop.gateTitleVi}. Hai luồng linh lực hợp nhất xé toạc màn sương mở lối tầng 1.`,
    log: [],
    beats: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Hồi 1 · Qua Khe Nứt',
    actorVi: prop.npcNameVi,
    tone: 'info',
    textVi: `"Đạo hữu đúng hẹn lắm! Trận nhãn nằm ở tầng thứ ba, theo sát ta!"`,
    deltaVi: 'Song hành khai chiến'
  });
  refreshCoopChoices(session);
  state.activeSession = session;
  return { message: `Đã cùng ${prop.npcNameVi} tiến vào ${prop.gateTitleVi}!`, daysAdvanced: 0 };
}

export function actCoopSession(state, action) {
  const session = state.activeSession;
  if (!session || session.kind !== 'npc_coop') throw new SimError('npc.no_session', 'Hiện không có chuyến đồng hành phong ấn liệt phùng nào.');
  const sim = ensureWorldSimState(state);
  const npc = findHero(session.npcId);

  if (action === 'retreat') {
    adjustAffinity(state, session.npcId, 4);
    recordNpcMemory(state, session.npcId, 'coop_retreat', `Cùng rút lui bảo toàn trước ${session.gateTitleVi}.`);
    removeProposal(sim, session.proposalId);
    state.activeSession = null;
    return {
      message: `Bạn và ${session.npcNameVi} bình an rút khỏi ${session.gateTitleVi}. (+4 Hảo Cảm)`,
      rewardVi: '+4 Hảo Cảm',
      verdictTone: 'warn',
      daysAdvanced: 1
    };
  }

  let gain = 20;
  let dmg = 10;
  let moveText = '';
  if (action === 'combo') {
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 12);
    gain = 26 + roll(state, 0, 8);
    dmg = 12;
    moveText = `Bạn và ${session.npcNameVi} tung hợp kích song tuyệt, ép lùi đàn yêu thú canh tầng ${session.step}.`;
  } else if (action === 'shield') {
    gain = 19 + roll(state, 0, 6);
    dmg = 5;
    moveText = `Bạn dựng trận hộ thế che chở cho ${session.npcNameVi} rảnh tay kết ấn phản công.`;
  } else {
    gain = 23 + roll(state, 0, 9);
    dmg = 9;
    moveText = `Bạn luồn ra sườn địch chặt đứt yêu mạch, ${session.npcNameVi} cười lớn khen hay rồi thu ấn.`;
  }

  session.score = int(session.score, 0) + gain;
  session.hp = Math.max(0, int(session.hp, 100) - dmg);
  pushSessionBeat(session, {
    step: session.step,
    phaseVi: `Tầng ${session.step}/3`,
    actorVi: 'Ngươi & ' + session.npcNameVi,
    tone: dmg <= 8 ? 'positive' : 'info',
    textVi: moveText,
    deltaVi: `+${gain} Chiến ý · -${dmg}% sinh lực`
  });

  if (session.step >= session.totalSteps || session.hp <= 0) {
    const won = session.hp > 0 && session.score >= 50;
    removeProposal(sim, session.proposalId);
    if (won) {
      sim.gates = (sim.gates || []).filter((g) => g.id !== session.gateId);
      const cityId = state.player?.currentCityId ?? 1;
      payLiquid(state, session.rewardCash, 'NPC.COOP_GATE', `Đồng hành phá ${session.gateTitleVi}`, 'adventure');
      const c = ensureCultivationState(state);
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + session.rewardExp);
      c.experiencePoints = Math.min(100, (c.experiencePoints ?? 100) + 18);
      syncSubStage(state);
      addBagItem(state, cityId, session.coreItemId, 1);
      adjustAffinity(state, session.npcId, 18);
      adjustFavor(state, session.npcId, 15);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 28);
      applyNpcRipple(state, session.npcId, 18, `Cùng phá ${session.gateTitleVi}`);
      pushWorldFeed(state, {
        kind: 'gate_coop',
        cityId: session.anchorCityId,
        npcId: session.npcId,
        titleVi: `Hợp kích phá ${session.gateTitleVi}`,
        bodyVi: `${state.player.name} cùng ${session.npcNameVi} quét sạch Liệt Phùng ${gateGrade(session.gateRank).rankVi}!`,
        tone: 'epic'
      });
      logChronicle(state, `Hợp kích phá ${session.gateTitleVi}`, `Cùng ${session.npcNameVi} phong ấn liệt phùng ${gateGrade(session.gateRank).rankVi}.`, session.anchorCityId);
      state.activeSession = null;
      return {
        message: `Thắng lợi rực rỡ! Cùng ${session.npcNameVi} phá tan ${session.gateTitleVi}, nhận ${session.rewardCash} linh thạch, +${session.rewardExp} Tu Vi, 1 ${findItem(session.coreItemId)?.nameVi ?? 'Yêu Hạch'}, +18 Hảo Cảm & +15 Ân Tình!`,
        rewardVi: `+${session.rewardCash} linh thạch · +${session.rewardExp} TV · +18 Hảo`,
        verdictTone: 'epic',
        daysAdvanced: 1
      };
    }
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 18));
    adjustAffinity(state, session.npcId, 6);
    state.activeSession = null;
    return {
      message: `Trận thế trong ${session.gateTitleVi} quá hiểm ác, ${npc?.nameVi ?? session.npcNameVi} kéo bạn thoát thân trong gang tấc. (+6 Hảo Cảm, +18 mệt)`,
      rewardVi: '+6 Hảo Cảm · Thoát hiểm',
      verdictTone: 'warn',
      daysAdvanced: 1
    };
  }

  session.step += 1;
  session.metrics = [
    { label: 'Tiến độ tầng', value: `${session.step}/3`, tone: 'Neutral' },
    { label: 'Sinh lực', value: `${session.hp}%`, tone: session.hp < 45 ? 'Warning' : 'Positive' },
    { label: 'Chiến ý', value: `${session.score}/60`, tone: session.score >= 50 ? 'Positive' : 'Neutral' }
  ];
  session.narrativeVi = `Tiếng gầm vang dội từ tầng ${session.step}. ${session.npcNameVi} ra hiệu giữ đội hình trước đợt phản công kế tiếp.`;
  refreshCoopChoices(session);
  return { message: `Vượt qua tầng ${session.step - 1}! Chuẩn bị bước vào tầng ${session.step}/3.`, daysAdvanced: 0 };
}

function startRescueSession(state, prop) {
  const session = {
    kind: 'npc_rescue',
    titleVi: `Giải Cứu · ${prop.npcNameVi}`,
    subtitleVi: `Gần ${findCity(prop.cityId)?.nameVi ?? 'biên ải'}`,
    step: 1,
    totalSteps: 3,
    proposalId: prop.id,
    npcId: prop.npcId,
    npcNameVi: prop.npcNameVi,
    cityId: prop.cityId,
    progress: 0,
    hp: 100,
    metrics: [
      { label: 'Giai đoạn', value: '1/3', tone: 'Neutral' },
      { label: 'Sinh lực', value: '100%', tone: 'Positive' },
      { label: 'Độ an toàn', value: '0/60', tone: 'Warning' }
    ],
    narrativeVi: `Ngọc giản phát ánh sáng đỏ rực dẫn đường tới hẻm đá gần ${findCity(prop.cityId)?.nameVi ?? ''}, nơi ${prop.npcNameVi} đang bị vây khốn!`,
    log: [],
    beats: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Hồi 1 · Ứng Cứu',
    actorVi: prop.npcNameVi,
    tone: 'warn',
    textVi: `"Đạo hữu cuối cùng cũng tới! Vòng vây còn 3 lớp, phải phá nhanh trước khi viện binh địch áp sát!"`,
    deltaVi: 'Bắt đầu giải vây'
  });
  refreshRescueChoices(session);
  state.activeSession = session;
  return { message: `Lập tức lên đường cứu viện ${prop.npcNameVi}!`, daysAdvanced: 0 };
}

export function actRescueSession(state, action) {
  const session = state.activeSession;
  if (!session || session.kind !== 'npc_rescue') throw new SimError('npc.no_session', 'Hiện không có nhiệm vụ cứu viện.');
  const sim = ensureWorldSimState(state);
  let gain = 20;
  let dmg = 10;
  let textVi = '';
  if (action === 'charge') {
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 14);
    gain = 27 + roll(state, 0, 8);
    dmg = 12;
    textVi = 'Bạn phóng thẳng qua vòng vây, chém tan lá cờ chỉ huy khiến đối phương rối loạn.';
  } else if (action === 'array') {
    const c = ensureCultivationState(state);
    if ((c.spiritQi || 0) >= 10) {
      c.spiritQi -= 10;
      gain = 24 + roll(state, 0, 6);
      dmg = 4;
      textVi = 'Bạn rải trận kỳ dựng màn sương dày, cắt đứt tầm nhìn của truy binh.';
    } else {
      gain = 16;
      dmg = 10;
      textVi = 'Linh khí cạn nên trận màn mỏng manh, vẫn kịp đẩy lùi một toán địch.';
    }
  } else {
    gain = 22 + roll(state, 0, 8);
    dmg = 8;
    textVi = 'Bạn ném phù hỏa dương đông kích tây, kéo chủ lực địch lệch khỏi lối thoát.';
  }

  session.progress = int(session.progress, 0) + gain;
  session.hp = Math.max(0, int(session.hp, 100) - dmg);
  pushSessionBeat(session, {
    step: session.step,
    phaseVi: `Lớp vây ${session.step}/3`,
    actorVi: 'Ngươi',
    tone: dmg <= 8 ? 'positive' : 'info',
    textVi,
    deltaVi: `+${gain} Độ an toàn · -${dmg}% sinh lực`
  });

  if (session.step >= session.totalSteps || session.hp <= 0) {
    removeProposal(sim, session.proposalId);
    const cityId = state.player?.currentCityId ?? 1;
    const saved = session.hp > 0 && session.progress >= 45;
    if (saved) {
      adjustFavor(state, session.npcId, 40);
      adjustAffinity(state, session.npcId, 22);
      const cRescue = ensureCultivationState(state);
      cRescue.experiencePoints = Math.min(100, (cRescue.experiencePoints ?? 100) + 18);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 35);
      addBagItem(state, cityId, 34, 1);
      applyNpcRipple(state, session.npcId, 22, 'Cứu mạng khỏi vòng vây hiểm nghèo');
      pushWorldFeed(state, {
        kind: 'rescue',
        cityId: session.cityId,
        npcId: session.npcId,
        titleVi: `Ân cứu mạng: ${session.npcNameVi}`,
        bodyVi: `${state.player.name} phá vây cứu sống ${session.npcNameVi} tại ${findCity(session.cityId)?.nameVi ?? ''}!`,
        tone: 'epic'
      });
      logChronicle(state, `Giải cứu ${session.npcNameVi}`, `Liều mình phá 3 lớp vây, kết sâu đại ân tình.`, session.cityId);
      state.activeSession = null;
      return {
        message: `Cứu viện thành công! ${session.npcNameVi} khắc cốt ghi tâm. Nhận +40 Ân Tình, +22 Hảo Cảm, +35 Danh & 1 Yêu Hạch Hạ Phẩm!`,
        rewardVi: '+40 Ân Tình · +22 Hảo · +35 Danh',
        verdictTone: 'epic',
        daysAdvanced: 1
      };
    }
    adjustAffinity(state, session.npcId, 8);
    adjustFavor(state, session.npcId, 12);
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 15));
    state.activeSession = null;
    return {
      message: `${session.npcNameVi} nhờ bạn cầm chân mà tự thoát thân được, dù cả hai đều bị thương nhẹ. (+12 Ân Tình, +8 Hảo Cảm)`,
      rewardVi: '+12 Ân Tình · +8 Hảo Cảm',
      verdictTone: 'warn',
      daysAdvanced: 1
    };
  }

  session.step += 1;
  session.metrics = [
    { label: 'Giai đoạn', value: `${session.step}/3`, tone: 'Neutral' },
    { label: 'Sinh lực', value: `${session.hp}%`, tone: session.hp < 45 ? 'Warning' : 'Positive' },
    { label: 'Độ an toàn', value: `${session.progress}/60`, tone: session.progress >= 45 ? 'Positive' : 'Warning' }
  ];
  session.narrativeVi = `${session.npcNameVi} dựa sát lưng bạn chuẩn bị phá lớp vây thứ ${session.step}.`;
  refreshRescueChoices(session);
  return { message: `Phá xong lớp vây ${session.step - 1}! Còn ${3 - session.step + 1} lớp nữa.`, daysAdvanced: 0 };
}

/** `prop` is a written challenge, or a bout the player asked for (then it carries `challenge`). */
export function startSparSession(state, prop) {
  const rankVi = prop.rankVi ?? getNpcDynamicState(state, prop.npcId)?.realmNameVi ?? '';
  const combat = computeCombatBreakdown(state);
  const session = {
    kind: 'npc_spar',
    titleVi: `Luận Đạo Tỷ Thí · ${prop.npcNameVi}`,
    subtitleVi: `${rankVi} · Ba chiêu định cao thấp`,
    step: 1,
    totalSteps: 3,
    proposalId: prop.id,
    npcId: prop.npcId,
    npcNameVi: prop.npcNameVi,
    cityId: prop.cityId,
    playerScore: 0,
    npcScore: 0,
    // A bout the player asked for weighs both sides through npcEdge instead.
    playerEdge: !prop.challenge && combat.total >= 85 ? 4 : 0,
    ...(prop.challenge ? { challenge: prop.challenge } : {}),
    metrics: [
      { label: 'Hiệp', value: '1/3', tone: 'Neutral' },
      { label: 'Điểm ngươi', value: '0', tone: 'Positive' },
      { label: 'Đối thủ', value: '0', tone: 'Warning' }
    ],
    narrativeVi: `${prop.npcNameVi} chắp tay trước võ đài đá xanh: "Mời đạo hữu ra chiêu, thắng bại chỉ tính đạo tâm!"`,
    log: [],
    beats: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Khai Đài',
    actorVi: prop.npcNameVi,
    tone: 'info',
    textVi: `Khí cơ ${rankVi} trải rộng khắp đài, gió cuốn lá khô xoáy tròn.`,
    deltaVi: 'Luận đạo 3 hiệp'
  });
  refreshSparChoices(session);
  state.activeSession = session;
  return { message: `Nhận lời luận đạo cùng ${prop.npcNameVi}!`, daysAdvanced: 0 };
}

export function actSparSession(state, action) {
  const session = state.activeSession;
  if (!session || session.kind !== 'npc_spar') throw new SimError('npc.no_session', 'Hiện không có trận luận đạo.');
  const sim = ensureWorldSimState(state);
  let pRoll = roll(state, ...SPAR_ROLLS.player) + int(session.playerEdge, 0);
  const nRoll = Math.max(0, roll(state, ...SPAR_ROLLS.npc) + int(session.challenge?.edge, 0));
  let moveText = '';
  let bonusInsight = 0;

  if (action === 'fierce') {
    pRoll += SPAR_ROLLS.fierce;
    moveText = 'Bạn xuất chiêu cương mãnh dứt khoát, bức đối phương lùi nửa bước.';
  } else if (action === 'fluid') {
    pRoll += 2;
    moveText = 'Bạn dẫn kình lực xoay vòng hóa giải mũi nhọn rồi trả đòn tinh xảo.';
  } else {
    bonusInsight = 1;
    moveText = 'Bạn nhắm thẳng chỗ giao chuyển trong đạo ý đối thủ, tia ngộ đạo chợt lóe!';
  }

  session.playerScore = int(session.playerScore, 0) + pRoll;
  session.npcScore = int(session.npcScore, 0) + nRoll;
  const roundWin = pRoll >= nRoll;
  pushSessionBeat(session, {
    step: session.step,
    phaseVi: `Hiệp ${session.step}/3`,
    actorVi: roundWin ? 'Chiếm ưu thế' : session.npcNameVi,
    tone: roundWin ? 'positive' : 'warn',
    textVi: `${moveText} (${session.npcNameVi} đáp trả đạt ${nRoll} thế lực).`,
    deltaVi: `Ngươi ${pRoll} vs ${nRoll}`
  });

  if (session.step >= session.totalSteps && session.challenge) {
    state.activeSession = null;
    const result = settleSpar(state, session, bonusInsight);
    if (!result?.clash) {
      let npcDaoPath = '';
      try { npcDaoPath = String(findHero(session.npcId)?.daoPath ?? ''); } catch { npcDaoPath = ''; }
      result.clash = buildCombatClash(state, { kind: 'spar', titleVi: session.titleVi || 'Luận Đạo', enemyName: session.npcNameVi, playerPower: session.playerScore, enemyPower: session.npcScore, win: session.playerScore >= session.npcScore, enemies: [{ id: String(session.npcId), nameVi: session.npcNameVi, power: session.npcScore, isNpc: true, daoPath: npcDaoPath }] });
    }
    return result;
  }
  if (session.step >= session.totalSteps) {
    removeProposal(sim, session.proposalId);
    const won = session.playerScore >= session.npcScore;
    const c = ensureCultivationState(state);
    if (won) {
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 25);
      c.daoInsights = Math.min(99, (c.daoInsights || 0) + 1 + bonusInsight);
      c.experiencePoints = Math.min(100, (c.experiencePoints ?? 100) + 18);
      syncSubStage(state);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 25);
      adjustAffinity(state, session.npcId, 15);
      applyNpcRipple(state, session.npcId, 15, 'Thắng thuyết phục trong trận luận đạo');
      pushWorldFeed(state, {
        kind: 'spar',
        cityId: session.cityId,
        npcId: session.npcId,
        titleVi: `Luận đạo thắng ${session.npcNameVi}`,
        bodyVi: `${state.player.name} vượt qua ${session.npcNameVi} (${session.playerScore}-${session.npcScore}), được giới tu sĩ tán thưởng.`,
        tone: 'positive'
      });
      state.activeSession = null;
      return {
        message: `Thắng trận luận đạo (${session.playerScore} - ${session.npcScore})! Nhận +25 Tu Vi, +${1 + bonusInsight} Ngộ Đạo, +25 Danh & +15 Hảo Cảm!`,
        rewardVi: `+25 TV · +${1 + bonusInsight} Ngộ Đạo · +15 Hảo`,
        verdictTone: 'positive',
        daysAdvanced: 1
      };
    }
    c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 10);
    if (bonusInsight > 0) c.daoInsights = Math.min(99, (c.daoInsights || 0) + bonusInsight);
    syncSubStage(state);
    adjustAffinity(state, session.npcId, 6);
    recordNpcMemory(state, session.npcId, 'spar_win', 'Từng giao đấu luận đạo bất phân thắng bại.');
    state.activeSession = null;
    return {
      message: `Kém đôi chút (${session.playerScore} - ${session.npcScore}) nhưng lĩnh ngộ sâu sắc. Nhận +10 Tu Vi & +6 Hảo Cảm.`,
      rewardVi: '+10 Tu Vi · +6 Hảo Cảm',
      verdictTone: 'info',
      daysAdvanced: 1
    };
  }

  session.step += 1;
  session.metrics = [
    { label: 'Hiệp', value: `${session.step}/3`, tone: 'Neutral' },
    { label: 'Điểm ngươi', value: String(session.playerScore), tone: session.playerScore >= session.npcScore ? 'Positive' : 'Warning' },
    { label: 'Đối thủ', value: String(session.npcScore), tone: 'Neutral' }
  ];
  session.narrativeVi = `${propNameFallback(session)} thu thế chuẩn bị xuất tuyệt chiêu ở hiệp ${session.step}.`;
  refreshSparChoices(session);
  return { message: `Hết hiệp ${session.step - 1}: tỷ số ${session.playerScore} - ${session.npcScore}.`, daysAdvanced: 0 };
}

function propNameFallback(session) {
  return session.npcNameVi || 'Danh sĩ';
}

export function executeProposalAction(state, propId, action) {
  const sim = ensureWorldSimState(state);
  const prop = findProposal(sim, propId);
  if (!prop) throw new SimError('npc.proposal_missing', 'Lời mời này đã hết hạn hoặc đã xử lý.');
  const persona = getNpcPersona(prop.npcId);
  const cityId = state.player?.currentCityId ?? 1;

  if (prop.kind === 'courtship_gift' || prop.kind === 'courtship_propose') {
    return settleCourtshipAction(state, prop, action);
  }

  if (action === 'decline') {
    removeProposal(sim, prop.id);
    recordNpcMemory(state, prop.npcId, 'decline', `Từng từ chối lời mời "${prop.titleVi}".`);
    if (persona.code === 'proud' || persona.code === 'scheming') {
      adjustNpcGrudge(state, prop.npcId, 4, `Bị khước từ lời mời ${prop.titleVi}`);
    }
    return { message: `Đã uyển chuyển từ chối lời mời từ ${prop.npcNameVi}.`, daysAdvanced: 0 };
  }

  if (prop.kind === 'trade_offer') {
    if (action === 'haggle') {
      if (prop.haggled) throw new SimError('npc.already_haggled', 'Đã mặc cả một lần rồi.');
      prop.haggled = true;
      const cha = int(state.player?.attributes?.com, 50);
      const score = cha + persona.haggleBias + roll(state, 0, 30);
      if (score >= 70) {
        prop.offerPrice = prop.tradeMode === 'buy'
          ? Math.round(prop.offerPrice * 1.15)
          : Math.max(10, Math.round(prop.offerPrice * 0.85));
        return {
          message: `Mặc cả thành công! ${prop.npcNameVi} (${persona.labelVi}) gật đầu đổi giá thành ${prop.offerPrice} linh thạch.`,
          daysAdvanced: 0
        };
      }
      if (persona.code === 'proud' || persona.code === 'scheming') {
        adjustNpcGrudge(state, prop.npcId, 5, 'Mặc cả quá đà');
      }
      return {
        message: `${prop.npcNameVi} lắc đầu giữ nguyên giá ${prop.offerPrice} linh thạch.`,
        daysAdvanced: 0
      };
    }

    // accept trade_offer
    if (prop.tradeMode === 'buy') {
      if (qtyAt(state, cityId, prop.itemId) < prop.qty) {
        throw new SimError('bag.insufficient', `Cần có ${prop.qty} ${prop.itemNameVi} tại thành hiện tại để giao dịch.`);
      }
      addBagItem(state, cityId, prop.itemId, -prop.qty);
      payLiquid(state, prop.offerPrice, 'NPC.TRADE_OFFER', `Bán ${prop.itemNameVi} cho ${prop.npcNameVi}`, 'trade');
      adjustAffinity(state, prop.npcId, 6);
      recordNpcMemory(state, prop.npcId, 'trade', `Mua được ${prop.itemNameVi} với giá ${prop.offerPrice} linh thạch.`);
      removeProposal(sim, prop.id);
      return { message: `Giao dịch xong! Bán ${prop.itemNameVi} cho ${prop.npcNameVi} thu ${prop.offerPrice} linh thạch (+6 Hảo Cảm).`, daysAdvanced: 0 };
    }

    chargeLiquid(state, prop.offerPrice, 'NPC.TRADE_OFFER', `Mua ${prop.itemNameVi} từ ${prop.npcNameVi}`, 'trade');
    addBagItem(state, cityId, prop.itemId, prop.qty);
    adjustAffinity(state, prop.npcId, 6);
    recordNpcMemory(state, prop.npcId, 'trade', `Nhượng lại ${prop.itemNameVi} hữu nghị giá ${prop.offerPrice} linh thạch.`);
    removeProposal(sim, prop.id);
    return { message: `Mua hữu nghị thành công! Nhận ${prop.qty} ${prop.itemNameVi} với giá ${prop.offerPrice} linh thạch (+6 Hảo Cảm).`, daysAdvanced: 0 };
  }

  if (action !== 'accept') {
    throw new SimError('npc.invalid_action', 'Hành động không hợp lệ cho lời mời này.');
  }

  if (['gate_coop', 'rescue_sos', 'spar_challenge'].includes(prop.kind)) {
    assertCanActAtCity(state, prop.cityId || npcCityIdOf(state, prop.npcId), prop.npcNameVi, 'Nhận lời');
  }
  if (prop.kind === 'gate_coop') return startCoopSession(state, prop);
  if (prop.kind === 'rescue_sos') return startRescueSession(state, prop);
  if (prop.kind === 'spar_challenge') return startSparSession(state, prop);
  throw new SimError('npc.invalid_kind', 'Loại lời mời không hợp lệ.');
}
