import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { localNpcsForCity } from '../src/modules/local-npcs.js';

const newGame = (id) => SimEngine.createNew({ campaignId: id, name: 'Thử', scenarioCode: '184', seed: 7 });
const section = (screen, heading) => screen.sections.find((sec) => sec.heading === heading);

function readyToFound(engine) {
  engine.state.cultivation.realmTier = 3;
  engine.state.player.fame = 450;
  engine.state.ledger.liquid = 5000;
}

test('Court screen hides founding until realm, fame, and stones are ready', () => {
  const engine = newGame('found_locked');
  const court = engine.getScreen('politics.court');
  assert.equal(section(court, 'Khai sơn lập tông'), undefined);
  assert.equal(court.founding, undefined);

  readyToFound(engine);
  const ready = engine.getScreen('politics.court');
  const founding = section(ready, 'Khai sơn lập tông');
  assert.ok(founding);
  assert.ok(founding.rows.some((row) => row.commands.some((cmd) => cmd.id.startsWith('found:'))));
  assert.equal(ready.founding.seatCityId, engine.state.player.currentCityId);
  assert.ok(ready.founding.cities.some((city) => city.id === engine.state.player.currentCityId));
});

test('Founding a sect keeps a chosen name and city, and shows the seat on the map scene', () => {
  const engine = newGame('found_ready');
  readyToFound(engine);
  const cityId = engine.state.player.currentCityId;
  const before = engine.state.ledger.liquid;
  const result = engine.executeCommand('politics.court', `found:${cityId}:Thanh Vân Tông`);
  assert.equal(result.ok, true, result.message);
  assert.match(result.message, /Thanh Vân Tông/);
  assert.equal(engine.state.ledger.liquid, before - 2000);
  assert.equal(engine.state.court.founded.nameVi, 'Thanh Vân Tông');
  assert.equal(engine.state.court.founded.cityId, cityId);
  assert.equal(engine.state.court.sectId, 0);

  const after = engine.getScreen('politics.court');
  assert.equal(after.statusLine.startsWith('Thanh Vân Tông'), true);
  assert.equal(section(after, 'Khai sơn lập tông'), undefined);
  assert.ok(section(after, 'Sơn môn'));
  assert.equal(engine.getMapScene().signals.sect.cityId, cityId);
  assert.equal(engine.getMapScene().signals.sect.nameVi, 'Thanh Vân Tông');

  const sheet = engine.getScreen('self.cultivation').sections
    .find((sec) => sec.heading === 'Đạo thân')
    .rows[0].details.find((item) => item.label === 'Tông môn');
  assert.match(sheet.value, /Thanh Vân Tông/);
});

test('Founded sect can recruit a local disciple, teach a learned skill, and return to a great sect', () => {
  const engine = newGame('found_disciples');
  readyToFound(engine);
  const cityId = engine.state.player.currentCityId;
  engine.executeCommand('politics.court', `found:${cityId}:Thanh Vân Tông`);

  const candidate = localNpcsForCity(cityId).find((person) => !person.isGovernor);
  const enlisted = engine.executeCommand('politics.court', `enlist:${candidate.id}`);
  assert.equal(enlisted.ok, true, enlisted.message);
  assert.equal(engine.state.court.founded.disciples.length, 1);
  assert.equal(engine.state.court.founded.disciples[0].nameVi, candidate.nameVi);

  engine.state.social.learnedSkills = [{ code: 'basic_strike', nameVi: 'Quyền Cơ Bản', descVi: 'Một quyền mở đường.' }];
  const taught = engine.executeCommand('politics.court', `teach:${candidate.id}:basic_strike`);
  assert.equal(taught.ok, true, taught.message);
  assert.ok(engine.state.court.founded.disciples[0].taught.includes('basic_strike'));

  const again = engine.executeCommand('politics.court', `found:${cityId}:Khác`);
  assert.equal(again.ok, false);

  const served = engine.executeCommand('politics.court', 'serve');
  assert.equal(served.ok, true, served.message);
  assert.match(served.message, /Lo việc|sơn môn/i);
  assert.equal(engine.state.worldSim.factionStats[1].troops, 12000 + 1500);

  const advanced = engine.advanceDays(40);
  assert.equal(advanced.ok, true, advanced.message);
  assert.ok(engine.state.ledger.entries.some((entry) => entry.journalCode === 'court.stipend'));

  const aligned = engine.executeCommand('politics.court', 'align:4');
  assert.equal(aligned.ok, true, aligned.message);
  assert.equal(engine.state.court.founded, null);
  assert.equal(engine.state.court.sectId, 4);
  assert.match(engine.getScreen('politics.court').statusLine, /Thục Sơn/);
});

