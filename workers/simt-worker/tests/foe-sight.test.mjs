import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { buildEnemyDefenseProfile, buildFoeSight, tidyCombatBeat } from '../src/modules/combat-skills.js';
import { refreshWildView } from '../src/modules/wilderness.js';

function fresh(name) {
  return SimEngine.createNew({ campaignId: name, name: 'Lữ Khách', scenarioCode: 'yellow_turban', seed: 17 });
}

test('foe sight shows native resistance at level 0 and opens deeper lines by appraisal rank', () => {
  const defense = buildEnemyDefenseProfile({ danger: 2, element: 'hỏa', isBoss: false });
  const enemies = [
    { nameVi: 'Tinh Anh Yêu', role: 'elite' },
    { nameVi: 'Ám Khôi', role: 'minion' },
  ];
  const bare = buildFoeSight({ enemies, defense, threat: 62, appraisalLevel: 0 });
  assert.ok(bare.lines.includes('2 yêu · có Tinh Anh Yêu'));
  assert.ok(bare.lines.includes('Hệ Hỏa'));
  assert.ok(bare.lines.includes('Uy áp 62'));
  assert.ok(bare.lines.some((line) => line.startsWith('Kháng Hỏa ')));
  assert.equal(bare.lines.some((line) => line.startsWith('Giáp ')), false);
  assert.equal(bare.lines.some((line) => line.startsWith('Yếu ')), false);

  const ranked = buildFoeSight({ enemies, defense, threat: 62, appraisalLevel: 5, estimatePower: 77, eyeOpened: true });
  assert.ok(ranked.lines.some((line) => line.startsWith('Giáp ')));
  assert.ok(ranked.lines.some((line) => line.startsWith('Yếu ') || line === 'Không lộ điểm yếu'));
  assert.ok(ranked.lines.some((line) => line.includes('Kim ') && line.includes('Hỏa ')));
  assert.ok(ranked.lines.includes('Tinh anh: Tinh Anh Yêu'));
  assert.ok(ranked.lines.includes('Huyết mạch hệ Hỏa'));
  assert.ok(ranked.lines.includes('Ước lượng giao chiến: 77 đối 62'));
  assert.ok(ranked.lines.includes('Thiên Nhãn đã nhìn ra nhược điểm'));
});

test('an old combat beat drops the armor formula and keeps the bottleneck note', () => {
  const beat = tidyCombatBeat({
    phaseVi: 'Tầng 1 · Phá Trận',
    textVi: 'Quét sạch yêu vật tầng 1.',
    deltaVi: '88 vs 52 · Tự tung Xích Diễm Phần Chưởng (+5 lực) · [Giáp địch -26% · Kháng địch (Hỏa +28%) -> ST 64] · Xích Diễm Phần Chưởng chạm bình cảnh',
  });
  assert.equal(beat.deltaVi, 'Thắng · Xích Diễm Phần Chưởng chạm bình cảnh');
});

test('a wild pack modal keeps one situation line and does not repeat threat or element', () => {
  const engine = fresh('foe_sight_wild');
  engine.state.player.stamina = 40;
  engine.state.player.maxStamina = 120;
  const entered = engine.executeCommand('world.map', `wild:enter:city:${engine.state.player.currentCityId}`);
  assert.equal(entered.ok, true, entered.message);
  const session = engine.state.activeSession;
  assert.equal(session.kind, 'wild');
  if (session.encounter?.kind !== 'pack') {
    session.encounter = { kind: 'pack', resolved: false, guardianPending: false };
    refreshWildView(engine.state, session);
  }
  assert.match(session.subtitleVi, /Nguy cơ \d\/5/);
  assert.deepEqual(session.metrics.map((metric) => metric.label), ['Khí huyết', 'Thế trận']);
  assert.match(session.metrics[1].value, /^\d+ đối \d+$/);
  assert.ok(session.foeSight?.lines?.some((line) => line.startsWith('Kháng ')));
  assert.equal(session.foeSight.lines.some((line) => line.startsWith('Uy áp ') || line.startsWith('Hệ ')), false);
  assert.equal(session.beats[0]?.textVi, session.narrativeVi);
  const fight = session.choices.find((choice) => choice.commandId === 'wild:act:fight');
  assert.equal(fight?.desc, 'Đánh trực diện.');
});

test('resuming a gate shows foe sight and a floor win writes a short result chip', () => {
  const engine = fresh('foe_sight_gate');
  const gate = engine.state.worldSim.gates.find((item) => item.rank === 'E') || engine.state.worldSim.gates[0];
  engine.state.player.currentCityId = gate.anchorCityId;
  assert.equal(engine.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  const session = engine.state.activeSession;
  assert.ok(session.foeSight?.lines?.some((line) => line.startsWith('Kháng ')));
  assert.equal(session.foeSight.lines.some((line) => line.startsWith('Giáp ')), false);

  const hit = engine.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(hit.ok, true, hit.message);
  assert.doesNotMatch(hit.message, /Giáp địch| vs /);
  const fightBeat = engine.state.activeSession?.beats?.find((beat) => /Phá Trận|Phản Kích/.test(beat.phaseVi));
  if (fightBeat) {
    assert.doesNotMatch(fightBeat.deltaVi, /Giáp địch| vs /);
    assert.match(fightBeat.deltaVi, /Thắng|Bị đẩy lui|Phù ấn/);
  }
});
