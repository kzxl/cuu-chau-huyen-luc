import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState, SimError } from '../src/core/state.js';
import { previewAscensionCommand, executeAscensionCommand, renderAscensionSection } from '../src/modules/ascension-endgame.js';
import { previewSectExpansionCommand, executeSectExpansionCommand } from '../src/modules/sect-expansion.js';
import { previewMaritimeCommand, executeMaritimeCommand, getShipProfile, listMaritimeContracts, renderMaritimeSection } from '../src/modules/maritime-trade.js';
import { buildPassiveSkillsOverview } from '../src/modules/passive-skills-overview.js';
import { previewItemAppraisalCommand, executeItemAppraisalCommand, getItemAppraisalView } from '../src/modules/item-appraisal.js';

const starter = () => createCampaignState({ campaignId: 'preview-safety-v17', seed: 17, startCityId: 1 });

test('all command previews remain descriptive when requirements are unmet', () => {
  const state = starter();
  const commands = [
    [previewAscensionCommand, 'ascend:attune'],
    [previewSectExpansionCommand, 'sect_exp:collect_branches'],
    [previewSectExpansionCommand, 'sect_exp:tourney_enter'],
    [previewMaritimeCommand, 'maritime:upgrade_ship'],
    [previewMaritimeCommand, 'maritime:deliver'],
    [previewMaritimeCommand, 'maritime:abandon'],
    [previewItemAppraisalCommand, 'item_appraise:inspect:999999'],
  ];
  for (const [preview, id] of commands) {
    const text = preview(state, id);
    assert.equal(typeof text, 'string', id);
    assert.ok(text.trim().length > 0, id);
  }
});

test('read-only projections preserve engine RNG state and accept null state', () => {
  const state = starter();
  const before = state.rngState;
  buildPassiveSkillsOverview(null);
  buildPassiveSkillsOverview(state);
  getShipProfile(state);
  listMaritimeContracts(state);
  renderMaritimeSection(state);
  renderAscensionSection(state);
  getItemAppraisalView(state, 1);
  assert.equal(state.rngState, before);
});

test('invalid execute IDs fail cleanly without TypeError', () => {
  const state = starter();
  for (const run of [
    () => executeAscensionCommand(state, null),
    () => executeSectExpansionCommand(state, null),
    () => executeMaritimeCommand(state, null),
  ]) assert.throws(run, (error) => error instanceof SimError && error.message.trim().length > 0);
  const appraisal = executeItemAppraisalCommand(state, 'item_appraise:self:bad');
  assert.equal(appraisal.ok, false);
  assert.equal(typeof appraisal.message, 'string');
  assert.ok(appraisal.message.trim().length > 0);
});
