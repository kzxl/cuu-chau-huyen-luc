import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';

const newGame = (id) => SimEngine.createNew({ campaignId: id, name: 'Thử', scenarioCode: '184', seed: 7 });
const section = (screen, heading) => screen.sections.find((sec) => sec.heading === heading);

test('Sect: elements read in Vietnamese, own sect is marked, and promotion waits for its terms', () => {
  const e = newGame('one_place_court');
  const court = e.getScreen('politics.court');
  assert.doesNotMatch(JSON.stringify(section(court, 'Tông môn bát hoang').rows.map((r) => r.cells)), /gold|azure|jade|crimson|violet/);
  const sects = section(court, 'Tông môn bát hoang').rows;
  assert.equal(sects[0].flag.text, 'Đang theo');
  assert.equal(sects[0].commands.length, 0);
  assert.ok(sects.slice(1).every((r) => r.isMore && r.commands.length === 1));

  const ranks = section(court, 'Phẩm trật');
  assert.ok(ranks.rows.every((r) => r.isMore && r.commands.length === 0));
  assert.match(ranks.ladder.note, /Thiếu .*công/);
  assert.deepEqual(ranks.ladder.needs.map((n) => n.label), ['Danh tiếng', 'Công đức']);
  assert.equal(court.commands.some((c) => c.id.startsWith('promote:')), false);

  Object.assign(e.state.player, { fame: 99999 });
  e.state.court.merit = 99999;
  e.state.cultivation.realmTier = 5;
  const ready = section(e.getScreen('politics.court'), 'Phẩm trật').rows.find((r) => !r.isMore);
  assert.equal(ready.flag.text, 'Đủ điều kiện');
  assert.match(ready.commands[0].id, /^promote:/);
});

test('Arena: each row tells its odds and greys out what is beyond the player', () => {
  const e = newGame('one_place_arena');
  const rows = e.getScreen('military.arena').sections.filter((s) => /^(Lệnh truy nã|Yêu Vương)/.test(s.heading)).flatMap((s) => s.rows);
  assert.ok(rows.length > 3);
  for (const r of rows) {
    const pct = Number(/~(\d+)%/.exec(r.flag.text)[1]);
    assert.equal(r.flag.text.startsWith('Quá sức'), pct < 20);
    // Only a foe in this city can be fought; the others point to where they are.
    assert.equal(r.commands.length === 0, Boolean(r.focusCityId));
    if (r.commands.length === 0) continue;
    const quick = r.commands.filter((c) => c.isQuick);
    assert.equal(quick.length, 1);
    assert.equal(quick[0].kind, pct < 20 ? 'Secondary' : 'Primary');
  }
});

test('Fate perks: one button only when the points are there', () => {
  const e = newGame('one_place_destiny');
  const wheel = () => e.getScreen('self.cultivation').sections.find((s) => s.viewMode === 'DestinyWheel');
  e.state.player.destinyPoints = 1;
  assert.equal(wheel().points, 1);
  assert.deepEqual(wheel().rows.map((r) => r.commands.length), wheel().rows.map((r) => Number(r.cost <= 1)));
  assert.equal(e.executeCommand('self.cultivation', 'unlock:metal_root').ok, true);
  const metal = wheel().rows.find((r) => r.perkCode === 'metal_root');
  assert.deepEqual([metal.isLit, metal.commands.length, metal.flag.text], [true, 0, 'Đã khai']);
});

test('Bazaar gives one line of advice and a buy-one button for what the player can pay', () => {
  const e = newGame('one_place_bazaar');
  const bazaar = e.getScreen('trade.bazaar');
  assert.deepEqual(bazaar.alerts, []);
  assert.ok(bazaar.recommendation);
  const buys = bazaar.sections[0].rows.flatMap((r) => r.commands).filter((c) => c.id.startsWith('buy:'));
  assert.ok(buys.some((c) => c.isQuick && c.quickLabel === 'Mua 1'));
  e.state.ledger.liquid = 0;
  assert.ok(e.getScreen('trade.bazaar').sections[0].rows.flatMap((r) => r.commands).every((c) => !c.isQuick || c.id.startsWith('haggle:')));
});

test('Ranking opens on the top ten and the people around the player', () => {
  const board = newGame('one_place_rank').getScreen('world.chronicle').sections.find((s) => s.viewMode === 'RankingBoard');
  const shown = board.rows.filter((r) => !r.isMore);
  const self = board.rows.find((r) => r.isSelf);
  assert.ok(shown.includes(self));
  assert.ok(shown.length <= 15);
  assert.match(board.lead, /^Ngươi (đứng hạng \d+|đang đứng đầu)/);
});

test('Omens drop empty sections, and leisure lives only in the journal', () => {
  const e = newGame('one_place_omens');
  e.state.worldSim.wars = [];
  const omens = e.getScreen('society.espionage');
  assert.doesNotMatch(JSON.stringify(omens), /Chưa có tranh đoạt|Kiếp vân chưa tụ/);
  assert.equal(section(omens, 'Tông Môn Tranh Linh Mạch').isHiddenWhenEmpty, true);
  assert.doesNotMatch(JSON.stringify(e.getScreen('trade.estate')), /leisure:/);
  assert.match(JSON.stringify(e.getScreen('self.journal')), /leisure:fish/);
});
