import { LEY_LINES, CULTIVATION_TIERS } from '../core/world-data.js';
import { SimError } from '../core/state.js';
import { payLiquid } from '../core/ledger.js';
import { hash32 } from './skills/catalog.js';
import { simulateTurnBattle } from './skills/battle-sim.js';
import { computeCombatBreakdown } from './character/combat.js';
import { deriveBattleAllies } from './skills/combat.js';

const GRADE_LABELS = Object.freeze(['Thiên phẩm', 'Địa phẩm', 'Huyền phẩm', 'Hoàng phẩm']);
const VEINS = Object.freeze(LEY_LINES.slice(0, 13).map((line, index) => {
  const threat = 38 + ((index * 17 + 9) % 57);
  const gradeIndex = index < 3 ? 0 : index < 7 ? 1 : index < 10 ? 2 : 3;
  return Object.freeze({
    id: String(line.code),
    nameVi: String(line.nameVi),
    gradeVi: GRADE_LABELS[gradeIndex],
    threat,
    dailyCash: 18 + (3 - gradeIndex) * 8 + Math.floor(threat / 12),
    dailyQi: 2 + (3 - gradeIndex) + Math.floor(threat / 35),
    element: line.element,
  });
}));
const VEIN_BY_ID = new Map(VEINS.map((vein) => [vein.id, vein]));

function warState(state) {
  return state?.sectVeinWar ?? { controlled: {}, lastCollectDay: -1, totalCollected: 0 };
}

export function getSectVeinWarView(state) {
  const war = warState(state);
  const controlled = war.controlled && typeof war.controlled === 'object' ? war.controlled : {};
  const veins = VEINS.map((vein) => {
    const garrison = controlled[vein.id];
    return {
      id: vein.id,
      nameVi: vein.nameVi,
      gradeVi: vein.gradeVi,
      threat: vein.threat,
      dailyCash: vein.dailyCash,
      dailyQi: vein.dailyQi,
      controlled: Boolean(garrison),
      garrisonPower: Math.max(0, Number(garrison?.garrisonPower) || 0),
    };
  });
  const held = veins.filter((vein) => vein.controlled);
  const dayIndex = Math.trunc(Number(state?.clock?.dayIndex) || 0);
  const lastCollectDay = war.lastCollectDay == null || !Number.isFinite(Number(war.lastCollectDay)) ? -1 : Math.trunc(Number(war.lastCollectDay));
  return {
    controlledCount: held.length,
    totalVeins: 13,
    dailyCashYield: held.reduce((sum, vein) => sum + vein.dailyCash, 0),
    dailyQiYield: held.reduce((sum, vein) => sum + vein.dailyQi, 0),
    canCollect: held.length > 0 && dayIndex > lastCollectDay,
    veins,
  };
}

function parse(commandId) {
  const text = String(commandId ?? '');
  if (text === 'vein_war:collect') return { action: 'collect' };
  const match = /^vein_war:deploy:([a-z0-9_]+)$/.exec(text);
  if (!match || !VEIN_BY_ID.has(match[1])) throw new SimError('vein_war.command', 'Lệnh tranh đoạt linh mạch không hợp lệ.');
  return { action: 'deploy', vein: VEIN_BY_ID.get(match[1]) };
}

export function previewVeinWarCommand(state, commandId) {
  const command = parse(commandId);
  if (command.action === 'collect') {
    const view = getSectVeinWarView(state);
    if (!view.controlledCount) throw new SimError('vein_war.empty', 'Chưa kiểm soát linh mạch nào.');
    if (!view.canCollect) throw new SimError('vein_war.cooldown', 'Linh mạch hôm nay đã được thu lợi.');
    return `Thu ${view.dailyCashYield} linh thạch và ${view.dailyQiYield} linh khí từ linh mạch.`;
  }
  return `Điều quân tranh đoạt ${command.vein.nameVi} · uy hiếp ${command.vein.threat}.`;
}

