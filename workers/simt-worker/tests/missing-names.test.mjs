/** Paths that once called a function their file never imported. Each only ran on a rare roll or a rare state. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { MYSTIC_REALMS } from '../src/core/world-data.js';
import { COURT_OFFICES } from '../src/modules/character-data.js';
import { roadEncounter } from '../src/modules/world/travel.js';

function newGame() {
  return SimEngine.createNew({ campaignId: 'missing-names', name: 'Lâm Trần', scenarioCode: '184', seed: 77 });
}

test('An office holder can pass the first day of a month and is paid', () => {
  const engine = newGame();
  const paidOffice = COURT_OFFICES.find((office) => office.monthlyStipend > 0);
  engine.rest();
  engine.state.court.officeRank = paidOffice.rank;
  const res = engine.advanceDays(30);
  assert.equal(res.ok, true, res.message);
  assert.ok(engine.state.ledger.entries.some((e) => e.journalCode === 'court.stipend'));
});

test('A traveller who meets a spirit light gains qi', () => {
  const engine = newGame();
  const seen = new Set();
  for (let i = 0; i < 300; i += 1) {
    engine.state.cultivation.spiritQi = 0;
    seen.add(roadEncounter(engine.state, 'caravan', 1, 2).startsWith('Linh quang'));
  }
  assert.deepEqual([...seen].sort(), [false, true]);
});

test('A realm above your cultivation is refused with its name, not a crash', () => {
  const engine = newGame();
  const realm = MYSTIC_REALMS.find((r) => r.minRealmTier > 0);
  for (const verb of ['explore', 'meditate']) {
    const res = engine.executeCommand('world.map', `mystic:${verb}:${realm.id}`);
    assert.equal(res.ok, false);
    assert.match(res.message, /cảnh giới|tu sĩ/);
  }
});

test('app.js hands the dialogs exactly the helpers they ask for', async () => {
  const [app, modals] = await Promise.all(['app.js', 'app-modals.js']
    .map((name) => readFile(new URL(`../public/js/${name}`, import.meta.url), 'utf8')));
  const wanted = modals.match(/const \{([^}]+)\} = ctx;/)[1].match(/\w+/g);
  const given = app.slice(app.indexOf('...createAppModals({'), app.indexOf('downloadJsonFile,\n  };'.replace('\n', app.includes('\r\n') ? '\r\n' : '\n')));
  for (const name of wanted) assert.match(given, new RegExp(`\\b${name}\\b`), name);
  assert.doesNotMatch(modals, /\bchatAbort\b/);
});
