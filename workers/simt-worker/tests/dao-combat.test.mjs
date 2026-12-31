import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';

function fighter({ seed, path = null, war = null, pillId = null } = {}) {
  const engine = SimEngine.createNew({ campaignId: `dao_${path ?? 'none'}_${seed}`, scenarioCode: '184', seed, startCityId: 5 });
  engine.state.cultivation.realmTier = 1;
  engine.state.cultivation.daoPath = path;
  engine.state.player.stamina = 80;
  engine.state.player.fatigue = 0;
  if (war != null) engine.state.player.attributes.war = war;
  if (pillId) {
    const cityId = engine.state.player.currentCityId;
    engine.state.bag[cityId] ??= {};
    engine.state.bag[cityId][pillId] = (engine.state.bag[cityId][pillId] ?? 0) + 1;
  }
  return engine;
}

function combatPower(message) {
  const win = String(message ?? '').match(/Chiến lực (\d+)\//);
  if (win) return Number(win[1]);
  const loss = String(message ?? '').match(/Chiến lực (\d+) không qua/);
  return loss ? Number(loss[1]) : NaN;
}

test('old arena stances still accept fight:<id>:steady|fierce|qi', () => {
  for (const stance of ['steady', 'fierce', 'qi']) {
    const engine = fighter({ seed: 11 });
    engine.state.cultivation.spiritQi = 30;
    const result = engine.executeCommand('military.arena', `fight:1:${stance}`);
    assert.equal(result.ok, true, `${stance}: ${result.message}`);
  }
  const bare = fighter({ seed: 11 }).executeCommand('military.arena', 'fight:1');
  assert.equal(bare.ok, true, bare.message);
});

test('arena screen lists the path technique command after a Dao path is chosen', () => {
  const engine = fighter({ seed: 21, path: 'sword' });
  const arena = engine.getScreen('military.arena');
  const [king] = arena.sections.find((s) => s.heading === 'Yêu Vương các phương').rows;
  const ids = king.commands.map((cmd) => cmd.id);
  assert.deepEqual(ids, ['fight:1:steady', 'fight:1:fierce', 'fight:1:qi', 'fight:1:path']);
  assert.equal(king.commands[3].label, 'Nhất Kiếm Phá Yêu');
});

test('sword path technique raises power and names the cost in the result', () => {
  const steady = fighter({ seed: 42, path: 'sword' });
  const pathFight = fighter({ seed: 42, path: 'sword' });
  const steadyRes = steady.executeCommand('military.arena', 'fight:1:steady');
  const pathRes = pathFight.executeCommand('military.arena', 'fight:1:path');
  assert.equal(steadyRes.ok, true, steadyRes.message);
  assert.equal(pathRes.ok, true, pathRes.message);
  assert.ok(pathRes.message.includes('Nhất Kiếm Phá Yêu'), pathRes.message);
  assert.ok(pathRes.message.includes('+14 lực'), pathRes.message);
  assert.equal(combatPower(pathRes.message), combatPower(steadyRes.message) + 14);
});

test('sword path technique costs extra fatigue when the strike fails', () => {
  const steady = fighter({ seed: 7, path: 'sword', war: 8 });
  const pathFight = fighter({ seed: 7, path: 'sword', war: 8 });
  steady.state.player.currentCityId = 42;
  pathFight.state.player.currentCityId = 42;
  const steadyRes = steady.executeCommand('military.arena', 'fight:6:steady');
  const pathRes = pathFight.executeCommand('military.arena', 'fight:6:path');
  assert.equal(steadyRes.ok, true, steadyRes.message);
  assert.equal(pathRes.ok, true, pathRes.message);
  assert.match(pathRes.message, /không qua ngưỡng/);
  assert.ok(pathRes.message.includes('nếu thua mệt thêm 8'), pathRes.message);
  assert.ok(pathFight.state.player.fatigue > steady.state.player.fatigue, `${pathFight.state.player.fatigue} vs ${steady.state.player.fatigue}`);
});

test('alchemy path technique spends a healing pill, recovers a little, and fights safer', () => {
  // A strong fighter so the strike wins under the gradual roll; the stamina check below assumes a win.
  const engine = fighter({ seed: 33, path: 'alchemy', pillId: 11, war: 200 });
  const cityId = engine.state.player.currentCityId;
  const beforePills = engine.state.bag[cityId][11] ?? engine.state.bag[cityId]['11'] ?? 0;
  const beforeStamina = engine.state.player.stamina;
  const result = engine.executeCommand('military.arena', 'fight:1:path');
  assert.equal(result.ok, true, result.message);
  assert.ok(result.message.includes('Đan Hộ Mạch'), result.message);
  assert.ok(result.message.includes('Hồi Nguyên Đan'), result.message);
  const afterPills = engine.state.bag[cityId][11] ?? engine.state.bag[cityId]['11'] ?? 0;
  assert.equal(afterPills, beforePills - 1);
  // Win spends 6 stamina after the pill restores 8, so net stamina stays above an unpilled fight of 80-6.
  assert.ok(engine.state.player.stamina >= beforeStamina - 6 + 8 - 1, `stamina ${engine.state.player.stamina}`);
});

test('alchemy path technique without a pill prints a small penalty line', () => {
  const engine = fighter({ seed: 33, path: 'alchemy' });
  const result = engine.executeCommand('military.arena', 'fight:1:path');
  assert.equal(result.ok, true, result.message);
  assert.ok(result.message.includes('Đan Hộ Mạch'), result.message);
  assert.ok(result.message.includes('không có Hồi Nguyên Đan hay Trúc Cơ Đan'), result.message);
  assert.ok(result.message.includes('-4 lực'), result.message);
});

test('body path technique reduces fatigue on both a win and a loss', () => {
  const winSteady = fighter({ seed: 19, path: 'body', war: 200 });
  const winPath = fighter({ seed: 19, path: 'body', war: 200 });
  const winSteadyRes = winSteady.executeCommand('military.arena', 'fight:1:steady');
  const winPathRes = winPath.executeCommand('military.arena', 'fight:1:path');
  assert.equal(winSteadyRes.ok, true, winSteadyRes.message);
  assert.equal(winPathRes.ok, true, winPathRes.message);
  assert.match(winSteadyRes.message, /Hạ /);
  assert.match(winPathRes.message, /Hạ /);
  assert.ok(winPathRes.message.includes('Kim Cang Hộ Thể'), winPathRes.message);
  assert.ok(winPath.state.player.fatigue < winSteady.state.player.fatigue, `win fatigue ${winPath.state.player.fatigue} vs ${winSteady.state.player.fatigue}`);

  const lossSteady = fighter({ seed: 19, path: 'body', war: 8 });
  const lossPath = fighter({ seed: 19, path: 'body', war: 8 });
  lossSteady.state.player.currentCityId = 42;
  lossPath.state.player.currentCityId = 42;
  const lossSteadyRes = lossSteady.executeCommand('military.arena', 'fight:6:steady');
  const lossPathRes = lossPath.executeCommand('military.arena', 'fight:6:path');
  assert.equal(lossSteadyRes.ok, true, lossSteadyRes.message);
  assert.equal(lossPathRes.ok, true, lossPathRes.message);
  assert.match(lossPathRes.message, /không qua ngưỡng/);
  assert.ok(lossPath.state.player.fatigue < lossSteady.state.player.fatigue, `loss fatigue ${lossPath.state.player.fatigue} vs ${lossSteady.state.player.fatigue}`);
});

test('same seed keeps the path fight deterministic', () => {
  const a = fighter({ seed: 99, path: 'formation' });
  const b = fighter({ seed: 99, path: 'formation' });
  const left = a.executeCommand('military.arena', 'fight:1:path');
  const right = b.executeCommand('military.arena', 'fight:1:path');
  assert.equal(left.ok, true, left.message);
  assert.equal(left.message, right.message);
  assert.equal(a.state.rngState, b.state.rngState);
  assert.ok(left.message.includes('Kỳ Môn Trấn Yêu'), left.message);
  assert.ok(left.message.includes('hạ ngưỡng yêu 10'), left.message);
});
