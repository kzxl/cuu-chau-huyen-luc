import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFile(path.join(root, file), 'utf8');

test('parchment renderer uses DOM APIs and exposes the section contract', async () => {
  const js = await read('public/js/parchment-dossier.js');
  assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML)\b/);
  assert.match(js, /export function renderParchmentDossierSection\(sec, items, sIdx\)/);
  assert.match(js, /dataset\.sectionIndex\s*=\s*String\(sIdx\)/);
  assert.match(js, /from '\.\/dom-utils\.js'/);
  assert.doesNotMatch(js, /screen-renderer\.js/);
  assert.match(js, /const btn = renderer\.createLocateBtn\(row\);\s*if \(btn\) host\.appendChild\(btn\);/);
  assert.doesNotMatch(js, /createLocateBtn\(row\.focusCityId\)/);
});

test('parchment styles use tokens and accessible motion and controls', async () => {
  const css = await read('public/styles/parchment-dossier.css');
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(css, /999px/i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /font-family:\s*var\(--font-display\)/);
});

test('world and letters views expose additive dossier modes', async () => {
  const espionage = await read('src/modules/world-sim/espionage-screen.js');
  const social = await read('src/modules/hubs/social-hubs.js');
  for (const heading of ['Đại Kiếp & Nhân Quả', 'Thiên Cơ & Dị Tượng', 'Tông Môn Tranh Linh Mạch']) {
    const section = espionage.slice(espionage.indexOf(heading), espionage.indexOf(heading) + 350);
    assert.match(section, /viewMode:\s*'OmenScroll'/);
    assert.match(section, /section\('[^']+',\s*\[/);
  }
  assert.match(espionage, /'Truyền Âm Phù'[\s\S]{0,220}viewMode:\s*'SpySealGrid'/);
  assert.match(espionage, /'Đại Kiếp & Nhân Quả'[\s\S]{0,300}isHiddenWhenEmpty:\s*true/);
  assert.match(espionage, /'Tông Môn Tranh Linh Mạch'[\s\S]{0,250}isHiddenWhenEmpty:\s*true/);
  assert.match(social, /\{ \.\.\.proposalsSec,[^\n]*viewMode:\s*'SealedLetters'/);
  assert.match(social, /heading: 'Hộp thư cố nhân',[^\n]*viewMode:\s*'SealedLetters'/);
});

test('companion active actions add deterministic bond experience', async () => {
  const social = await read('src/modules/hubs/social-hubs.js');
  assert.match(social, /bond\.dualCount = \(Number\(bond\.dualCount\) \|\| 0\) \+ 1;[\s\S]{0,100}bond\.bondXp = \(Number\(bond\.bondXp\) \|\| 0\) \+ 30/);
  assert.match(social, /bond\.bondXp = \(Number\(bond\.bondXp\) \|\| 0\) \+ 15/);
  assert.match(social, /bond\.bondXp = \(Number\(bond\.bondXp\) \|\| 0\) \+ 25/);
  assert.match(social, /const \{ bond \} = requireLiveBond\(state, hero\);[\s\S]{0,260}limit\.markUsed\(\);[\s\S]{0,80}bond\.bondXp = \(Number\(bond\.bondXp\) \|\| 0\) \+ 5/);
});
