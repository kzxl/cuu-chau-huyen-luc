import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAX_POINTERS, collectMapEvents } from '../public/js/map-events.js';

const INSPECTOR_PATH = fileURLToPath(new URL('../public/js/city-inspector.js', import.meta.url));

const baseScene = (signals) => ({
  cities: [
    { id: 1, nameVi: 'Thanh Vân' },
    { id: 2, nameVi: 'Lạc Nhật' },
    { id: 3, nameVi: 'Vọng Hải' },
  ],
  gates: [],
  signals,
});

test('Quest UI: quest clues become violet map pointers with the act in the title', () => {
  const scene = baseScene({
    questClues: [
      { cityId: 2, act: 2, totalActs: 3, label: 'Bia đá cổ' },
      { cityId: null, act: 1, totalActs: 3, label: 'Không nơi chốn' },
      { act: 1, totalActs: 3, label: 'Thiếu cityId' },
    ],
  });
  const events = collectMapEvents(scene);
  assert.equal(events.length, 1);
  assert.deepEqual(
    { cityId: events[0].cityId, tone: events[0].tone, placeVi: events[0].placeVi },
    { cityId: 2, tone: 'violet', placeVi: 'Lạc Nhật' },
  );
  assert.equal(events[0].title, 'Cổ tích (Hồi 2/3): Bia đá cổ');
});

test('Quest UI: a clue at a city that already has a more pressing event is deduplicated', () => {
  const scene = baseScene({
    calamity: { cityId: 1, titleVi: 'Đại Kiếp thử' },
    leads: [{ cityId: 3, titleVi: 'Vết chân lạ' }],
    questClues: [
      { cityId: 1, act: 1, totalActs: 2, label: 'Trùng với Đại Kiếp' },
      { cityId: 3, act: 1, totalActs: 2, label: 'Trùng với dấu vết' },
      { cityId: 2, act: 1, totalActs: 2, label: 'Riêng một nơi' },
      { cityId: 2, act: 2, totalActs: 2, label: 'Trùng chính nó' },
    ],
  });
  const events = collectMapEvents(scene);
  const byCity = events.filter((e) => e.gateId == null).map((e) => e.cityId);
  assert.equal(new Set(byCity).size, byCity.length, 'one pointer per place');
  assert.equal(events.find((e) => e.cityId === 1).title, 'Đại Kiếp thử');
  assert.equal(events.find((e) => e.cityId === 3).tone, 'gold');
  assert.equal(events.find((e) => e.cityId === 2).title, 'Cổ tích (Hồi 1/2): Riêng một nơi');
  assert.ok(MAX_POINTERS >= 1);
});

test('Quest UI: missing or empty quest clues leave the map events untouched', () => {
  const signals = { leads: [{ cityId: 3, titleVi: 'Vết chân lạ' }] };
  const without = collectMapEvents(baseScene({ ...signals }));
  const empty = collectMapEvents(baseScene({ ...signals, questClues: [] }));
  assert.deepEqual(empty, without);
  assert.ok(without.every((e) => e.tone !== 'violet'));
  assert.deepEqual(collectMapEvents(baseScene(undefined)), []);
});

test('Quest UI: city inspector parses and wires the quest chain study command for clues here', () => {
  const check = spawnSync(process.execPath, ['--check', INSPECTOR_PATH], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  const source = readFileSync(INSPECTOR_PATH, 'utf8');
  assert.match(source, /for \(const clue of sig\.questClues \|\| \[\]\)/);
  assert.match(source, /if \(isAt\(clue\)\)/);
  assert.match(source, /Khảo cứu cổ tích \(Hồi \$\{clue\.act\}\/\$\{clue\.totalActs\}\): \$\{clue\.label\}/);
  assert.match(source, /command: isHere \? `quest_chain:resolve:\$\{clue\.cityId\}:study` : null/);
  assert.match(source, /else if \(row\.command\) run = \(\) => map\.onMysticAction\?\.\(row\.command\)/);
});
