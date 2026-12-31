import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as t from '../src/modules/tactics-avatar-queue.js';
import { RECIPES } from '../src/modules/economy-data.js';

const SRC_URL = new URL('../src/modules/tactics-avatar-queue.js', import.meta.url);

function makeState(overrides = {}) {
  return {
    player: { currentCityId: 1, fame: 100, alchemy: { learnedRecipeIds: RECIPES.map((recipe) => recipe.id), mustLearn: true }, workshop: { learnedRecipeIds: RECIPES.map((recipe) => recipe.id) } },
    cultivation: { daoPath: null, realmTier: 4, spiritQi: 80 },
    clock: { dayIndex: 10 },
    rngState: 424242,
    bag: { 1: {} },
    ledger: { liquid: 500, safe: 0, entries: [], nextId: 1 },
    commissions: [],
    chronicle: [],
    ...overrides
  };
}

function qty(state, id) {
  const bag = state.bag[1];
  return Number(bag[id] ?? bag[String(id)] ?? 0);
}

function foundAbode(state, facilities = {}) {
  state.abode = {
    founded: true,
    cityId: 1,
    facilities: { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0, ...facilities },
    assignedRetainerIds: []
  };
  return state.abode;
}

// ---------------------------------------------------------------------------
// A1
// ---------------------------------------------------------------------------

test('A1 formation catalog matches spec', () => {
  assert.deepEqual([...t.FIELD_FORMATIONS.kill_array.flags], [39, 40]);
  assert.equal(t.FIELD_FORMATIONS.kill_array.combatBonus, 18);
  assert.equal(t.FIELD_FORMATIONS.kill_array.thresholdCutPct, 10);
  assert.equal(t.FIELD_FORMATIONS.defense_array.woundDowngrade, 1);
  assert.equal(t.FIELD_FORMATIONS.defense_array.defeatFatigueCut, 8);
  assert.equal(t.FIELD_FORMATIONS.conceal_array.thresholdCutPct, 12);
  assert.equal(t.FIELD_FORMATIONS.conceal_array.losslessRetreat, true);
  assert.deepEqual([...t.FIELD_FORMATIONS.spirit_disk.flags], [43, 43]);
  assert.equal(t.FIELD_FORMATIONS.spirit_disk.expBonusPct, 18);
  assert.equal(t.FIELD_FORMATIONS.spirit_disk.durationDays, 7);
  const s = makeState();
  assert.deepEqual(t.ensureTacticsState(s), { activeFormation: null, spiritDiskExpiresDay: -1 });
});

test('A1 arm consumes flags (string keys), blocks second disk, combat consume clears it', () => {
  const s = makeState({ bag: { 1: { '39': 2, 40: 1 } } });
  const r = t.armFieldFormation(s, 'kill_array');
  assert.equal(r.ok, true);
  assert.equal(qty(s, 39), 1);
  assert.equal(qty(s, 40), 0);
  assert.equal(s.player.tactics.activeFormation, 'kill_array');
  s.bag[1][41] = 1; s.bag[1][43] = 1;
  assert.throws(() => t.armFieldFormation(s, 'defense_array'), { code: 'tactics.active' });
  const used = t.consumeFieldFormationForCombat(s);
  assert.deepEqual(used, { active: true, code: 'kill_array', nameVi: 'Xích Lôi Sát Trận', combatBonus: 18, thresholdCutPct: 10, woundDowngrade: 0, defeatFatigueCut: 0, losslessRetreat: false });
  assert.equal(s.player.tactics.activeFormation, null);
  assert.deepEqual(t.consumeFieldFormationForCombat(s), { active: false, combatBonus: 0, thresholdCutPct: 0, woundDowngrade: 0, defeatFatigueCut: 0, losslessRetreat: false });
});

test('A1 missing flags throws without consuming anything', () => {
  const s = makeState({ bag: { 1: { 39: 1 } } });
  assert.throws(() => t.armFieldFormation(s, 'kill_array'), { code: 'tactics.flags' });
  assert.equal(qty(s, 39), 1);
  assert.throws(() => t.armFieldFormation(s, 'nope'), { code: 'tactics.unknown' });
});