export function executeVeinWarCommand(state, commandId) {
  const command = parse(commandId);
  if (command.action === 'collect') {
    const view = getSectVeinWarView(state);
    if (!view.controlledCount) throw new SimError('vein_war.empty', 'Chưa kiểm soát linh mạch nào.');
    if (!view.canCollect) throw new SimError('vein_war.cooldown', 'Linh mạch hôm nay đã được thu lợi.');
    const war = state.sectVeinWar;
    payLiquid(state, view.dailyCashYield, 'VEIN_WAR.COLLECT', 'Thu hoạch linh mạch', 'sect_vein_war');
    const cultivation = state.cultivation ?? (state.cultivation = {});
    const maxQi = Number(cultivation.maxQi) || CULTIVATION_TIERS[Math.max(0, Math.min(CULTIVATION_TIERS.length - 1, Math.trunc(Number(cultivation.realmTier) || 0)))]?.maxQi || 300;
    cultivation.spiritQi = Math.max(0, Math.min(maxQi, (Number(cultivation.spiritQi) || 0) + view.dailyQiYield));
    war.lastCollectDay = Math.trunc(Number(state?.clock?.dayIndex) || 0);
    war.totalCollected = (Number(war.totalCollected) || 0) + view.dailyCashYield;
    return { message: `Đã thu ${view.dailyCashYield} linh thạch và ${view.dailyQiYield} linh khí.`, daysAdvanced: 0 };
  }

  const vein = command.vein;
  const battleAllies = deriveBattleAllies(state);
  const breakdown = computeCombatBreakdown(state);
  const basePower = Math.max(1, Number(breakdown.total) || 1);
  const disciplePower = battleAllies.reduce((sum, ally) => sum + Math.max(0, Number(ally.power) || 0), 0);
  const playerPower = basePower + disciplePower;
  const seed = `${state?.meta?.seed ?? 1}:vein_war:${vein.id}:${state?.clock?.dayIndex ?? 0}:${hash32(`${vein.id}:${playerPower}`)}`;
  const enemy = {
    id: `ley_guardian_${vein.id}`,
    nameVi: `Trấn Mạch Linh Thú · ${vein.nameVi}`,
    power: Math.max(12, Math.round(vein.threat * 0.42)),
    hp: Math.max(40, Math.round(vein.threat * 1.65)),
    element: vein.element,
    isBoss: vein.threat >= 80,
  };
  const enemies = [enemy];
  const battleSim = simulateTurnBattle({
    seed,
    playerName: state?.player?.name || 'Tu sĩ',
    playerPower,
    playerMaxHp: state?.player?.maxStamina || 120,
    playerStartHp: state?.player?.stamina ?? state?.player?.maxStamina ?? 120,
    equippedSkills: state?.social?.equippedSkills || state?.player?.equippedSkills || [],
    skillSeals: state?.player?.skillSeals || {},
    sealProgress: state?.player?.sealProgress || {},
    daoPath: state?.cultivation?.daoPath || '',
    allies: battleAllies,
    enemies,
    monsterMods: null,
    isBoss: vein.threat >= 80,
    realmTier: state?.cultivation?.realmTier || 0,
    legacyWin: null,
  });
  const clash = { kind: 'sect_vein_war', veinId: vein.id, titleVi: vein.nameVi, enemyName: enemy.nameVi, playerPower, enemyPower: enemy.power, win: Boolean(battleSim.win), enemies, battleSim };
  if (battleSim.win) {
    const war = state.sectVeinWar ?? (state.sectVeinWar = { controlled: {}, lastCollectDay: -1, totalCollected: 0 });
    war.controlled ??= {};
    war.controlled[vein.id] = { capturedDay: Math.trunc(Number(state?.clock?.dayIndex) || 0), garrisonPower: playerPower };
    if (!Number.isFinite(Number(war.lastCollectDay))) war.lastCollectDay = -1;
    if (!Number.isFinite(Number(war.totalCollected))) war.totalCollected = 0;
    return { message: `Đã chiếm giữ ${vein.nameVi}.`, daysAdvanced: 1, clash };
  }
  return { message: `Tranh đoạt ${vein.nameVi} thất bại; cần củng cố lực lượng.`, daysAdvanced: 1, clash };
}
