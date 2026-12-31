import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { ITEMS, findItem } from '../src/modules/economy-data.js';
import { cityItemQty } from '../src/modules/economy/shared.js';
import { liveHunt, tickHunts } from '../src/modules/hunts.js';
import { noticeNews, renderWantedSection, tickNotices } from '../src/modules/notices.js';
import { companionTerms } from '../src/modules/party.js';

const FANG = 50; // sea-beast fang, never sold in city 5
const newGame = ({ seed = 3, startCityId = 5 } = {}) => {
  const engine = SimEngine.createNew({ campaignId: 'notices', name: 'Lâm Trần', scenarioCode: '184', seed, startCityId });
  engine.state.ledger.liquid = 5000;
  return engine;
};
const here = (engine) => engine.state.player.currentCityId;
const market = (engine, command) => engine.executeCommand('trade.bazaar', command);
const cash = (engine) => engine.state.ledger.liquid;
/** Lets time pass for the boards alone. */
function pass(engine, days, step = 1) {
  for (let gone = 0; gone < days; gone += step) {
    engine.state.clock.dayIndex += step;
    tickNotices(engine.state);
    tickHunts(engine.state);
  }
}
/** Day by day until the first notice is settled one way or the other. */
function settle(engine) {
  for (let i = 0; i < 60 && ['open', 'taken'].includes(engine.state.notices.list[0].status); i += 1) pass(engine, 1);
}
const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
const huntHere = (engine) => engine.state.hunts.list.find((h) => h.cityId === here(engine));

test('goods the city lacks can be asked for, goods on its counter cannot', () => {
  const engine = newGame();
  const wanted = renderWantedSection(engine.state).rows.map((r) => r.title);
  const sold = engine.getScreen('trade.bazaar').sections[0].rows.map((r) => r.title);
  assert.ok(wanted.includes(findItem(FANG).nameVi));
  assert.deepEqual(wanted.filter((name) => sold.includes(name)), []);
  assert.equal(market(engine, 'post:open:item:5').errorCode, 'notice.invalid');
  assert.equal(market(engine, `post:put:item:${FANG}:1:constructor`).errorCode, 'notice.invalid');
});

test('the dialog prices three offers, and a richer one draws people sooner', () => {
  const engine = newGame();
  const { notice } = market(engine, `post:open:item:${FANG}:99`);
  assert.equal(notice.qty, notice.maxQty);
  const totals = notice.choices.map((c) => c.total);
  const chances = notice.choices.map((c) => Number(/(\d+)%/.exec(c.noteVi)[1]));
  assert.deepEqual(totals, [...totals].sort((a, b) => a - b));
  assert.deepEqual(chances, [...chances].sort((a, b) => a - b));
  assert.ok(chances[0] < chances[2]);
});

test('an offer never costs less than the goods sell for at once', () => {
  for (const cityId of [1, 5, 20, 61]) {
    const engine = newGame({ startCityId: cityId });
    for (const item of ITEMS) {
      const { ok, notice } = market(engine, `post:open:item:${item.id}:1`);
      if (ok) assert.ok(notice.choices[0].total > item.basePrice, item.nameVi);
    }
  }
});

test('coins are held, the goods arrive in that city, and the helper warms up', () => {
  const results = seeds.map((seed) => {
    const engine = newGame({ seed });
    const { notice } = market(engine, `post:open:item:${FANG}:3`);
    const before = cash(engine);
    const put = market(engine, notice.choices[2].commandId);
    assert.equal(put.ok, true, put.message);
    assert.equal(cash(engine), before - notice.choices[2].total);
    settle(engine);
    return engine;
  });
  const done = results.filter((e) => e.state.notices.list[0].status === 'done');
  assert.ok(done.length >= 50, `only ${done.length} of 60`);
  for (const engine of done) {
    const [entry] = engine.state.notices.list;
    assert.equal(cityItemQty(engine.state, here(engine), FANG), 3);
    if (entry.takerId > 0) assert.equal(engine.state.social.affinity[entry.takerId], 4);
  }
  assert.ok(done.some((e) => e.state.notices.list[0].takerId > 0));
});

test('an unanswered notice gives the coins back but not the board fee, and can be taken down', () => {
  const returned = seeds.map((seed) => {
    const engine = newGame({ seed });
    const before = cash(engine);
    const command = market(engine, `post:open:item:106:1`).notice.choices[0].commandId;
    assert.equal(market(engine, command).ok, true);
    const { reward } = engine.state.notices.list[0];
    const fee = before - cash(engine) - reward;
    assert.ok(fee > 0);
    settle(engine);
    return { engine, isBack: engine.state.notices.list[0].status === 'returned', isWhole: cash(engine) === before - fee };
  }).filter((r) => r.isBack);
  assert.ok(returned.length > 10);
  assert.ok(returned.every((r) => r.isWhole && noticeNews(r.engine.state).length === 1));

  const engine = newGame();
  market(engine, `post:put:item:${FANG}:1:low`);
  const [{ id, reward }] = engine.state.notices.list;
  const before = cash(engine);
  assert.equal(market(engine, `post:cancel:${id}`).ok, true);
  assert.equal(cash(engine), before + reward);
  assert.equal(market(engine, `post:cancel:${id}`).errorCode, 'notice.gone');
  assert.equal(cash(engine), before + reward);
});