test('A1 spirit_disk requires TWO #43 flags (duplicate flag check)', () => {
  const s = makeState({ bag: { 1: { 43: 1 } } });
  assert.throws(() => t.armFieldFormation(s, 'spirit_disk'), { code: 'tactics.flags' });
  assert.equal(qty(s, 43), 1);
  s.bag[1] = { '43': 3 };
  t.armFieldFormation(s, 'spirit_disk');
  assert.equal(qty(s, 43), 1);
  assert.equal(s.player.tactics.spiritDiskExpiresDay, 17);
  assert.equal(s.player.tactics.activeFormation, null);
  assert.deepEqual(t.getActiveSpiritDiskBonus(s), { expBonusPct: 18, daysLeft: 7 });
  s.bag[1][43] = 5;
  assert.throws(() => t.armFieldFormation(s, 'spirit_disk'), { code: 'tactics.active' });
  // spirit disk does not block a combat disk
  s.bag[1][41] = 1; s.bag[1][42] = 1;
  t.armFieldFormation(s, 'conceal_array');
  assert.equal(s.player.tactics.activeFormation, 'conceal_array');
});

test('A1 disarm refunds exact flags; expired spirit disk cannot be disarmed', () => {
  const s = makeState({ bag: { 1: { 41: 1, 43: 1 } } });
  t.armFieldFormation(s, 'defense_array');
  assert.equal(qty(s, 41), 0);
  t.disarmFieldFormation(s);
  assert.equal(qty(s, 41), 1);
  assert.equal(qty(s, 43), 1);
  assert.equal(s.player.tactics.activeFormation, null);

  s.bag[1][43] = 2;
  t.armFieldFormation(s, 'spirit_disk');
  assert.equal(qty(s, 43), 0);
  t.disarmFieldFormation(s);
  assert.equal(qty(s, 43), 2);
  assert.equal(s.player.tactics.spiritDiskExpiresDay, -1);

  t.armFieldFormation(s, 'spirit_disk');
  s.clock.dayIndex = 18;
  assert.deepEqual(t.getActiveSpiritDiskBonus(s), { expBonusPct: 0, daysLeft: 0 });
  assert.throws(() => t.disarmFieldFormation(s), { code: 'tactics.none' });
  assert.equal(qty(s, 43), 0);
});

test('A1 tick clears expired spirit disk', () => {
  const s = makeState({ bag: { 1: { 43: 2 } } });
  t.armFieldFormation(s, 'spirit_disk');
  s.clock.dayIndex = 17;
  t.tickTacticsAvatarQueueDays(s, 7);
  assert.equal(s.player.tactics.spiritDiskExpiresDay, 17);
  s.clock.dayIndex = 18;
  const rep = t.tickTacticsAvatarQueueDays(s, 1);
  assert.equal(rep.spiritDiskExpired, true);
  assert.equal(s.player.tactics.spiritDiskExpiresDay, -1);
});

// ---------------------------------------------------------------------------
// A2
// ---------------------------------------------------------------------------

function withPuppets(s) {
  s.player.puppets = {
    active: [
      { id: 1, nameVi: 'Hồn Khôi · Hắc Giao', rank: 'A', power: 30, qiUpkeep: 4, deployed: true },
      { id: 2, nameVi: 'Hồn Khôi · Sói Xám', rank: 'D', power: 10, qiUpkeep: 4, deployed: true }
    ],
    pendingSoul: null,
    nextId: 3
  };
  return s;
}

test('A2 constants', () => {
  assert.deepEqual([...t.AVATAR_MAT_IDS], [19, 44, 55]);
  assert.deepEqual([...t.AVATAR_ELIGIBLE_RANKS], ['B', 'A', 'S']);
  assert.ok(Object.isFrozen(t.AVATAR_MAT_IDS));
});