test('Founded sect charges upkeep, lets disciples farm and hunt, then upgrades', () => {
  const engine = newGame('found_upkeep');
  readyToFound(engine);
  const cityId = engine.state.player.currentCityId;
  engine.executeCommand('politics.court', `found:${cityId}:Thanh Vân Tông`);
  const candidate = localNpcsForCity(cityId).find((person) => !person.isGovernor);
  engine.executeCommand('politics.court', `enlist:${candidate.id}`);

  const court = engine.getScreen('politics.court');
  assert.ok(court.metrics.some((item) => item.label === 'Cống hiến'));
  assert.ok(section(court, 'Liệt phùng cho đệ tử')?.rows.length > 0);

  const gate = engine.state.worldSim.gates.find((item) => item.rank === 'E') ?? engine.state.worldSim.gates[0];
  const farmed = engine.executeCommand('politics.court', `farm:${candidate.id}:${gate.id}`);
  assert.equal(farmed.ok, true, farmed.message);
  const busy = engine.executeCommand('politics.court', `forage:${candidate.id}`);
  assert.equal(busy.ok, false);

  const days = 2 + (gate.danger ?? 1);
  assert.equal(engine.advanceDays(days).ok, true);
  assert.equal(engine.state.court.founded.disciples[0].duty, null);
  assert.ok(engine.state.court.founded.contribution > 0);

  const hunted = engine.executeCommand('politics.court', `forage:${candidate.id}`);
  assert.equal(hunted.ok, true, hunted.message);
  assert.equal(engine.advanceDays(2).ok, true);
  assert.ok((engine.state.court.founded.store[5] ?? 0) >= 1);

  engine.state.bag[cityId] = { ...(engine.state.bag[cityId] ?? {}), 5: 1 };
  const offered = engine.executeCommand('politics.court', 'contribute:5');
  assert.equal(offered.ok, true, offered.message);

  engine.state.court.founded.contribution = 30;
  engine.state.ledger.liquid = 2000;
  const upgraded = engine.executeCommand('politics.court', 'upgrade');
  assert.equal(upgraded.ok, true, upgraded.message);
  assert.equal(engine.state.court.founded.level, 2);
  assert.equal(engine.state.court.founded.contribution, 0);

  const before = engine.state.ledger.liquid;
  engine.state.ledger.liquid = 10;
  const advanced = engine.advanceDays(40);
  assert.equal(advanced.ok, true, advanced.message);
  assert.ok(engine.state.ledger.entries.some((entry) => entry.journalCode === 'court.stipend'));
  assert.ok(
    engine.state.ledger.entries.some((entry) => entry.journalCode === 'court.upkeep')
    || engine.state.court.founded.unpaidMonths > 0
    || engine.state.court.founded.disciples[0].loyalty < 60,
  );
  assert.ok(engine.state.ledger.liquid !== before || engine.state.court.founded.lastUpkeepMonthKey);
});

test('Phong Van lists sect rank and scale, including a founded sect', () => {
  const engine = newGame('sect_board');
  const board = engine.getScreen('society.rankings').sections.find((item) => item.heading === 'Bảng tông môn');
  assert.ok(board);
  assert.equal(board.rows.length, 12);
  assert.deepEqual(board.rows.map((row) => row.cells[0]), board.rows.map((_, index) => String(index + 1)));
  assert.ok(board.rows.every((row) => Number(row.cells[2]) > 0));
  assert.ok(board.rows.some((row) => row.isSelf));
  assert.match(board.rows.find((row) => row.isSelf).cells[3], /thành/);

  readyToFound(engine);
  const cityId = engine.state.player.currentCityId;
  engine.executeCommand('politics.court', `found:${cityId}:Thanh Vân Tông`);
  const after = engine.getScreen('society.rankings');
  const sects = after.sections.find((item) => item.heading === 'Bảng tông môn');
  assert.equal(sects.rows.length, 13);
  const mine = sects.rows.find((row) => row.title === 'Thanh Vân Tông');
  assert.ok(mine);
  assert.equal(mine.isSelf, true);
  assert.match(mine.cells[3], /sơn môn/);
  assert.ok(after.metrics.some((item) => item.label === 'Hạng tông'));
  const people = after.sections.find((item) => item.viewMode === 'RankingBoard');
  assert.equal(people.rows.filter((row) => row.isSelf).length, 1);
});
