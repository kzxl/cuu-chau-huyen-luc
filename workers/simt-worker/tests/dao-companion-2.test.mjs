import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { composeCompanionLetter } from '../src/modules/companion/letters.js';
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