test('A2 promotion validates rank and material, removes puppet (trade-off)', () => {
  const s = withPuppets(makeState({ bag: { 1: { '44': 2 } } }));
  assert.throws(() => t.promotePuppetToAvatar(s, 2, 44), { code: 'avatar.rank' });
  assert.throws(() => t.promotePuppetToAvatar(s, 1, 13), { code: 'avatar.mat' });
  assert.throws(() => t.promotePuppetToAvatar(s, 1, 19), { code: 'avatar.mat' });
  assert.throws(() => t.promotePuppetToAvatar(s, 99, 44), { code: 'avatar.puppet' });
  assert.equal(s.player.puppets.active.length, 2);

  const r = t.promotePuppetToAvatar(s, '1', '44');
  assert.equal(r.ok, true);
  assert.equal(qty(s, 44), 1);
  assert.deepEqual(s.player.puppets.active.map((p) => p.id), [2]);
  assert.deepEqual(s.player.avatar, { nameVi: 'Hóa Thân · Hắc Giao', rank: 'A', realmTier: 2, assignedMethodCode: null, activeCommission: null, createdDay: 10 });
  assert.equal(s.chronicle.length, 1);
  assert.throws(() => t.promotePuppetToAvatar(s, 2, 44), { code: 'avatar.exists' });
});

test('A2 realmTier floors at 0', () => {
  const s = withPuppets(makeState({ bag: { 1: { 19: 1 } } }));
  s.cultivation.realmTier = 1;
  t.promotePuppetToAvatar(s, 1, 19);
  assert.equal(s.player.avatar.realmTier, 0);
});

test('A2 assign method supports map and array learned shapes', () => {
  const s = withPuppets(makeState({ bag: { 1: { 55: 1 } } }));
  assert.throws(() => t.assignAvatarMethod(s, 'x'), { code: 'avatar.none' });
  t.promotePuppetToAvatar(s, 1, 55);
  s.cultivation.methods = { learned: { thanh_moc: { layer: 1, xp: 0 } } };
  assert.throws(() => t.assignAvatarMethod(s, 'missing'), { code: 'avatar.method' });
  t.assignAvatarMethod(s, 'thanh_moc');
  assert.equal(s.player.avatar.assignedMethodCode, 'thanh_moc');
  s.cultivation.methods = { learned: [{ code: 'lei_huo', xp: 5 }] };
  t.assignAvatarMethod(s, 'lei_huo');
  assert.equal(s.player.avatar.assignedMethodCode, 'lei_huo');
  t.tickTacticsAvatarQueueDays(s, 2.6);
  assert.equal(s.cultivation.methods.learned[0].xp, 5 + 8);
  s.cultivation.methods.learned[0].xp = 338;
  t.tickTacticsAvatarQueueDays(s, 5);
  assert.equal(s.cultivation.methods.learned[0].xp, t.AVATAR_METHOD_XP_CAP);
});

test('A2 commission dispatch and completion on tick', () => {
  const s = withPuppets(makeState({ bag: { 1: { 44: 1 } } }));
  s.commissions = [
    { id: 7, titleVi: 'Dâng Thanh Tâm Đan', rewardCash: 290, rewardFame: 18, status: 'open' },
    { id: 8, titleVi: 'Đã nhận', rewardCash: 100, status: 'accepted' }
  ];
  t.promotePuppetToAvatar(s, 1, 44);
  assert.throws(() => t.dispatchAvatarCommission(s, 8), { code: 'avatar.commission' });
  t.dispatchAvatarCommission(s, '7');
  assert.equal(s.commissions[0].status, 'avatar_running');
  assert.deepEqual(s.player.avatar.activeCommission, { id: 7, titleVi: 'Dâng Thanh Tâm Đan', rewardCash: 290, rewardFame: 18, doneDay: 13 });
  s.commissions.push({ id: 9, titleVi: 'Khác', status: 'open' });
  assert.throws(() => t.dispatchAvatarCommission(s, 9), { code: 'avatar.busy' });

  s.clock.dayIndex = 12;
  t.tickTacticsAvatarQueueDays(s, 2);
  assert.ok(s.player.avatar.activeCommission);
  s.clock.dayIndex = 13;
  const rep = t.tickTacticsAvatarQueueDays(s, 1);
  assert.deepEqual(rep.commissionDone, { titleVi: 'Dâng Thanh Tâm Đan', cash: 290, fame: 18 });
  assert.equal(s.ledger.liquid, 790);
  assert.equal(s.player.fame, 118);
  assert.equal(s.commissions[0].status, 'done');
  assert.equal(s.player.avatar.activeCommission, null);
});

