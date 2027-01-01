import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recipeScrollBagRows } from '../src/modules/recipe-scrolls.js';

const root = new URL('../src/modules/', import.meta.url);

{
  const selfHubs = await readFile(new URL('hubs/self-hubs.js', root), 'utf8');
  assert.match(selfHubs, /recipeScrollBagRows\(state\)/);
  assert.match(selfHubs, /key: 'scroll', label: 'Đồ phổ'/);
  assert.match(selfHubs, /label: 'Lĩnh ngộ', kind: 'Primary'/);

  const state = { player: { currentCityId: 1 }, bag: { 1: { 1001: 2 } } };
  const rows = recipeScrollBagRows(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cells[1], '×2');
  assert.equal(rows[0].tags.includes('recipe_scroll'), true);
}

{
  const tradeHubs = await readFile(new URL('hubs/trade-hubs.js', root), 'utf8');
  assert.match(tradeHubs, /label: 'Đồ phổ', value: `\$\{scrollCount\} quyển`/);
  assert.doesNotMatch(tradeHubs, /⚠/);
}

{
  const foundedSect = await readFile(new URL('social/founded-sect.js', root), 'utf8');
  const contribution = foundedSect.slice(foundedSect.indexOf('export function contributeSection'), foundedSect.indexOf('export function recruitSection'));
  assert.match(contribution, /if \(!item\) return \[\];/);
  assert.doesNotMatch(contribution, /Vật phẩm 1001/);
}
