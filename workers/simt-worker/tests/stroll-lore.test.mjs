import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, CONTINENTS, findCity, wonderOfCity } from '../src/core/world-data.js';
import { findItem } from '../src/modules/economy-data.js';
import { HIDDEN_NEEDS, LORE_TOTAL, RELIC_TOTAL, STROLL_LORE, checkChance, continentProgress, countDiscoveries, loreOf, relicHolders } from '../src/modules/stroll-lore/index.js';
import { collectMapEvents } from '../public/js/map-events.js';

const LIGHT = { includeMap: false };
const GAINS = new Set(['insight', 'qi', 'renown', 'mercy', 'greed', 'coin', 'rest', 'goods']);
const ATTRS = new Set(['war', 'ldr', 'int', 'pol', 'com', 'wil', 'con', 'lck']);

function newGame(cityId, seed = 11) {
  const engine = SimEngine.createNew({ campaignId: `lore_${cityId}_${seed}`, name: 'Lữ Khách', scenarioCode: '184', seed, startCityId: 1 });
  engine.state.player.currentCityId = cityId;
  const wonder = wonderOfCity(cityId);
  if (wonder) engine.state.wonders = { [wonder.code]: 1 };
  engine.state.ledger.liquid = 100_000;
  return engine;
}

/** City of a continent without a secret place, so only luck decides what a stroll meets. */
const plainCity = (continent) => CITIES.find((c) => c.continent === continent && !loreOf(continent).hidden.some((h) => h.cityId === c.id)).id;

const pend = (engine, eventType, code, extra = {}) => {
  engine.state.pendingStroll = { eventType, locationName: 'Bến Thử · Thành Thử', cityId: engine.state.player.currentCityId, code, stage: eventType === 'Mystery' ? 'start' : null, act: 1, flags: [], ...extra };
};

test('Strange tales: every continent has a full set and every reference in it is valid', () => {
  assert.deepEqual(STROLL_LORE.map((l) => l.continent).sort(), CONTINENTS.map((c) => c.code).sort());
  const codes = new Set();
  for (const lore of STROLL_LORE) {
    const own = (id) => findCity(id)?.continent === lore.continent;
    assert.ok(lore.tales.length >= 10, `${lore.continent}: tales`);
    assert.equal(lore.hidden.length, HIDDEN_NEEDS.length);
    assert.ok(lore.ambient.length >= 6 && lore.ambient.every((line) => line.includes('{place}')));
    for (const entry of [...lore.tales, ...lore.mysteries, ...lore.traces, ...lore.hidden, ...lore.relics]) {
      assert.ok(entry.code.startsWith(`${lore.continent}_`) && !codes.has(entry.code), entry.code);
      codes.add(entry.code);
    }
    assert.deepEqual(relicHolders(lore.continent).map((h) => h.entry.relic).sort(), lore.relics.map((r) => r.code).sort(), `${lore.continent}: one source for each relic`);
    assert.ok([...lore.hidden, ...[...lore.tales, ...lore.mysteries].filter((e) => e.cityId != null)].every((e) => own(e.cityId)));
    const land = CITIES.filter((c) => c.continent === lore.continent);
    for (const tale of lore.tales) {
      const named = land.filter((c) => c.sublocations.some((name) => tale.textVi.includes(name)));
      assert.ok(named.length === 0 || named.some((c) => c.id === tale.cityId), `${tale.code} names a district of another city`);
    }
    const given = new Set(lore.tales.flatMap((t) => t.choices.map((c) => c.trace)).filter(Boolean));
    assert.deepEqual([...given].sort(), lore.traces.map((t) => t.code).sort());
    for (const trace of lore.traces) {
      assert.ok(findCity(trace.toCityId) && !own(trace.toCityId), trace.code);
      assert.ok(trace.clueVi.includes(findCity(trace.toCityId).nameVi), trace.code);
    }
    const stages = [...lore.tales.map((t) => [t.code, t]), ...lore.mysteries.flatMap((m) => Object.entries(m.stages).map(([k, s]) => [`${m.code}.${k}`, s]))];
    for (const [where, stage] of stages) {
      assert.ok(stage.textVi && stage.choices.filter((c) => !c.needs).length >= 2, where);
      for (const c of stage.choices) {
        assert.ok(c.label && c.hintVi && c.okVi && c.gains.every((g) => GAINS.has(g)), where);
        assert.equal(c.gains.includes('goods'), c.itemId != null, where);
        if (c.itemId != null) assert.ok(findItem(c.itemId), where);
        if (c.check) assert.ok(ATTRS.has(c.check.attr) && c.failVi && Number.isFinite(checkChance({ player: {} }, c.check)), where);
      }
    }
  }
});

