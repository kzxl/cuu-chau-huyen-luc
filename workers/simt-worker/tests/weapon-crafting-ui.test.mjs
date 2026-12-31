import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { NAMED_BLUEPRINTS } from '../src/modules/workshop-evolution.js';
import { ensureSlotProvenance, registerCraftedProvenance } from '../src/modules/gear-provenance.js';

const fresh = (id) => SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed: 90210 });
const localBag = (state) => (state.bag[state.player.currentCityId] ??= {});

test('inventory offers pearl and belt socket commands alongside already worn sword and armor', () => {
  const e = fresh('wave2b-sockets');
  e.state.player.equipment.sword = 16;
  e.state.player.equipment.armor = 17;
  e.state.player.equipment.pearl = 9;
  e.state.player.equipment.belt = 38;
  localBag(e.state)[44] = 1;
  localBag(e.state)[42] = 1;
  const rows = e.getScreen('self.inventory').sections.flatMap((section) => section.rows || []);
  const ids = rows.flatMap((row) => row.commands || []).map((command) => command.id);
  assert.ok(ids.includes('socket:pearl:44'));
  assert.ok(ids.includes('socket:belt:42'));
});

test('inventory equipped slots expose LOT, master seal, legend tier, kills and deeds', () => {
  const e = fresh('wave2b-provenance');
  e.state.player.equipment.sword = 16;
  registerCraftedProvenance(e.state, { itemId: 16, qualityCode: 'masterwork', masterSeal: true, makerName: 'Thợ Rèn' });
  const record = ensureSlotProvenance(e.state, 'sword', 16);
  record.customName = 'Thiên Quang';
  record.fameScore = 90;
  record.killCount = 7;
  record.history.push({ text: 'Trảm yêu nơi cổ đạo' });
  record.legendTierName = 'Thần Binh';
  const slot = e.getScreen('self.inventory').equipment.slots.find((entry) => entry.key === 'sword');
  assert.equal(slot.provenance.lotCode, record.lotCode);
  assert.equal(slot.provenance.masterSeal, true);
  assert.equal(slot.provenance.legendTierName, 'Thần Binh');
  assert.equal(slot.provenance.killCount, 7);
  assert.match(slot.provenance.history.at(-1).text, /Trảm yêu/);
});

test('crafts unlocks a named blueprint after three evolution crafts and preserves six category chips', () => {
  const e = fresh('wave2b-blueprint');
  const bp = NAMED_BLUEPRINTS.crimson_sky_blade;
  e.state.player.equipment[bp.slot] = 16;
  e.state.player.craftEvo = { essences: { ...bp.essences }, deconstructedCount: 2, transmutedCount: 1, slotBlueprints: {}, slotUses: {}, slotForks: {}, appraisals: {} };
  const screen = e.getScreen('trade.crafts');
  const rows = screen.sections.flatMap((section) => section.rows || []);
  assert.ok(rows.some((row) => row.commands?.some((command) => command.id === `craft_evo:forge_bp:${bp.code}`)));
  assert.equal(screen.filterChips.filter((chip) => chip.key !== 'all').length, 6);
});

test('crafts and chronicle include the renowned weapon catalogue', () => {
  const e = fresh('wave2b-legends');
  e.state.player.equipment.sword = 16;
  registerCraftedProvenance(e.state, { itemId: 16, slotKey: 'sword', qualityCode: 'masterwork', masterSeal: true, creatorName: 'Thợ Rèn', fameScore: 120, killCount: 8 });
  const hasCatalogue = (screen) => screen.sections.some((section) => section.heading === 'Thần Binh Phổ · Vũ Khí Lưu Danh');
  assert.equal(hasCatalogue(e.getScreen('trade.crafts')), true);
  assert.equal(hasCatalogue(e.getScreen('world.chronicle')), true);
});

test('renderer displays provenance and sends unsocket through the normal command handler', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');
  assert.match(source, /slot\.provenance/);
  assert.match(source, /masterSealLabel/);
  assert.match(source, /legendTierName/);
  assert.match(source, /history/);
  assert.match(source, /rem\.addEventListener\('click', \(\) => this\.triggerCommand\(gem\.command\)\)/);
  assert.doesNotMatch(source, /unsocket:[^\n]{0,100}executeCommand/);
});
