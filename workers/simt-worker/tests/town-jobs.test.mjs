import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, findCity } from '../src/core/world-data.js';
import { addQty, cityItemQty } from '../src/modules/economy/shared.js';
import { findLocalNpc, localCityOf } from '../src/modules/local-npcs.js';
import { companionTerms } from '../src/modules/party.js';
import { jobBoardView, jobOffers, jobSignals, tickJobs } from '../src/modules/town-jobs.js';

const newGame = ({ seed = 3, startCityId = 5 } = {}) => {
  const engine = SimEngine.createNew({ campaignId: 'jobs', name: 'Lâm Trần', scenarioCode: '184', seed, startCityId });
  engine.state.ledger.liquid = 1000;
  engine.state.player.stamina = 100;
  return engine;
};
const job = (engine, command) => engine.executeCommand('world.map', `job:${command}`);
/** The first game, over many seeds, whose home board has the wanted kind. Takes that job. */
function withJob(kind, isRight = () => true) {
  for (let seed = 1; seed < 400; seed += 1) {
    const engine = newGame({ seed });
    const offer = jobOffers(engine.state).find((o) => o.kind === kind && isRight(o));
    if (!offer) continue;
    const taken = job(engine, `take:${offer.key}`);
    assert.equal(taken.ok, true, taken.message);
    return { engine, state: engine.state, offer, entry: engine.state.jobs.active[0] };
  }
  return assert.fail(`no ${kind} job found`);
}
const cash = (state) => state.ledger.liquid;
const goodwill = (state, id) => state.social.affinity[id] ?? 0;

test('every city has a board whose jobs can really be done', () => {
  const kinds = new Set();
  for (const city of CITIES) {
    const { state } = newGame({ startCityId: city.id });
    state.player.currentCityId = city.id;
    const offers = jobOffers(state);
    assert.ok(offers.length >= 1, city.nameVi);
    assert.equal(new Set(offers.map((o) => o.giverId)).size, offers.length);
    for (const offer of offers) {
      kinds.add(offer.kind);
      assert.ok(offer.pay > 0 && findLocalNpc(offer.giverId).cityId === city.id);
      if (offer.kind === 'letter') assert.equal(findLocalNpc(offer.recipientId).cityId, offer.targetCityId);
      if (offer.kind === 'search') assert.ok(offer.suspects.includes(offer.foundCityId) && offer.suspects[0] !== offer.suspects[1]);
      if (offer.kind !== 'herb') for (const id of offer.suspects ?? [offer.targetCityId]) assert.equal(findCity(id).continent, city.continent);
    }
    assert.doesNotMatch(JSON.stringify(jobBoardView(state)), /undefined|NaN|null,/);
  }
  assert.deepEqual([...kinds].sort(), ['escort', 'herb', 'letter', 'search']);
});

test('the board does not say where the lost relative is', () => {
  const { engine } = withJob('search');
  assert.doesNotMatch(JSON.stringify(job(engine, 'open').jobs), /foundCityId/);
});

test('looking at the board changes nothing, and the same days show the same jobs', () => {
  const engine = newGame();
  const before = JSON.stringify(engine.state);
  const first = JSON.stringify(jobBoardView(engine.state).offers);
  assert.equal(JSON.stringify(engine.state), before);
  assert.equal(JSON.stringify(jobBoardView(newGame().state).offers), first);
  engine.state.clock.dayIndex += 12;
  assert.notEqual(JSON.stringify(jobBoardView(engine.state).offers), first);
});

test('a letter is paid on delivery, in the right city only, once', () => {
  const { engine, state, offer, entry } = withJob('letter');
  assert.ok(!jobOffers(state).some((o) => o.key === offer.key));
  assert.equal(job(engine, `do:${entry.id}`).errorCode, 'job.not_yet');
  assert.deepEqual(jobSignals(state).map((s) => s.cityId), [offer.targetCityId]);
  state.player.currentCityId = offer.targetCityId;
  const before = cash(state);
  const done = job(engine, `do:${entry.id}`);
  assert.equal(done.ok, true, done.message);
  assert.equal(cash(state), before + offer.pay);
  assert.equal(goodwill(state, offer.giverId), 4);
  assert.equal(goodwill(state, offer.recipientId), 2);
  assert.equal(job(engine, `do:${entry.id}`).errorCode, 'job.gone');
});

