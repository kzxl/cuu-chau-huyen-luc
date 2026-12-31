import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';

function newGame(id = 'ui_wording') {
  return SimEngine.createNew({ campaignId: id, name: 'Lữ Khách', scenarioCode: '184', seed: 1840502 });
}

function collectCommands(screen) {
  const commands = [...(screen.commands || [])];
  for (const section of screen.sections || []) {
    for (const row of section.rows || []) {
      commands.push(...(row.commands || []));
    }
  }
  return commands;
}

function playerFacingCells(screen) {
  const cells = [];
  for (const section of screen.sections || []) {
    for (const column of section.columns || []) cells.push(String(column));
    for (const row of section.rows || []) {
      for (const cell of row.cells || []) cells.push(String(cell));
    }
  }
  for (const metric of screen.metrics || []) {
    cells.push(String(metric.label ?? ''), String(metric.value ?? ''), String(metric.hint ?? ''));
  }
  return cells;
}

test('Journal JSON for a new game uses Vietnamese season and category labels', () => {
  const engine = newGame();
  const journal = engine.getScreen('self.journal');
  const json = JSON.stringify(journal);

  assert.equal(json.includes('summer'), false, json);
  assert.equal(json.includes('"grain"'), false, json);

  const bag = (journal.sections || []).find((section) => section.heading === 'Trong túi tại thành này');
  assert.ok(bag, 'Journal should include the city bag section from the hub.');
  const categoryIndex = (bag.columns || []).indexOf('Loại');
  assert.ok(categoryIndex >= 0, 'Bag section should expose a category column.');
  for (const row of bag.rows || []) {
    const category = String(row.cells?.[categoryIndex] ?? '');
    assert.notEqual(category, 'grain');
    assert.notEqual(category.toLowerCase(), 'grain');
  }
  assert.ok(playerFacingCells(journal).every((cell) => cell !== 'grain' && cell !== 'summer'));

  const season = (journal.metrics || []).find((metric) => metric.label === 'Mùa');
  assert.ok(season, 'Journal should show the current season.');
  assert.equal(season.value, 'Hạ');
  assert.equal(season.hint, 'Hạ');
  assert.ok(bag.rows.some((row) => row.cells.includes('Linh mễ')), 'Starting grain should display as Linh mễ.');
});

test('Rival merchant guilds live in Phường Thị, and old commands from the omen screen still work', () => {
  const engine = newGame('ui_wording_esp');
  const bazaar = engine.getScreen('trade.bazaar');
  const rivals = bazaar.sections.find((section) => section.heading === 'Thương Hội Tranh Linh Lộ');
  assert.ok(rivals, 'Phường Thị should list rival merchant guilds.');
  assert.equal(JSON.stringify(engine.getScreen('society.espionage')).includes('sabotage_rival'), false);

  const sabotage = collectCommands({ sections: [rivals] });
  assert.equal(sabotage.length, rivals.rows.length);
  for (const command of sabotage) {
    assert.match(String(command.id), /^sabotage_rival:/);
    assert.equal(command.label, 'Cắt linh lộ');
  }
  engine.state.ledger.liquid = 5000;
  for (const screenId of ['trade.bazaar', 'society.espionage']) {
    assert.match(String(engine.previewCommand(screenId, sabotage[0].id, 1)), /Cắt linh lộ/);
    assert.equal(engine.executeCommand(screenId, sabotage[0].id, 1).ok, true);
  }
});

test('A level 2 talisman halves the sabotage cost in the label, the preview, and the charge', () => {
  const engine = newGame('ui_wording_sabotage_cost');
  const world = engine.state.worldSim;
  const rival = world.rivals[0];
  const costOf = () => {
    const command = collectCommands(engine.getScreen('trade.bazaar')).find((c) => c.id === `sabotage_rival:${rival.id}`);
    return Number.parseInt(command.cost, 10);
  };
  const full = costOf();
  world.spies[rival.cityId] = { level: 2, placedDay: 0 };
  const half = costOf();
  assert.equal(half, Math.round(full / 2));
  assert.ok(String(engine.previewCommand('trade.bazaar', `sabotage_rival:${rival.id}`, 1)).includes(`${half} linh thạch`));
  engine.state.ledger.liquid = 5000;
  const result = engine.executeCommand('trade.bazaar', `sabotage_rival:${rival.id}`, 1);
  assert.ok(JSON.stringify(result).includes(`Phí ${half} linh thạch`));
});

test('The omen screen speaks of sects and omens, not armies', () => {
  const engine = newGame('ui_wording_omen');
  const today = engine.state.clock.dayIndex;
  engine.state.worldSim.wars = [{ id: 1, attackerId: 4, defenderId: 6, fromCityId: 1, targetCityId: 2, startDay: today, resolveDay: today + 12, strength: 60 }];
  engine.state.ledger.liquid = 5000;
  assert.equal(engine.executeCommand('society.espionage', 'buy_rumor', 3).ok, true);
  assert.equal(engine.executeCommand('society.espionage', 'aid_war:1', 1).ok, true);
  const screen = engine.getScreen('society.espionage');
  assert.deepEqual(screen.sections.map((section) => section.heading), [
    'Đại Kiếp & Nhân Quả', 'Thiên Cơ & Dị Tượng', 'Tông Môn Tranh Linh Mạch', 'Truyền Âm Phù',
  ]);
  assert.equal(screen.sections[2].rows[0].title, 'Thục Sơn Kiếm Tông tranh linh mạch với Tây Hoang Huyết Sát Môn');
  assert.doesNotMatch(JSON.stringify([screen, engine.state.worldSim.rumors]), /chiến sự|mặt trận|quân nhu|quân kỳ|mật thám|tiếp tế|tình báo|cơ mật/i);
});
