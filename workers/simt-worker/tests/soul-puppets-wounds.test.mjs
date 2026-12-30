import test from 'node:test';
import assert from 'node:assert/strict';
import * as feature from '../src/modules/soul-puppets-wounds.js';

function makeState() {
  return {
    player: { currentCityId: 1 },
    cultivation: { daoPath: null, realmTier: 0, spiritQi: 80, foundation: 20 },
    clock: { dayIndex: 10 },
    rngState: 9,
    bag: { 1: {} },
    social: { favors: {}, affinity: {} },
    chronicle: []
  };
}

test('wound definitions and state initialization', () => {
  const s = makeState();
  assert.deepEqual(feature.WOUND_DEFS.minor, { severity: 'minor', titleVi: 'Khí Huyết Tổn Thương', combatPenaltyPct: 10, expPenaltyPct: 10, durationDays: 7 });
  assert.equal(feature.maxPuppetCapacity(s), 2);
  assert.deepEqual(feature.ensurePuppetsState(s), { active: [], pendingSoul: null, nextId: 1 });
  assert.deepEqual(feature.ensureWoundsState(s), []);
  s.cultivation.daoPath = 'beast';
  assert.equal(feature.maxPuppetCapacity(s), 3);
});

test('boss soul normalization and deterministic extraction', () => {
  const a = makeState();
  const b = makeState();
  const soul = feature.recordDefeatedBossSoul(a, { sourceKey: 'boss-x', nameVi: 'Hắc Giao', basePower: 13 });
  feature.recordDefeatedBossSoul(b, { sourceKey: 'boss-x', nameVi: 'Hắc Giao', basePower: 13 });
  assert.equal(soul.basePower, 20);
  assert.equal(soul.expiresDay, 15);
  const x = feature.extractSoulPuppet(a, { bonusChancePct: 100 });
  const y = feature.extractSoulPuppet(b, { bonusChancePct: 100 });
  assert.deepEqual(x, y);
  assert.equal(x.succeeded, true);
  assert.equal(x.puppet.power, 10);
  assert.equal(a.player.puppets.pendingSoul, null);
  assert.equal(a.cultivation.spiritQi, 65);
});

test('soul and qi errors preserve pending soul', () => {
  const s = makeState();
  assert.throws(() => feature.extractSoulPuppet(s), { code: 'puppet.no_soul' });
  feature.recordDefeatedBossSoul(s, { sourceKey: 'x', nameVi: 'Yêu thú' });
  s.cultivation.spiritQi = 0;
  assert.throws(() => feature.extractSoulPuppet(s), { code: 'puppet.qi' });
  assert.ok(s.player.puppets.pendingSoul);
  s.clock.dayIndex = 16;
  assert.throws(() => feature.extractSoulPuppet(s), { code: 'puppet.no_soul' });
});

test('capacity eviction, deploy controls and qi-scaled combat', () => {
  const s = makeState();
  for (const power of [20, 30]) {
    feature.recordDefeatedBossSoul(s, { sourceKey: String(power), nameVi: `Khôi ${power}`, basePower: power * 2 });
    feature.extractSoulPuppet(s, { bonusChancePct: 100 });
  }
  assert.equal(feature.renderPuppetsSection(s).rows.length, 2);
  feature.togglePuppetDeploy(s, 1);
  assert.equal(feature.computePuppetCombatBonus(s).deployedCount, 1);
  s.cultivation.spiritQi = 0;
  assert.equal(feature.computePuppetCombatBonus(s).combatBonus, 16); // round(31 * 0.5)
  feature.dismissPuppet(s, 2);
  assert.equal(s.player.puppets.active.length, 1);
});

test('wounds cap, penalties and auto healing', () => {
  const s = makeState();
  feature.inflictDaoWound(s, 'minor');
  feature.inflictDaoWound(s, 'major');
  assert.deepEqual(feature.computeWoundPenalties(s), {
    count: 2,
    combatPenaltyPct: 30,
    expPenaltyPct: 30,
    labels: ['Khí Huyết Tổn Thương', 'Kinh Mạch Đạo Thương']
  });
  s.clock.dayIndex = 17;
  assert.equal(feature.tickWoundsDays(s), 1);
  assert.equal(feature.computeWoundPenalties(s).count, 1);
});

test('pill and meditation heal worst active wound', () => {
  const s = makeState();
  feature.inflictDaoWound(s, 'minor');
  feature.inflictDaoWound(s, 'major');
  s.bag[1][25] = 1;
  assert.equal(feature.healWound(s, 'pill').healedCount, 1);
  assert.equal(s.player.wounds[0].severity, 'minor');
  const result = feature.healWound(s, 'meditate');
  assert.equal(result.daysAdvanced, 2);
  assert.equal(s.cultivation.foundation, 24);
  assert.equal(s.player.wounds.length, 0);
  assert.throws(() => feature.healWound(s, 'pill'), { code: 'wound.none' });
});

test('ally healing spends favor, boosts affinity and clears all wounds', () => {
  const s = makeState();
  s.social.favors[1] = 15;
  feature.inflictDaoWound(s, 'minor');
  feature.inflictDaoWound(s, 'major');
  assert.equal(feature.healWound(s, 'ally', 1).healedCount, 2);
  assert.equal(s.social.favors[1], 0);
  assert.equal(s.social.affinity[1], 3);
});

test('command adapters and canonical render DTOs', () => {
  const s = makeState();
  feature.inflictDaoWound(s);
  assert.match(feature.previewWoundCommand(s, 'wound:heal:pill'), /Đan/);
  assert.match(feature.renderWoundsSection(s).heading, /Đạo Thương/);
  assert.ok(feature.renderWoundsSection(s).rows[0].commands.some((c) => c.id === 'wound:heal:pill'));
  feature.recordDefeatedBossSoul(s, { sourceKey: 'b1', nameVi: 'Hắc Giao', basePower: 40 });
  assert.match(feature.previewPuppetCommand(s, 'puppet:extract'), /Hắc Giao/);
  assert.throws(() => feature.executePuppetCommand(s, 'puppet:toggle:404'), { code: 'puppet.missing' });
  assert.equal(feature.renderPuppetsSection(s).columns.length, 4);
});