test('three notices at most, one for each thing, and no coins no notice', () => {
  const engine = newGame();
  const wanted = renderWantedSection(engine.state).rows.slice(0, 4).map((r) => r.key.split(':')[1]);
  const put = (id) => market(engine, `post:put:item:${id}:1:low`);
  assert.equal(put(wanted[0]).ok, true);
  assert.equal(put(wanted[0]).errorCode, 'notice.blocked');
  assert.equal(put(wanted[1]).ok, true);
  assert.equal(put(wanted[2]).ok, true);
  assert.equal(put(wanted[3]).errorCode, 'notice.blocked');
  const poor = newGame();
  poor.state.ledger.liquid = 3;
  assert.equal(market(poor, `post:put:item:${FANG}:1:low`).errorCode, 'notice.cash_low');
  assert.ok(market(poor, `post:open:item:${FANG}`).notice.choices.every((c) => c.blockedVi));
});

test('ten days at once roll the same luck as ten days one by one', () => {
  for (const seed of seeds.slice(0, 20)) {
    const [slow, fast] = [1, 10].map((step) => {
      const engine = newGame({ seed });
      market(engine, `post:put:item:${FANG}:2:fair`);
      pass(engine, 20, step);
      const { closedDay, ...entry } = engine.state.notices.list[0] ?? {};
      return [entry.status, entry.takerId, entry.doneDay];
    });
    // A finished notice may already have been cleared away on the slow road.
    if (slow[0]) assert.deepEqual(fast, slow);
  }
});

test('someone else kills the beast: the prize and half the fame are the player\'s, the bounty is closed', () => {
  const outcomes = seeds.map((seed) => {
    const engine = newGame({ seed });
    const { state } = engine;
    const hunt = huntHere(engine);
    const fame = state.player.fame;
    const put = engine.executeCommand('military.arena', `post:put:hunt:${hunt.id}:1:high`);
    assert.equal(put.ok, true, put.message);
    const row = engine.getScreen('military.arena').sections.flatMap((s) => s.rows).find((r) => r.key === `hunt:${hunt.id}`);
    assert.equal(row.flag.text, 'Ngươi đang treo thưởng');
    assert.ok(row.commands.some((c) => c.id.startsWith('post:cancel:')));
    settle(engine);
    const status = state.notices.list[0].status;
    if (status === 'done') {
      assert.equal(liveHunt(state, hunt.id), undefined);
      assert.equal(state.player.fame, fame + Math.round(hunt.reward.fame / 2));
      assert.equal(cityItemQty(state, here(engine), hunt.reward.itemId), 1);
    }
    return { status, wounded: state.party?.wounded ?? [] };
  });
  assert.ok(outcomes.some((o) => o.status === 'done'));
  assert.ok(outcomes.every((o) => o.status !== 'open' && o.status !== 'taken'));
});

test('a hunter can be hurt, and the player is asked to pay for the medicine', () => {
  const hurt = seeds.map((seed) => {
    const engine = newGame({ seed });
    engine.state.hunts.list.forEach((h) => Object.assign(h, { grade: 'hard', expiresDay: h.expiresDay + 20 }));
    engine.executeCommand('military.arena', `post:put:hunt:${huntHere(engine).id}:1:high`);
    for (let i = 0; i < 25 && !engine.state.party?.wounded?.length; i += 1) pass(engine, 1);
    return engine;
  }).filter((e) => e.state.party?.wounded?.length);
  assert.ok(hurt.length > 5);
  const [engine] = hurt;
  const [{ npcId, causeVi }] = engine.state.party.wounded;
  assert.match(causeVi, /theo tờ thưởng của ngươi/);
  const row = engine.getScreen('military.arena').sections[0].rows.find((r) => r.key === `party:${npcId}`);
  assert.equal(row.cells[1], causeVi);
  assert.equal(engine.executeCommand('military.arena', `party:care:${npcId}`).ok, true);
});

test('killing the beast oneself returns the coins; far bounties cannot be posted on', () => {
  const engine = newGame();
  const { state } = engine;
  state.player.attributes.war = 600;
  const hunt = huntHere(engine);
  assert.equal(engine.executeCommand('military.arena', `post:put:hunt:${hunt.id}:1:low`).ok, true);
  const { reward } = state.notices.list[0];
  assert.equal(engine.executeCommand('military.arena', `hunt:${hunt.id}:steady`).ok, true);
  assert.equal(state.notices.list[0].status, 'returned');
  assert.ok(state.ledger.entries.some((entry) => entry.journalCode === 'NOTICE.RETURN' && entry.amount === reward));
  const far = state.hunts.list.find((h) => h.cityId !== here(engine));
  assert.equal(engine.executeCommand('military.arena', `post:put:hunt:${far.id}:1:low`).errorCode, 'notice.away');
});

test('someone out on the job cannot be asked along', () => {
  for (const seed of seeds) {
    const engine = newGame({ seed });
    market(engine, `post:put:item:${FANG}:1:high`);
    for (let i = 0; i < 15 && engine.state.notices.list[0].status === 'open'; i += 1) pass(engine, 1);
    const [entry] = engine.state.notices.list;
    if (entry?.status !== 'taken' || entry.takerId === 0) continue;
    assert.match(companionTerms(engine.state, entry.takerId).refusalVi, /tờ thưởng/);
    assert.equal(market(engine, `post:cancel:${entry.id}`).errorCode, 'notice.taken');
    return;
  }
  assert.fail('nobody from the city ever took the notice');
});
