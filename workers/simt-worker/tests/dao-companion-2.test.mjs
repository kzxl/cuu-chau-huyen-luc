import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { composeCompanionLetter } from '../src/modules/companion/letters.js';
import { dualCultivateWithCompanion } from '../src/modules/companion/actions.js';
const root = path.resolve(import.meta.dirname, '..');
test('composeCompanionLetter is deterministic and preserves RNG state', () => {
 const state = { rngState: 123456, companions: { bonds: [{ npcId: 'npc-1' }] } };
 const before = structuredClone(state);
 assert.deepEqual(composeCompanionLetter(state, 'npc-1'), composeCompanionLetter(state, 'npc-1'));
 assert.deepEqual(state, before);
});
test('companion banners and locale key groups exist', () => {
 for (const name of ['farewell','moon','rain','bamboo','storm']) assert.ok(fs.existsSync(path.join(root,'public/assets/scenes/dao-companion',`letter-${name}.webp`)), name);
 const files = ['vi','en','zh'].map((lang)=>fs.readFileSync(path.join(root,'src/locales',lang,'messages.js'),'utf8'));
 for (const key of ['daoProfile:','npc: { mem:','life: { heading:','companion: { letter:']) for(const text of files) assert.ok(text.includes(key),key);
});
test('dual cultivation grants canonical integer cultivation EXP', () => {
 const state = {
  clock: { dayIndex: 100 },
  player: { currentCityId: 1 },
  cultivation: { realmTier: 0, cultivationExp: 10, heartDemon: 20 },
  worldSim: { npcLocations: { 1: 1 }, lineage: { bonds: { 1: {} } } },
 };
 const result = dualCultivateWithCompanion(state, 1);
 assert.deepEqual(result, { daysAdvanced: 30, exp: 15 * 30 / 360 * 1.3 });
 assert.equal(state.cultivation.cultivationExp, 12);
 assert.equal(Object.hasOwn(state.cultivation, 'exp'), false);
});
test('dual cultivation clears one scarred meridian slot and reports it', () => {
 const state = {
  clock: { dayIndex: 100 },
  player: { currentCityId: 1, qiCircuit: { lanes: { doc: [{ nodeId: 'amp_pierce', scarred: true, scarSource: 'breakthrough_fail' }] } } },
  cultivation: { realmTier: 0, cultivationExp: 10, heartDemon: 20 },
  worldSim: { npcLocations: { 1: 1 }, lineage: { bonds: { 1: {} } } },
 };
 const result = dualCultivateWithCompanion(state, 1);
 assert.deepEqual(result, {
  daysAdvanced: 30,
  exp: 15 * 30 / 360 * 1.3,
  clearedScar: { lane: 'doc', slotIndex: 0, nodeId: 'amp_pierce' },
 });
 assert.equal(state.player.qiCircuit.lanes.doc[0].scarred, false);
 assert.equal(state.player.qiCircuit.lanes.doc[0].scarSource, '');
});
