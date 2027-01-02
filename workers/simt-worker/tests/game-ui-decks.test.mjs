import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFile(path.join(root, file), 'utf8');

test('game UI deck renderer uses safe DOM APIs and exposes the section contract', async () => {
  const js = await read('public/js/game-ui-decks.js');
  assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
  assert.match(js, /export function renderGameUiDeckSection\(sec, items, sIdx\)/);
  assert.match(js, /dataset\.sectionIndex\s*=\s*String\(sIdx\)/);
  assert.deepEqual([...js.matchAll(/^import\s+(.+?)\s+from\s+'([^']+)'\s*;?$/gm)].map((match) => [match[1], match[2]]), [['{ el, creatureArt }', './dom-utils.js']]);
  assert.doesNotMatch(js, /screen-renderer\.js/);
  assert.match(js, /creatureArt/);
  assert.match(js, /const btn = renderer\.createLocateBtn\(row\);\s*if \(btn\) host\.appendChild\(btn\);/);
  assert.doesNotMatch(js, /createLocateBtn\(row\.focusCityId\)/);
});

test('game UI deck styles use tokens and accessible motion and controls', async () => {
  const css = await read('public/styles/game-ui-decks.css');
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(css, /999px/i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /font-family:\s*var\(--font-display\)/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums/);
});

test('arena, chronicle, and journal sections expose additive deck modes', async () => {
  const combat = await read('src/modules/character/combat.js');
  const chronicle = await read('src/modules/hubs/chronicle-hub.js');
  const self = await read('src/modules/hubs/self-hubs.js');

  assert.match(combat, /section\('Yêu Vương các phương',\s*\['Yêu', 'Cảnh', 'Hiểm', 'Trấn tại', 'Sổ'\],\s*rows\),\s*viewMode:\s*'BountyBoard'/);
  assert.match(combat, /export function renderArenaScreen\(state\)/);
  assert.match(chronicle, /heading: `Du ngoạn ký · Kỳ quan thiên hạ[\s\S]{0,220}viewMode:\s*'CollectionAlbum'/);
  assert.match(chronicle, /section\(`Dị vật đã giữ[\s\S]{0,130}\['Dị vật', 'Đại lục', 'Nguồn'\][\s\S]{0,50}isHiddenWhenEmpty:\s*true,\s*viewMode:\s*'CollectionAlbum'/);
  assert.match(chronicle, /rows: rows\.map\(\(row\) => \(\{ \.\.\.row, tags: \['lore'\] \}\)\)/);
  const chronicleHub = chronicle.slice(chronicle.indexOf('export function renderChronicleHub'));
  assert.match(chronicleHub, /\.\.\.lore\.sections/);
  assert.match(chronicleHub, /wonders\.section/);
  const journal = self.slice(self.indexOf('export function renderJournalHub'));
  const starterStart = journal.indexOf('heading: `Đạo Lộ Tân Thủ');
  const starterEnd = journal.indexOf('\n    : []', starterStart);
  assert.notEqual(starterStart, -1);
  assert.match(journal.slice(starterStart, starterEnd), /viewMode:\s*'QuestScroll'/);
  assert.match(journal, /heading: 'Nhân quả đang ấp ủ'[\s\S]{0,220}isHiddenWhenEmpty:\s*true,[\s\S]{0,60}viewMode:\s*'QuestScroll'/);
  assert.match(journal, /heading: 'Đạo đồ'[\s\S]{0,180}viewMode:\s*'QuestScroll'/);
  assert.match(journal, /columns: \['Bước', 'Việc cần làm', 'Trạng thái'\]/);
  assert.match(journal, /columns: \['Loại', 'Duyên do', 'Kỳ hạn', 'Biến động'\]/);
  assert.match(journal, /columns: \['Đạo đồ', 'Mục tiêu'\]/);
});
