import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SimEngine } from '../src/modules/engine.js';
import { ensureArtifactState } from '../src/modules/artifact-abode-wards.js';
import {
  ensureWorkshopState,
  imprintArtifactAffix,
  reforgeArtifactAffix,
  temperNatalSpirit,
} from '../src/modules/crafting-workshop.js';
import { getSlotProvenance } from '../src/modules/gear-provenance.js';
import { socketItemIntoSlot, unsocketFromSlot } from '../src/modules/talisman-socketing.js';

test('workshop and socketing upgrades populate the equipped gear upgrade log', () => {
  const engine = SimEngine.createNew({ campaignId: 'upgrade_hooks', name: 'Hàn Lập', scenarioCode: '184', seed: 6021 });
  const { state } = engine;
  state.ledger.liquid = 20000;
  state.cultivation.spiritQi = 1000;
  const cityId = state.player.currentCityId;
  state.bag[cityId] ??= {};
  state.bag[cityId][16] = (Number(state.bag[cityId][16]) || 0) + 1;
  assert.equal(engine.executeCommand('self.inventory', 'equip:16').ok, true);

  const artifacts = ensureArtifactState(state);
  artifacts.grades.sword = 1;
  artifacts.natalSlot = 'sword';
  const workshop = ensureWorkshopState(state);
  workshop.artifactEssence = 100;

  imprintArtifactAffix(state, 'sword');
  reforgeArtifactAffix(state, 'sword', 0);
  temperNatalSpirit(state, 'sword');

  state.bag[cityId][39] = 1;
  assert.equal(socketItemIntoSlot(state, 'sword', 39).activatedRuneword, null);
  unsocketFromSlot(state, 'sword', 0);

  const log = getSlotProvenance(state, 'sword').upgradeLog;
  assert.deepEqual(log.map((entry) => entry.kind), ['imprint', 'reforge', 'temper_spirit', 'socket', 'unsocket']);
  assert.match(log[0].text, /^Khắc Khí Văn: /);
  assert.match(log[1].text, /^Tẩy Khí Văn: .+ → /);
  assert.equal(log[2].text, 'Ôn dưỡng Khí Linh (cấp 1)');
  assert.equal(log[3].text, 'Khảm phù: Ly Hỏa Phù Ấn');
  assert.equal(log[4].text, 'Tháo phù: Ly Hỏa Phù Ấn');
});

test('crafting workshop uses the Grade 1 label Linh Khí', () => {
  const source = readFileSync(new URL('../src/modules/crafting-workshop.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /Hoàng Phẩm/);
});
