import test from 'node:test';
import assert from 'node:assert/strict';

import { SimEngine } from '../src/modules/engine.js';
import { GATE_RANKS, CULTIVATION_TIERS, MYSTIC_REALMS, getCelestialPhenomenon } from '../src/core/world-data.js';
import { ITEMS } from '../src/modules/economy-data.js';
import { gateFit, gateGrade } from '../src/modules/gates.js';
import { ensureInitialProposal } from '../src/modules/npc-interactions.js';

const RANK_LETTER = /(cấp|hạng|cổng|phẩm)\s+[EDCBAS](?![\p{L}\p{N}])|\[[EDCBAS]\]|[EDCBAS]\s*[→–-]\s*[EDCBAS](?![\p{L}\p{N}])/iu;

function newGame(id = 'realms', seed = 88) {
  return SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed, startCityId: 45 });
}

/** A player at `tier` on a day whose phenomenon favours single places (day 0 favours all of them). */
function laterGame(tier, phenomenon = 'azure_dragon') {
  const e = newGame(`later_${tier}`);
  e.state.cultivation.realmTier = tier;
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  while (getCelestialPhenomenon(e.state.clock.dayIndex).code !== phenomenon) e.state.clock.dayIndex += 1;
  for (const g of e.state.worldSim.gates) g.expiresDay = e.state.clock.dayIndex + 9;
  return e;
}

const section = (screen, heading) => screen.sections.find((s) => s.heading === heading);

/** Every string under a value, skipping codes and ids, which keep their letters. */
function texts(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => texts(v, out));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => { if (!/^(rank|gateRank|id|commandId)$/.test(k)) texts(v, out); });
  return out;
}

test('Six gate grades take their realm from the game data', () => {
  const expected = {
    E: ['Phàm giai', 'Phàm Nhân'],
    D: ['Hoàng giai', 'Luyện Khí'],
    C: ['Huyền giai', 'Trúc Cơ'],
    B: ['Địa giai', 'Kim Đan'],
    A: ['Thiên giai', 'Nguyên Anh'],
    S: ['Tiên giai', 'Hóa Thần'],
  };
  for (const [rank, [rankVi, realmVi]] of Object.entries(expected)) {
    const grade = gateGrade(rank);
    assert.equal(grade.rankVi, rankVi);
    assert.equal(grade.realmVi, realmVi);
    assert.equal(grade.realmVi, CULTIVATION_TIERS[GATE_RANKS[rank].minRealmTier].nameVi);
  }
  assert.equal(gateGrade('?').rank, 'E');
  assert.deepEqual([gateFit('C', 4).code, gateFit('C', 2).code, gateFit('C', 1).code, gateFit('C', 0).code], ['fit', 'fit', 'stretch', 'beyond']);
});

test('Gates: fitting ones first, then by days left; those beyond the player fold away', () => {
  const e = laterGame(1);
  const day = e.state.clock.dayIndex;
  const [a, b, c, d] = e.state.worldSim.gates;
  Object.assign(a, { rank: 'E', expiresDay: day + 8, isRedGate: false });
  Object.assign(b, { rank: 'C', expiresDay: day + 2, isRedGate: false });
  Object.assign(c, { rank: 'B', expiresDay: day + 9, isRedGate: true, titleVi: '[Huyết] Vạn Cốt Ma Quật' }); // as an old save has it
  Object.assign(d, { rank: 'D', expiresDay: day + 5, isRedGate: false });
  e.state.worldSim.gates = [a, b, c, d];

  const rows = section(e.getScreen('world.realms'), 'Liệt phùng đang mở').rows;
  assert.deepEqual(rows.map((r) => r.focusGateId), [d.id, a.id, b.id, c.id]);
  assert.deepEqual(rows.map((r) => r.flag.text), ['Vừa sức', 'Vừa sức', 'Hơi quá sức', 'Quá sức']);
  assert.deepEqual(rows.map((r) => r.commands[0].kind), ['Primary', 'Primary', 'Secondary', 'Secondary']);
  assert.deepEqual(rows.map((r) => r.isMore), [false, false, false, true]);
  assert.equal(rows[3].title, 'Huyết Môn · Vạn Cốt Ma Quật');
  assert.equal(rows[2].cells[3], 'Gấp: còn 2 ngày');
  assert.equal(rows[0].cells[1], 'Hoàng giai, hợp Luyện Khí');

  const hard = e.executeCommand('world.realms', rows[3].commands[0].id);
  assert.equal(hard.ok, true, 'A gate beyond the player stays enterable');
  assert.equal(hard.session.rank, 'B');
  assert.equal(hard.session.rankVi, 'Địa giai');
});