test('Mysteries: every path ends within four acts and the good ending can be reached', () => {
  for (const mystery of STROLL_LORE.flatMap((l) => l.mysteries)) {
    let hasGood = false;
    let longest = 0;
    const walk = (key, flags, act) => {
      const stage = mystery.stages[key];
      assert.ok(stage && act <= 4, `${mystery.code}.${key}`);
      longest = Math.max(longest, act);
      for (const c of stage.choices.filter((x) => !x.needs || flags.includes(x.needs))) {
        assert.notEqual(Boolean(c.next), Boolean(c.end), `${mystery.code}.${key}`);
        if (c.end === 'good') hasGood = true;
        if (c.next) walk(c.next, c.flag ? [...flags, c.flag] : flags, act + 1);
        if (c.failNext) walk(c.failNext, flags, act + 1);
      }
    };
    walk('start', [], 1);
    assert.ok(hasGood, mystery.code);
    assert.ok(longest >= 3, mystery.code);
  }
});

test('Every choice of every story resolves, with and without luck, and leaves clean text', () => {
  for (const lore of STROLL_LORE) {
    const engine = newGame(plainCity(lore.continent));
    const stages = [
      ...lore.tales.map((t) => ['Tale', t.code, null, t]),
      ...lore.mysteries.flatMap((m) => Object.entries(m.stages).map(([key, stage]) => ['Mystery', m.code, key, stage]))
    ];
    for (const luck of [0, 150]) {
      for (const attr of ATTRS) engine.state.player.attributes[attr] = luck;
      for (const [kind, code, key, stage] of stages) {
        stage.choices.forEach((entry, index) => {
          pend(engine, kind, code, { stage: key, flags: entry.needs ? [entry.needs] : [] });
          const res = engine.resolveStrollChoice(`c${index}`, null, LIGHT);
          assert.equal(res.ok, true, `${code}.${key}#${index}: ${res.narrative}`);
          assert.equal(res.requiresChoice, Boolean(engine.state.pendingStroll));
          assert.ok(res.beats.length >= 1 && res.beats.every((b) => b.textVi));
          assert.doesNotMatch(JSON.stringify(res), /undefined|NaN|\{place\}/, `${code}.${key}#${index}`);
        });
      }
    }
  }
});

test('A choice behind a clue is hidden without it, refused by key, and open with it', () => {
  const mystery = STROLL_LORE[0].mysteries[0];
  const [stageKey, stage] = Object.entries(mystery.stages).find(([, s]) => s.choices.some((c) => c.needs));
  const index = stage.choices.findIndex((c) => c.needs);
  const engine = newGame(plainCity('central_earth'));
  pend(engine, 'Mystery', mystery.code, { stage: stageKey });
  assert.ok(!engine.stroll(LIGHT).choices.some((c) => c.key === `c${index}`));
  assert.equal(engine.resolveStrollChoice(`c${index}`, null, LIGHT).ok, false);
  assert.ok(engine.state.pendingStroll, 'a refused key keeps the story open');
  engine.state.pendingStroll.flags = [stage.choices[index].needs];
  assert.ok(engine.stroll(LIGHT).choices.some((c) => c.key === `c${index}`));
});