test('A2 commission completion tolerates missing ledger', () => {
  const s = withPuppets(makeState({ bag: { 1: { 44: 1 } } }));
  delete s.ledger;
  s.commissions = [{ id: 1, titleVi: 'X', rewardCash: 50, status: 'open' }];
  t.promotePuppetToAvatar(s, 1, 44);
  t.dispatchAvatarCommission(s, 1);
  s.clock.dayIndex = 20;
  t.tickTacticsAvatarQueueDays(s, 10);
  assert.equal(s.ledger.liquid, 50);
});

test('A2 Thế Kiếp sacrifice', () => {
  const s = withPuppets(makeState({ bag: { 1: { 44: 1 } } }));
  assert.deepEqual(t.sacrificeAvatarForTribulation(s), { sacrificed: false, scoreBonus: 0, negateBacklash: false, noteVi: '' });
  t.promotePuppetToAvatar(s, 1, 44);
  const r = t.sacrificeAvatarForTribulation(s);
  assert.equal(r.sacrificed, true);
  assert.equal(r.scoreBonus, 26);
  assert.equal(r.negateBacklash, true);
  assert.ok(r.noteVi.includes('Hắc Giao'));
  assert.equal(s.player.avatar, null);
  assert.equal(s.chronicle.length, 2);
  assert.equal(t.sacrificeAvatarForTribulation(s).sacrificed, false);
});

// ---------------------------------------------------------------------------
// A4
// ---------------------------------------------------------------------------

test('A4 synergies: zero when not founded, each combo derived', () => {
  const s = makeState();
  const zero = t.computeAbodeSynergies(s);
  assert.deepEqual(zero, { activeSynergies: [], alchemyFeeDiscountPct: 0, bonusHerbs: 0, abodeExpBonusPct: 0, daoHeartBonus: 0, beastXpPerDay: 0, bonusBeastMats: 0, queueDaysCut: 0, yieldBonusPct: 0 });
  s.abode = { founded: false, facilities: { pillRoom: 3, herbGarden: 3 } };
  assert.deepEqual(t.computeAbodeSynergies(s).activeSynergies, []);

  foundAbode(s, { pillRoom: 1, herbGarden: 1 });
  let syn = t.computeAbodeSynergies(s);
  assert.deepEqual(syn.activeSynergies.map((x) => x.code), ['alchemy_garden']);
  assert.equal(syn.alchemyFeeDiscountPct, 10);
  assert.equal(syn.bonusHerbs, 1);

  foundAbode(s, { spiritArray: 2, wardArray: 1, beastPen: 1, herbGarden: 1 });
  syn = t.computeAbodeSynergies(s);
  assert.deepEqual(syn.activeSynergies.map((x) => x.code), ['spirit_ward', 'beast_garden']);
  assert.equal(syn.abodeExpBonusPct, 15);
  assert.equal(syn.daoHeartBonus, 4);
  assert.equal(syn.beastXpPerDay, 4);
  assert.equal(syn.bonusBeastMats, 1);
  assert.equal(syn.queueDaysCut, 0);

  foundAbode(s, { spiritArray: 2, herbGarden: 2, pillRoom: 2 });
  syn = t.computeAbodeSynergies(s);
  assert.deepEqual(syn.activeSynergies.map((x) => x.code), ['alchemy_garden', 'grand_abode']);
  assert.equal(syn.queueDaysCut, 1);
  assert.equal(syn.yieldBonusPct, 10);
});

test('A4 queue: validates, consumes upfront, retainers + synergy cut days, max 3', () => {
  const s = makeState({ bag: { 1: { '5': 10, 13: 10 } } });
  assert.throws(() => t.queueAbodeRecipe(s, 1), { code: 'queue.abode' });
  foundAbode(s);
  assert.throws(() => t.queueAbodeRecipe(s, 999), { code: 'queue.recipe' });
  const r = t.queueAbodeRecipe(s, 1);
  assert.equal(qty(s, 5), 9);
  assert.equal(qty(s, 13), 9);
  assert.deepEqual(r.entry, { id: 1, recipeId: 1, nameVi: 'Luyện Khí Đan Phương', outputItemId: 10, outputQty: 1, daysLeft: 3 });
  s.abode.assignedRetainerIds = [4];
  assert.equal(t.queueAbodeRecipe(s, '1').entry.daysLeft, 2);
  s.abode.facilities = { spiritArray: 2, herbGarden: 2, pillRoom: 2, wardArray: 0, beastPen: 0 };
  s.abode.assignedRetainerIds = [4, 5, 6];
  assert.equal(t.queueAbodeRecipe(s, 1).entry.daysLeft, 1);
  assert.throws(() => t.queueAbodeRecipe(s, 1), { code: 'queue.full' });
  assert.equal(qty(s, 5), 7);
});