test('herbs are taken from the bag of that city', () => {
  const { engine, state, offer, entry } = withJob('herb');
  assert.equal(job(engine, `do:${entry.id}`).errorCode, 'job.not_yet');
  addQty(state, 5, offer.itemId, offer.qty + 1);
  assert.equal(job(engine, `do:${entry.id}`).ok, true);
  assert.equal(cityItemQty(state, 5, offer.itemId), 1);
});

test('asking in the wrong city points to the right one', () => {
  const { engine, state, offer, entry } = withJob('search');
  const wrong = offer.suspects.find((id) => id !== offer.foundCityId);
  state.player.currentCityId = wrong;
  const day = state.clock.dayIndex;
  const asked = job(engine, `do:${entry.id}`);
  assert.match(asked.message, new RegExp(findCity(offer.foundCityId).nameVi));
  assert.equal(state.clock.dayIndex, day + 1);
  assert.equal(job(engine, `do:${entry.id}`).errorCode, 'job.not_yet');
  assert.deepEqual(jobSignals(state).map((s) => s.cityId), [offer.foundCityId]);
  state.player.currentCityId = offer.foundCityId;
  const before = cash(state);
  assert.equal(job(engine, `do:${entry.id}`).ok, true);
  assert.equal(cash(state), before + offer.pay);
});

test('an escorted traveller walks with the player and cannot also be hired', () => {
  const { state, offer } = withJob('escort');
  state.player.currentCityId = offer.targetCityId;
  assert.equal(localCityOf(state, findLocalNpc(offer.giverId)), offer.targetCityId);
  assert.match(companionTerms(state, offer.giverId).refusalVi, /hộ tống/);
});

test('bandits: the strong are paid, the weak lose the job and some goodwill', () => {
  const run = (war) => {
    const results = [];
    for (let id = 1; id <= 40; id += 1) {
      const { engine, state, offer, entry } = withJob('escort');
      state.player.attributes.war = war;
      state.player.currentCityId = offer.targetCityId;
      entry.id = id;
      const before = cash(state);
      const end = job(engine, `do:${id}`);
      assert.equal(end.ok, true, end.message);
      assert.equal(state.jobs.active.length, 0);
      results.push({ isAmbush: Boolean(end.clash), isPaid: cash(state) === before + offer.pay, goodwill: goodwill(state, offer.giverId), pct: offer.ambushPct });
    }
    return results;
  };
  const strong = run(600);
  assert.ok(strong.every((r) => r.isPaid && r.goodwill === 6));
  const met = (100 * strong.filter((r) => r.isAmbush).length) / strong.length;
  assert.ok(Math.abs(met - strong[0].pct) < 25, `${met}% met bandits, ${strong[0].pct}% shown`);
  const weak = run(1);
  assert.ok(weak.some((r) => r.isAmbush));
  assert.ok(weak.every((r) => (r.isAmbush ? !r.isPaid && r.goodwill <= 0 : r.isPaid)));
});

test('two jobs at most; giving one back or being late costs goodwill once', () => {
  for (let seed = 1; seed < 60; seed += 1) {
    const engine = newGame({ seed });
    const { state } = engine;
    const [a, b, c] = jobOffers(state);
    if (!c) continue;
    state.social.affinity[a.giverId] = 20;
    state.social.affinity[b.giverId] = 20;
    assert.equal(job(engine, `take:${a.key}`).ok, true);
    assert.equal(job(engine, `take:${b.key}`).ok, true);
    assert.equal(job(engine, `take:${c.key}`).errorCode, 'job.full');
    assert.equal(job(engine, `drop:${state.jobs.active[0].id}`).ok, true);
    assert.equal(goodwill(state, a.giverId), 17);
    assert.equal(job(engine, `take:${a.key}`).errorCode, 'job.gone');
    state.clock.dayIndex = state.jobs.active[0].deadline + 1;
    tickJobs(state);
    tickJobs(state);
    assert.equal(state.jobs.active.length, 0);
    assert.equal(goodwill(state, b.giverId), 14);
    return;
  }
  assert.fail('no board with three jobs');
});

test('no board in the wilds; the giver tells about the job on their own page', () => {
  const engine = newGame();
  const [offer] = jobOffers(engine.state);
  const row = engine.getScreen(`social.person:${offer.giverId}`).sections[0].rows[0];
  assert.ok(row.commands.some((c) => c.id === `job:take:${offer.key}`));
  assert.ok(row.details.some((d) => d.label === 'Đang nhờ'));
  engine.executeCommand('world.map', 'wild:site:5');
  assert.equal(job(engine, 'open').errorCode, 'job.outside');
});