test('A gate fight saved before the grades had names goes on', () => {
  const e = newGame('old_session');
  e.state.player.stamina = 120;
  const gate = e.state.worldSim.gates.find((g) => g.rank === 'E');
  assert.equal(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  delete e.state.activeSession.rankVi;
  const res = e.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(res.ok, true, res.message);
  if (res.session) assert.equal(res.session.rankVi, 'Phàm giai');
});

test('Places open now come first and resonant ones lead; unreachable ones fold away by realm', () => {
  const e = laterGame(2);
  const screen = e.getScreen('world.realms');
  assert.equal(screen.defaultChip, 'gate');
  const open = section(screen, 'Vào được bây giờ');
  const flags = open.rows.map((r) => Boolean(r.flag));
  assert.ok(flags[0], 'Expected a resonant place on top');
  assert.deepEqual(flags, [...flags].sort((x, y) => Number(y) - Number(x)));
  assert.ok(open.rows.filter((r) => !r.isMore).length <= 8);

  const locked = screen.sections.filter((s) => /^Cần /.test(s.moreLabel ?? ''));
  assert.deepEqual(locked.map((s) => s.moreLabel), ['Cần Kim Đan', 'Cần Nguyên Anh', 'Cần Hóa Thần']);
  for (const row of locked.flatMap((s) => s.rows)) {
    assert.ok(row.isMore && row.isMuted && row.focusRealmCode);
    assert.equal(row.commands.length, 0);
    assert.match(row.cells[2], /^Cần /);
  }

  const realmRows = screen.sections.flatMap((s) => s.rows).filter((r) => r.key.startsWith('realm:'));
  assert.equal(new Set(realmRows.map((r) => r.focusRealmCode)).size, MYSTIC_REALMS.length);
  assert.equal(realmRows.length, MYSTIC_REALMS.length);
  assert.doesNotMatch(realmRows.flatMap((r) => [r.title, ...r.cells]).join(' '), /\p{Script=Han}/u);

  // Each row answers to one chip besides "Tất cả", and the counts add up.
  const keys = screen.filterChips.map((c) => c.key).filter((k) => k !== 'all');
  const all = screen.sections.flatMap((s) => s.rows);
  for (const row of all) assert.equal(row.tags.filter((t) => keys.includes(t)).length, 1);
  for (const chip of screen.filterChips.slice(1)) assert.equal(chip.count, all.filter((r) => r.tags.includes(chip.key)).length);
});

test('Default realm filter focuses active gates instead of locked realms', () => {
  const e = laterGame(1);
  const screen = e.getScreen('world.realms');
  assert.equal(screen.defaultChip, 'gate');
  assert.ok(screen.filterChips.find((c) => c.key === 'gate').count > 0);
});

test('Commands on the screen run, and an explored place moves to the cooldown list', () => {
  const e = laterGame(1);
  const open = section(e.getScreen('world.realms'), 'Vào được bây giờ').rows[0];
  const explore = open.commands.find((c) => c.id.startsWith('mystic:explore:'));
  assert.equal(e.executeCommand('world.realms', explore.id).ok, true);

  const cooling = section(e.getScreen('world.realms'), 'Đang hồi').rows;
  assert.equal(cooling[0].key, open.key);
  assert.match(cooling[0].cells[3], /^Mở lại sau \d+ ngày$/);
  const meditate = e.executeCommand('world.realms', cooling[0].commands[0].id);
  assert.equal(meditate.ok, true, meditate.message);

  const next = section(e.getScreen('world.realms'), 'Vào được bây giờ').rows[0];
  const delve = e.executeCommand('world.realms', next.commands.find((c) => c.isMain).id);
  assert.equal(delve.ok, true, delve.message);
  assert.equal(e.executeCommand('world.realms', 'delve:act:retreat').ok, true);

  e.state.cultivation.cultivationExp = 300;
  assert.deepEqual(e.getScreen('world.realms').commands.map((c) => c.id), ['mystic:breakthrough']);
});

test('No rank letter reaches the player; the codes stay beside their names', () => {
  const late = laterGame(3);
  late.state.worldSim.gates.forEach((g, i) => Object.assign(g, { rank: 'SABCD'[i % 5], isRedGate: i === 0 }));
  late.state.worldSim.npcLocations[1] = late.state.player.currentCityId;
  late.state.worldSim.npcProposals = [];
  ensureInitialProposal(late.state); // an invitation to a gate, from someone in this city
  // Letting every gate run out covers the chronicle, the world feed and the market shock.
  const broken = newGame('broken', 5);
  for (const g of broken.state.worldSim.gates) g.expiresDay = broken.state.clock.dayIndex;
  broken.executeCommand('world.realms', 'mystic:meditate:southern_ridge_grotto');

  assert.ok(broken.state.chronicle.some((c) => /^Yêu triều tràn khỏi/.test(c.titleVi ?? c.title)), 'Expected gates left alone to let the beasts out');

  for (const e of [newGame('fresh', 7), late, broken]) {
    const scene = e.getMapScene();
    for (const g of scene.gates) {
      assert.equal(g.rankVi, gateGrade(g.rank).rankVi);
      assert.equal(g.fit.code, gateFit(g.rank, e.state.cultivation.realmTier).code);
    }
    if (scene.signals.urgentGate) assert.equal(scene.signals.urgentGate.rankVi, gateGrade(scene.signals.urgentGate.rank).rankVi);
    const screens = ['world.realms', 'world.map', 'world.chronicle', 'social.letters', 'self.inventory', 'self.journal', 'military.arena'].map((id) => e.getScreen(id));
    const shown = texts([screens, scene, e.getMapScene(null, { compact: true }), e.getHudState(), e.state.chronicle, e.state.cityMarketShocks, e.state.worldSim.npcProposals]);
    assert.ok(shown.length > 500);
    for (const line of shown) assert.doesNotMatch(line, RANK_LETTER);
  }
  assert.ok(late.getMapScene().signals.urgentGate, 'Expected the red gate to be signalled');
  assert.equal(late.state.worldSim.npcProposals[0].gateRankVi, gateGrade(late.state.worldSim.npcProposals[0].gateRank).rankVi);

  const prop = late.state.worldSim.npcProposals[0];
  late.state.player.currentCityId = prop.cityId || late.state.worldSim.npcLocations[prop.npcId] || late.state.player.currentCityId;
  const accepted = late.executeCommand('social.letters', `npc_prop:accept:${prop.id}`);
  assert.equal(accepted.ok, true, accepted.message);
  assert.equal(accepted.session.gateRankVi, gateGrade(accepted.session.gateRank).rankVi);
  for (const line of texts(accepted.session)) assert.doesNotMatch(line, RANK_LETTER);
});