test('An open story survives a save, resumes without spending a day, and is dropped in another city', () => {
  const lore = loreOf('far_north');
  const engine = newGame(plainCity('far_north'));
  pend(engine, 'Mystery', lore.mysteries[0].code);
  const first = lore.mysteries[0].stages.start.choices.findIndex((c) => c.next && !c.check);
  if (first >= 0) assert.equal(engine.resolveStrollChoice(`c${first}`, null, LIGHT).requiresChoice, true);

  const loaded = SimEngine.fromSnapshot(engine.serialize());
  const { dayIndex } = loaded.state.clock;
  const { fatigue } = loaded.state.player;
  const resumed = loaded.stroll(LIGHT);
  assert.equal(resumed.title, lore.mysteries[0].titleVi);
  assert.equal(resumed.requiresChoice, true);
  assert.deepEqual([loaded.state.clock.dayIndex, loaded.state.player.fatigue], [dayIndex, fatigue]);

  loaded.state.player.currentCityId = plainCity('sacred_chant');
  loaded.stroll(LIGHT);
  assert.notEqual(loaded.state.pendingStroll?.code, lore.mysteries[0].code);
  assert.ok(loaded.state.clock.dayIndex > dayIndex);
});

test('Not enough money keeps the story open and pays nothing', () => {
  const tale = STROLL_LORE.flatMap((l) => l.tales).find((t) => t.choices.some((c) => c.cost === 'coin'));
  const engine = newGame(plainCity('central_earth'));
  engine.state.ledger.liquid = 0;
  pend(engine, 'Tale', tale.code);
  const res = engine.resolveStrollChoice(`c${tale.choices.findIndex((c) => c.cost === 'coin')}`, null, LIGHT);
  assert.equal(res.ok, false);
  assert.equal(engine.state.pendingStroll?.code, tale.code);
  assert.equal(countDiscoveries(engine.state), 0);
});

test('A trail: the tale gives a lead, the map points to it, the far city ends it with a relic', () => {
  const lore = loreOf('star_sands');
  const [trace] = lore.traces;
  const tale = lore.tales.find((t) => t.choices.some((c) => c.trace === trace.code));
  const engine = newGame(plainCity('star_sands'));
  for (const attr of ATTRS) engine.state.player.attributes[attr] = 150;
  const index = tale.choices.findIndex((c) => c.trace === trace.code);
  for (let i = 0; i < 20 && !engine.state.strollLore?.leads?.length; i += 1) {
    pend(engine, 'Tale', tale.code);
    engine.resolveStrollChoice(`c${index}`, null, LIGHT);
  }
  assert.deepEqual(engine.state.strollLore.leads, [trace.code]);
  for (const options of [{}, { compact: true }]) {
    const events = collectMapEvents(engine.getMapScene(null, options));
    assert.ok(events.some((e) => e.cityId === trace.toCityId && e.title.includes(trace.titleVi)));
  }
  const leadRow = engine.getScreen('world.chronicle').sections.find((s) => s.heading.startsWith('Dấu vết đang theo')).rows[0];
  assert.equal(leadRow.focusCityId, trace.toCityId);

  engine.state.player.currentCityId = trace.toCityId;
  const wonder = wonderOfCity(trace.toCityId);
  if (wonder) engine.state.wonders = { [wonder.code]: 1 };
  const found = engine.stroll(LIGHT);
  assert.equal(found.eventType, 'Trace');
  assert.equal(found.narrative, trace.arriveVi);
  assert.deepEqual(engine.state.strollLore.leads, []);
  assert.equal(continentProgress(engine.state, 'star_sands').relics.found, 1);
  assert.notEqual(engine.stroll(LIGHT).eventType, 'Trace');
});

test('Secret places open one after the other once enough tales of the continent are known', () => {
  const lore = loreOf('feathered_serpent');
  lore.hidden.forEach((place, i) => {
    const engine = newGame(place.cityId);
    const know = (n) => { engine.state.strollLore = { found: Object.fromEntries(lore.tales.slice(0, n).map((t) => [t.code, 1])), leads: [], recent: [] }; };
    know(HIDDEN_NEEDS[i] - 1);
    assert.notEqual(engine.stroll(LIGHT).title, place.nameVi);
    engine.state.pendingStroll = null;
    know(HIDDEN_NEEDS[i]);
    const found = engine.stroll(LIGHT);
    assert.equal(found.eventType, 'Hidden');
    assert.equal(found.title, place.nameVi);
  });
});