test('A4 queue: insufficient ingredients (duplicated recipe qty) throws without consuming', () => {
  const s = makeState({ bag: { 1: { 13: 2 } } });
  foundAbode(s);
  assert.throws(() => t.queueAbodeRecipe(s, 4), { code: 'queue.ingredients' });
  assert.equal(qty(s, 13), 2);
  assert.equal(s.abode.craftQueue.length, 0);
});

test('A4 tick + collect delivers ready entries only', () => {
  const s = makeState({ bag: { 1: { 5: 3, 1: 3, 13: 3 } } });
  foundAbode(s);
  assert.throws(() => t.collectAbodeQueue(s), { code: 'queue.empty' });
  t.queueAbodeRecipe(s, 6); // 2x item 17, 3 days
  s.abode.assignedRetainerIds = [1, 2];
  t.queueAbodeRecipe(s, 1); // 1 day
  assert.throws(() => t.collectAbodeQueue(s), { code: 'queue.empty' });
  t.tickTacticsAvatarQueueDays(s, 1);
  assert.deepEqual(s.abode.craftQueue.map((e) => e.daysLeft), [2, 0]);
  const r = t.collectAbodeQueue(s);
  assert.equal(r.ok, true);
  assert.equal(r.daysAdvanced, 0);
  assert.deepEqual(r.delivered, [{ itemId: 10, qty: 1, nameVi: 'Luyện Khí Đan Phương' }]);
  assert.equal(qty(s, 10), 1);
  assert.equal(s.abode.craftQueue.length, 1);
  t.tickTacticsAvatarQueueDays(s, 10);
  assert.equal(s.abode.craftQueue[0].daysLeft, 0);
  t.collectAbodeQueue(s);
  assert.equal(qty(s, 17), 2);
  assert.equal(s.abode.craftQueue.length, 0);
});

// ---------------------------------------------------------------------------
// Routers & sections
// ---------------------------------------------------------------------------

test('routers dispatch all command ids', () => {
  const s = withPuppets(makeState({ bag: { 1: { 39: 1, 40: 1, 44: 1, 5: 1, 13: 1 } } }));
  s.cultivation.methods = { learned: { thanh_moc: { xp: 0 } } };
  s.commissions = [{ id: 3, titleVi: 'Tìm Huyền Băng', rewardCash: 320, rewardFame: 20, status: 'open' }];
  foundAbode(s);
  for (const id of ['tactics:arm:kill_array', 'tactics:disarm', 'tactics:promote_avatar:1:44', 'tactics:avatar_method:thanh_moc', 'tactics:avatar_commission:3', 'tactics:queue_craft:1', 'tactics:collect_queue']) {
    assert.equal(typeof t.previewTacticsCommand(s, id), 'string');
  }
  t.executeTacticsCommand(s, 'tactics:arm:kill_array');
  t.executeTacticsCommand(s, 'tactics:disarm');
  assert.equal(qty(s, 39), 1);
  t.executeTacticsCommand(s, 'tactics:promote_avatar:1:44');
  t.executeTacticsCommand(s, 'tactics:avatar_method:thanh_moc');
  t.executeTacticsCommand(s, 'tactics:avatar_commission:3');
  t.executeTacticsCommand(s, 'tactics:queue_craft:1');
  assert.throws(() => t.executeTacticsCommand(s, 'tactics:collect_queue'), { code: 'queue.empty' });
  assert.throws(() => t.executeTacticsCommand(s, 'tactics:bogus'), { code: 'tactics.command' });
  assert.throws(() => t.executeTacticsCommand(s, 'other:arm:kill_array'), { code: 'tactics.command' });
});

