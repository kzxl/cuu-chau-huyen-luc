import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { renderBazaarHub, renderEstateHub } from '../src/modules/hubs/trade-hubs.js';

const FORMATION_HEADING = 'Trận Bàn Tiêu Hao';
const BREEDER_HEADING = 'Thu Yêu Tài Linh Thú';
const DEMAND_HEADING = 'Tín Hiệu Cầu–Cung Thành Trấn';

function fresh(seed = 1401) {
  return SimEngine.createNew({ campaignId: `v14_hub_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed });
}

const sectionOf = (screen, heading) => screen.sections.find((s) => s.heading === heading);
const commandIds = (section) => section.rows.flatMap((r) => r.commands.map((c) => c.id));

function addBeast(state, overrides = {}) {
  state.player.beasts = state.player.beasts ?? { roster: [], pendingEncounter: null, eggs: [], nextId: 1 };
  state.player.beasts.roster.push({
    id: 7, speciesCode: 'wolf', formCode: 'wolf', nameVi: 'Phong Lang', tier: 1, level: 3, xp: 0,
    role: 'vanguard', element: 'phong', basePower: 10, bond: 60, deployed: true, injuredUntilDay: 0, traits: [],
    ...overrides,
  });
  state.player.beasts.nextId = 8;
}

function assertNoBannedCurrency(text) {
  const stripped = text.toLowerCase().replace(/quan trọng|quan hệ|bế quan/g, '');
  assert.doesNotMatch(stripped, /\bquan\b/u);
  assert.doesNotMatch(stripped, /đồng vàng/u);
}

test('estate hub is read-only on a fresh save', () => {
  const { state } = fresh();
  const before = JSON.stringify(state);
  renderEstateHub(state);
  assert.equal(JSON.stringify(state), before);
});

test('bazaar hub is read-only once pre-existing lazy slots exist', () => {
  // Older bazaar renderers lazily create empty slots (player stall, sockets, heavenly board,
  // skill maps) on first render; the demand section itself must add nothing on top of that.
  const { state } = fresh();
  renderBazaarHub(state);
  const before = JSON.stringify(state);
  renderBazaarHub(state);
  renderEstateHub(state);
  assert.equal(JSON.stringify(state), before);
  assert.equal(state.worldSim.cityEconomy, undefined);
});

test('estate hub shows the formation stock and hides the empty breeder section', () => {
  const { state } = fresh();
  const screen = renderEstateHub(state);
  assert.deepEqual(screen.filterChips.map((c) => c.key), ['all', 'abode', 'vein', 'farm', 'vault']);
  const formations = sectionOf(screen, FORMATION_HEADING);
  assert.ok(formations, 'formation section present');
  assert.deepEqual(formations.columns, ['Trận đồ', 'Tồn kho', 'Trạng thái']);
  assert.equal(formations.rows.length, 4);
  const ids = commandIds(formations);
  assert.ok(ids.some((id) => id.startsWith('formation:craft:')));
  assert.ok(ids.some((id) => id.startsWith('formation:deploy:')));
  assert.ok(formations.rows.every((r) => r.commands.every((c) => c.hasPreview === true)));
  assert.ok(formations.rows.every((r) => r.tags.includes('abode')));

  const breeder = sectionOf(screen, BREEDER_HEADING);
  assert.ok(breeder);
  assert.equal(breeder.rows.length, 0);
  assert.equal(breeder.isHiddenWhenEmpty, true);
});

test('estate hub highlights the active formation and its days left', () => {
  const { state } = fresh();
  state.player.formations = { stock: {}, active: { code: 'tu_linh_tran', nameVi: 'Tụ Linh Trận', cityId: state.player.currentCityId, bonus: { expBonusPct: 18 }, deployedDay: state.clock.dayIndex, expiresDay: state.clock.dayIndex + 12 }, craftedCount: 1, deployedCount: 1 };
  const row = sectionOf(renderEstateHub(state), FORMATION_HEADING).rows.find((r) => r.key === 'formation:tu_linh_tran');
  assert.match(row.cells[2], /Đang vận hành · còn 12 ngày/);
  assert.equal(row.flag.text, 'Còn 12 ngày');
});

test('estate hub offers breed:harvest for a tamed high-bond beast', () => {
  const { state } = fresh();
  addBeast(state);
  const before = JSON.stringify(state);
  const breeder = sectionOf(renderEstateHub(state), BREEDER_HEADING);
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(breeder.columns, ['Linh thú', 'Nguyên liệu', 'Trạng thái']);
  assert.equal(breeder.rows.length, 1);
  assert.deepEqual(commandIds(breeder), ['breed:harvest:7']);
  assert.ok(breeder.rows[0].cells[1].length > 0);
});

test('breeder row shows cooldown text instead of a button', () => {
  const { state } = fresh();
  addBeast(state, { lastHarvestDay: state.clock.dayIndex });
  const row = sectionOf(renderEstateHub(state), BREEDER_HEADING).rows[0];
  assert.deepEqual(row.commands, []);
  assert.match(row.cells[2], /Hồi phục 7 ngày/);
});

test('bazaar hub shows read-only city demand rows with a price hint', () => {
  const { state } = fresh();
  const screen = renderBazaarHub(state);
  assert.deepEqual(screen.filterChips.map((c) => c.key), ['all', 'pill', 'material', 'gear']);
  const demand = sectionOf(screen, DEMAND_HEADING);
  assert.ok(demand, 'demand section present');
  assert.deepEqual(demand.columns, ['Ngành nghề', 'Mức cầu', 'Độ khan hiếm']);
  assert.deepEqual(demand.commands, []);
  assert.ok(demand.rows.every((r) => r.commands.length === 0));
  assert.equal(typeof demand.priceHintPct, 'number');
  assert.ok(['surplus', 'balanced', 'scarce'].includes(demand.scarcityTag));
  const disciplines = demand.rows.filter((r) => r.key.startsWith('demand:'));
  assert.equal(disciplines.length, 5);
  assert.ok(disciplines.every((r) => ['Cao', 'Vừa', 'Thấp'].includes(r.cells[1]) && /%$/.test(r.cells[2])));
  assert.ok(disciplines.some((r) => r.cells[0] === 'Luyện Đan'));
  assert.match(demand.note, /giá [+-]?\d+%/);
});

test('bazaar demand reflects a tracked scarce city economy', () => {
  const { state } = fresh();
  const cityId = state.player.currentCityId;
  state.worldSim = state.worldSim ?? {};
  state.worldSim.cityEconomy = { cities: { [String(cityId)]: { supplyIndex: 80, demandIndex: 120, lastTickDay: 0 } }, lastGlobalTickDay: 0 };
  const demand = sectionOf(renderBazaarHub(state), DEMAND_HEADING);
  assert.equal(demand.scarcityTag, 'scarce');
  assert.equal(demand.priceHintPct, 20);
  assert.deepEqual(demand.rows[0].cells, ['Thị trường chung', 'Khan hiếm', 'Giá +20%']);
});

test('new hub sections carry no banned currency wording', () => {
  const { state } = fresh();
  addBeast(state);
  const estate = renderEstateHub(state);
  const bazaar = renderBazaarHub(state);
  const text = JSON.stringify([
    sectionOf(estate, FORMATION_HEADING),
    sectionOf(estate, BREEDER_HEADING),
    sectionOf(bazaar, DEMAND_HEADING),
  ]);
  assertNoBannedCurrency(text);
});
