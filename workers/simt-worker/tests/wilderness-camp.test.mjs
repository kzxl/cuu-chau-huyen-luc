import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { executeCampCommand, previewCampCommand } from '../src/modules/world/camp.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const base = () => ({ player: { hp: 40, maxHp: 100, fatigue: 60, stress: 30, qi: 2, maxQi: 40, wildSiteCityId: 7 }, clock: { dayIndex: 12 }, social: { retainers: [] }, meta: { saveId: 'camp-test' } });

test('the removed rest button is absent and camp is present', () => {
  assert.doesNotMatch(html, /id="btn-rest"/);
  assert.match(html, /id="btn-camp"/);
});

test('camp is refused inside a city', () => {
  const state = base(); state.player.wildSiteCityId = null;
  assert.match(previewCampCommand(state), /Khách Điếm/);
  assert.throws(() => executeCampCommand(state), (error) => error.code === 'camp.in_city');
});

test('camp restores bounded health and resources over one day', () => {
  const state = base();
  const result = executeCampCommand(state);
  assert.equal(result.daysAdvanced, 1);
  assert.equal(state.player.hp, 65);
  assert.equal(state.player.fatigue, 40);
  assert.equal(state.player.stress, 18);
  assert.equal(state.player.qi, 10);
});

test('ambush is deterministic, never reduces HP to zero, and leaves RNG unchanged', () => {
  const state = base(); state.player.hp = 1; state.rngState = 92837;
  const copy = structuredClone(state);
  const a = executeCampCommand(state); const b = executeCampCommand(copy);
  assert.equal(a.ambushed, b.ambushed);
  assert.equal(state.rngState, 92837);
  assert.ok(state.player.hp >= 1);
});

test('retainers and beasts reduce ambush chance', () => {
  const state = base(); const initial = Number(previewCampCommand(state).match(/khoảng (\d+)%/)[1]);
  state.social.retainers = [{ npcId: 1 }]; state.player.beasts = { deployed: true };
  const protectedChance = Number(previewCampCommand(state).match(/khoảng (\d+)%/)[1]);
  assert.ok(protectedChance < initial);
});