test('The last relic of a continent pays the set reward once', () => {
  const [last, ...others] = relicHolders('endless_night').map((h) => h.code).reverse();
  const lore = loreOf('endless_night');
  const engine = newGame(lore.hidden[1].cityId);
  assert.equal(last, lore.hidden[1].code);
  engine.state.strollLore = { found: Object.fromEntries([...others, ...lore.tales.map((t) => t.code)].map((c) => [c, 1])), leads: [], recent: [] };
  const before = engine.state.cultivation.daoInsights ?? 0;
  assert.match(engine.stroll(LIGHT).rewardSummary, /Đủ bộ dị vật/);
  assert.equal(engine.state.cultivation.daoInsights, before + 1);
  engine.stroll(LIGHT);
  assert.equal(engine.state.cultivation.daoInsights, before + 1);
});

test('Strolls: about a fifth are quiet, stories do not repeat at once, a story of another land never shows', () => {
  for (const { code } of CONTINENTS) {
    const engine = newGame(plainCity(code), 77);
    const kinds = {};
    let previous = '';
    const days = 150;
    for (let day = 0; day < days; day += 1) {
      engine.state.player.fatigue = 0;
      const res = engine.stroll(LIGHT);
      kinds[res.eventType] = (kinds[res.eventType] ?? 0) + 1;
      const story = engine.state.pendingStroll?.code;
      if (story) {
        assert.ok(story.startsWith(`${code}_`), `${story} in ${code}`);
        assert.notEqual(story, previous);
        previous = story;
      }
      engine.resolveStrollChoice('leave', null, LIGHT);
    }
    assert.ok(kinds.Peaceful / days < 0.32, `${code}: ${kinds.Peaceful} quiet days of ${days}`);
    assert.ok((kinds.Tale ?? 0) + (kinds.Mystery ?? 0) > days * 0.25, code);
  }
});

test('Old saves, unknown codes and damaged records never break a stroll or the book', () => {
  const engine = newGame(plainCity('primordial_wilds'));
  for (const strollLore of [undefined, null, [], { found: [], leads: 'x', recent: 3 }, { found: { gone: 5 }, leads: ['gone'], recent: ['gone'] }]) {
    engine.state.strollLore = strollLore;
    engine.state.player.fatigue = 0;
    pend(engine, 'Tale', 'gone');
    assert.equal(engine.resolveStrollChoice('c0', null, LIGHT).ok, true);
    assert.equal(engine.state.pendingStroll, null);
    pend(engine, 'Mystery', 'gone');
    assert.equal(engine.stroll(LIGHT).ok, true);
    engine.state.pendingStroll = null;
    assert.doesNotMatch(JSON.stringify(engine.getScreen('world.chronicle')), /\bNaN\b|\bundefined\b/);
    engine.getMapScene();
  }
  assert.ok(LORE_TOTAL >= 180 && RELIC_TOTAL >= 66);
});

test('A story tied to another city is shown at that city, with the trip told first', () => {
  const lore = loreOf('sacred_chant');
  const engine = newGame(65);
  const local = lore.tales.filter((t) => t.cityId == null || t.cityId === 65);
  engine.state.strollLore = { found: Object.fromEntries(local.map((t) => [t.code, 1])), leads: [], recent: [] };
  let trip = null;
  for (let day = 0; day < 60 && !trip; day += 1) {
    engine.state.player.fatigue = 0;
    const res = engine.stroll(LIGHT);
    if (res.eventType === 'Tale' && res.beats.length === 2) trip = { res, tale: lore.tales.find((t) => t.code === engine.state.pendingStroll.code) };
    engine.resolveStrollChoice('leave', null, LIGHT);
  }
  assert.ok(trip, 'no trip in 60 days');
  assert.ok(trip.res.locationName.endsWith(findCity(trip.tale.cityId).nameVi));
  assert.equal(engine.state.player.currentCityId, 65);
});
