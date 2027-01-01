import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { findItem } from '../src/modules/economy-data.js';
import { renderLettersHub } from '../src/modules/hubs/social-hubs.js';
import { appraiseItemSelf, getItemAppraisalValueMult, getItemAppraisalView, HIDDEN_TRAIT_DEFS } from '../src/modules/item-appraisal.js';
import { CURIO_DEFS } from '../src/modules/curios.js';
import { npcBidMultiplier, sellDirectToNpc } from '../src/modules/social-dynamics.js';

const COMMON = 1;
const RARE = 6;
const CURIO = 115;

function fresh(seed = 8101) {
  const engine = SimEngine.createNew({ campaignId: `inventory_appraisal_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed });
  engine.state.cultivation.realmTier = 1;
  engine.state.cultivation.spiritQi = 60;
  engine.state.ledger.liquid = 5000;
  engine.state.player.appraisal = { people: [], learned: true };
  return engine;
}

function give(state, itemId, qty = 1) {
  const cityId = state.player.currentCityId;
  state.bag[cityId] ??= {};
  state.bag[cityId][itemId] = (Number(state.bag[cityId][itemId]) || 0) + qty;
}

const rowsOf = (engine) => engine.getScreen('self.inventory').sections.flatMap((section) => section.rows || []);

test('curio inventory commands expose no hidden curio data before reveal', () => {
  const engine = fresh();
  give(engine.state, CURIO);
  const row = rowsOf(engine).find((entry) => entry.key === `item:${CURIO}`);
  assert.ok(row);
  assert.deepEqual(row.commands.map((command) => command.id).filter((id) => id.startsWith('curio:')), [`curio:reveal:${CURIO}`, `curio:auction:${CURIO}`]);
  const serialized = JSON.stringify(row);
  assert.doesNotMatch(serialized, /secretKind|revealedTitleVi/);
  for (const secret of Object.values(CURIO_DEFS).map((definition) => definition.revealedTitleVi)) {
    assert.equal(serialized.includes(secret), false, `unrevealed curio leaks ${secret}`);
  }
  assert.equal(engine.getScreen('self.inventory').filterChips.length, 5);
});

test('rare inventory exposes appraisal actions without trait data, then shows the revealed trait and value modifier', () => {
  const engine = fresh(8102);
  give(engine.state, RARE);
  let row = rowsOf(engine).find((entry) => entry.key === `item:${RARE}`);
  assert.deepEqual(row.commands.map((command) => command.id).filter((id) => id.startsWith('item_appraise:')), [`item_appraise:self:${RARE}`, `item_appraise:npc:${RARE}`]);
  const hidden = JSON.stringify(row);
  for (const secret of ['traitCode', 'valueModPct', 'effectVi', ...Object.values(HIDDEN_TRAIT_DEFS).flatMap((trait) => [trait.titleVi, trait.effectVi])]) {
    assert.equal(hidden.includes(secret), false, `unappraised item leaks ${secret}`);
  }

  const appraisal = appraiseItemSelf(engine.state, RARE, { appraisalLevel: 1 });
  assert.equal(appraisal.ok, true);
  row = rowsOf(engine).find((entry) => entry.key === `item:${RARE}`);
  const appraisalDetail = row.details.find((detail) => detail.label === 'Giám định');
  const revealedView = getItemAppraisalView(engine.state, RARE);
  assert.ok(appraisalDetail.value.includes(revealedView.titleVi));
  assert.ok(appraisalDetail.value.includes(revealedView.effectVi));
  assert.ok(appraisalDetail.value.includes(`${revealedView.valueModPct >= 0 ? '+' : ''}${revealedView.valueModPct}% giá`));
  assert.ok(row.commands.every((command) => !command.id.startsWith('item_appraise:')));
});

test('common non-curio inventory has no appraisal actions', () => {
  const engine = fresh(8103);
  give(engine.state, COMMON);
  const row = rowsOf(engine).find((entry) => entry.key === `item:${COMMON}`);
  assert.ok(row);
  assert.equal(row.commands.some((command) => command.id.startsWith('item_appraise:')), false);
});

test('direct NPC sale keeps unappraised payout at 1x and applies the appraisal multiplier afterward', () => {
  const npc = HERO_NPCS[0];
  const unappraised = fresh(8104).state;
  unappraised.player.currentCityId = npc.cityId;
  unappraised.worldSim.npcLocations[String(npc.id)] = npc.cityId;
  give(unappraised, RARE);
  const plain = sellDirectToNpc(unappraised, npc.id, RARE, 1, 100);

  const appraised = fresh(8105).state;
  appraised.player.currentCityId = npc.cityId;
  appraised.worldSim.npcLocations[String(npc.id)] = npc.cityId;
  give(appraised, RARE);
  assert.equal(appraiseItemSelf(appraised, RARE, { appraisalLevel: 1 }).ok, true);
  const multiplier = getItemAppraisalValueMult(appraised, RARE);
  const valued = sellDirectToNpc(appraised, npc.id, RARE, 1, 100);
  const category = findItem(RARE).category;
  assert.equal(plain.unitPrice, Math.max(5, Math.round(100 * npcBidMultiplier(unappraised, npc.id, category, RARE))), 'unappraised payout is unchanged at the 1x appraisal multiplier');
  assert.equal(valued.unitPrice, Math.max(5, Math.round(100 * npcBidMultiplier(appraised, npc.id, category, RARE) * multiplier)));
  assert.notEqual(valued.totalEarned, plain.totalEarned);
  assert.match(valued.message, /giám định [+-]\d+%/);
});

test('appraisal patron letters name the giám bảo sư discipline', () => {
  const engine = fresh(8106);
  engine.state.player.craftRenown ??= {};
  engine.state.player.craftRenown.requests = [{ id: 'appraisal-letter', status: 'pending', discipline: 'appraisal', npcNameVi: 'Tạ đạo hữu', patronTier: 'rare' }];
  const row = renderLettersHub(engine.state).sections.flatMap((section) => section.rows || []).find((entry) => entry.key === 'craft-request:appraisal-letter');
  assert.match(row.text, /Tạ đạo hữu tìm giám bảo sư tại thành\./);
});

test('inventory and social modules stay pure ES2022 and use approved currency wording', async () => {
  const files = [
    '../src/modules/hubs/self-hubs.js',
    '../src/modules/hubs/social-hubs.js',
    '../src/modules/social-dynamics.js',
  ];
  for (const file of files) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /from\s*['"]node:/, `${file} has no Node imports`);
    assert.doesNotMatch(source, /\b(?:process|Buffer|__dirname|require)\b/);
    assert.doesNotMatch(source, /(?<!bế )\bquan\b(?!\s*(?:trọng|hệ))/iu, `${file} has no banned currency word`);
    assert.doesNotMatch(source, /đồng vàng/iu);
  }
});