test('sections hidden when empty on fresh save and un-founded abode', () => {
  const fresh = makeState();
  const a = t.renderTacticsAvatarSection(fresh);
  assert.equal(a.heading, 'Trận Bàn & Phân Thân');
  assert.equal(a.isHiddenWhenEmpty, true);
  assert.deepEqual(a.rows, []);
  const b = t.renderAbodeQueueSynergySection(fresh);
  assert.equal(b.heading, 'Linh Phường & Cộng Hưởng Động Phủ');
  assert.equal(b.isHiddenWhenEmpty, true);
  assert.deepEqual(b.rows, []);
  fresh.abode = { founded: false, facilities: { pillRoom: 2, herbGarden: 2 }, assignedRetainerIds: [] };
  fresh.bag[1] = { 5: 5, 13: 5 };
  assert.deepEqual(t.renderAbodeQueueSynergySection(fresh).rows, []);
  assert.equal(fresh.player.tactics, undefined, 'render must not mutate state');
});

test('sections populate rows when content exists', () => {
  const s = withPuppets(makeState({ bag: { 1: { 43: 2, 44: 1, 5: 1, 13: 1 } } }));
  let sec = t.renderTacticsAvatarSection(s);
  assert.ok(sec.rows.some((r) => r.key === 'formation:spirit_disk'));
  assert.ok(sec.rows.some((r) => r.key === 'avatar_candidate:1'));
  assert.ok(!sec.rows.some((r) => r.key === 'avatar_candidate:2'));
  t.promotePuppetToAvatar(s, 1, 44);
  sec = t.renderTacticsAvatarSection(s);
  assert.ok(sec.rows.some((r) => r.key === 'avatar'));
  foundAbode(s, { pillRoom: 1, herbGarden: 1 });
  t.queueAbodeRecipe(s, 1);
  const ab = t.renderAbodeQueueSynergySection(s);
  assert.ok(ab.rows.some((r) => r.key === 'synergy:alchemy_garden'));
  assert.ok(ab.rows.some((r) => r.key.startsWith('craft_queue:')));
  const blob = JSON.stringify([t.renderTacticsAvatarSection(s), ab, t.FIELD_FORMATIONS]);
  assert.doesNotMatch(blob, new RegExp('\\b(' + 'qu' + 'an|undefined|NaN)\\b', 'i'));
});

// ---------------------------------------------------------------------------
// Invariants
// ---------------------------------------------------------------------------

test('rngState is never mutated across the full flow', () => {
  const s = withPuppets(makeState({ bag: { 1: { 43: 2, 39: 1, 40: 1, 44: 1, 5: 2, 13: 2 } } }));
  s.commissions = [{ id: 1, titleVi: 'X', rewardCash: 10, rewardFame: 1, status: 'open' }];
  s.cultivation.methods = { learned: { m: { xp: 0 } } };
  foundAbode(s, { pillRoom: 1, herbGarden: 1 });
  const before = s.rngState;
  t.armFieldFormation(s, 'spirit_disk');
  t.armFieldFormation(s, 'kill_array');
  t.consumeFieldFormationForCombat(s);
  t.promotePuppetToAvatar(s, 1, 44);
  t.assignAvatarMethod(s, 'm');
  t.dispatchAvatarCommission(s, 1);
  t.queueAbodeRecipe(s, 1);
  s.clock.dayIndex = 30;
  t.tickTacticsAvatarQueueDays(s, 20);
  t.collectAbodeQueue(s);
  t.renderTacticsAvatarSection(s);
  t.renderAbodeQueueSynergySection(s);
  t.sacrificeAvatarForTribulation(s);
  assert.equal(s.rngState, before);
});

test('module is web-pure, imports only the allowed DAG, and has no banned currency word', () => {
  const src = readFileSync(SRC_URL, 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/);
  assert.doesNotMatch(src, /\bprocess\./);
  assert.doesNotMatch(src, /\bBuffer\b/);
  assert.doesNotMatch(src, /\brequire\(/);
  assert.doesNotMatch(src, /Math\.random|createRng|rngState\s*=/);
  const allowed = new Set(['../core/state.js', '../core/state-utils.js', './economy-data.js', './talisman-socketing.js', './soul-puppets-wounds.js', './alchemy-furnace.js', './crafting-workshop.js']);
  const imports = [...src.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const spec of imports) assert.ok(allowed.has(spec), `disallowed import ${spec}`);
  const banned = new RegExp('\\b' + 'qu' + 'an' + '\\b', 'i');
  assert.doesNotMatch(src, banned);
  assert.doesNotMatch(readFileSync(new URL(import.meta.url), 'utf8'), banned);
});
