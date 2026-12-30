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

test('Espionage screen uses cultivation merchant-war wording and keeps sabotage_rival', () => {
  const engine = newGame('ui_wording_esp');
  const screen = engine.getScreen('society.espionage');
  const json = JSON.stringify(screen);

  assert.equal(json.includes('Phá thương lộ'), false, json);
  assert.equal(json.includes('Pha thuong lo'), false, json);
  assert.equal(json.includes('Thương Thủ Đối Địch'), false, json);
  assert.equal(json.includes('Thuong Thu Doi Dich'), false, json);
  assert.match(json, /Thương Hội Tranh Linh Lộ/);

  const commands = collectCommands(screen);
  const sabotage = commands.filter((command) => String(command.id || '').startsWith('sabotage_rival:'));
  assert.ok(sabotage.length > 0, 'New game espionage screen should offer sabotage_rival.');
  for (const command of sabotage) {
    assert.match(String(command.id), /^sabotage_rival:/);
    assert.equal(command.label, 'Cắt linh lộ');
  }

  const rivalId = String(sabotage[0].id).slice('sabotage_rival:'.length);
  const preview = engine.previewCommand('society.espionage', `sabotage_rival:${rivalId}`, 1);
  assert.equal(String(preview).includes('Phá thương lộ'), false, preview);
  assert.match(String(preview), /Cắt linh lộ/);
});
