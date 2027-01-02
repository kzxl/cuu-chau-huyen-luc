import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { renderCultivationHub, renderInventoryHub } from '../src/modules/hubs/self-hubs.js';
import { EQUIP_SLOTS } from '../src/modules/equipment.js';

const game = () => SimEngine.createNew({ campaignId: 'v191-summary', scenarioCode: '184', seed: 4321 });

test('cultivation and inventory expose empty then PoE affix summaries without RNG draws', () => {
  const e = game();
  const state = e.state;
  state.player.equipment = {};
  state.player.workshop = { ...(state.player.workshop || {}), slotAffixes: {} };
  let before = state.rngState;
  let sheet = renderCultivationHub(state).characterSheet;
  let equipment = renderInventoryHub(state).equipment;
  assert.equal(sheet.combatAffixSummary.hasAny, false);
  assert.equal(equipment.combatAffixSummary.hasAny, false);
  assert.equal(state.rngState, before);

  assert.ok(EQUIP_SLOTS.some((slot) => slot.key === 'sword'));
  assert.ok(EQUIP_SLOTS.some((slot) => slot.key === 'ring'));
  state.player.equipment = { sword: 16, ring: 37 };
  state.player.workshop = {
    ...(state.player.workshop || {}),
    slotAffixes: {
      sword: [{ id: 'conv_phys_fire', tier: 5 }, { id: 'extra_void_dmg', tier: 5 }, { id: 'armor_pen_seal', tier: 5 }],
      ring: [{ id: 'iiq_hoarder', tier: 5 }, { id: 'iir_fortune', tier: 5 }, { id: 'blood_leech', tier: 5 }],
    },
  };
  before = state.rngState;
  sheet = renderCultivationHub(state).characterSheet;
  equipment = renderInventoryHub(state).equipment;
  assert.equal(sheet.combatAffixSummary.hasAny, true);
  assert.equal(equipment.combatAffixSummary.hasAny, true);
  const chips = sheet.combatAffixSummary.chips;
  for (const iconCode of ['convert_dmg', 'extra_dmg', 'nemesis_defense', 'loot_hoarder']) assert.ok(chips.some((chip) => chip.iconCode === iconCode));
  assert.ok(chips.some((chip) => chip.labelVi.includes('Vật→Hỏa')));
  assert.ok(chips.some((chip) => chip.labelVi.includes('Hư Không')));
  assert.ok(chips.some((chip) => chip.labelVi.includes('Số lượng')));
  assert.ok(chips.every((chip) => !/quan/i.test(chip.labelVi)));
  assert.equal(state.rngState, before);
});
