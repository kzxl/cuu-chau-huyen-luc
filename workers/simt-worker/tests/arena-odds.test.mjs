import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { ARENA_CHALLENGES } from '../src/modules/character-data.js';
import { computeCombatBreakdown, fightFoe, foeOdds, renderArenaScreen, warForTier } from '../src/modules/character-power.js';

/** A character fresh into the realm: starting attributes and gear, full qi. */
function fighter(realmTier, { seed = 1, startCityId = 5 } = {}) {
  const engine = SimEngine.createNew({ campaignId: 'odds', name: 'Lâm Trần', scenarioCode: '184', seed, startCityId });
  engine.state.cultivation.realmTier = realmTier;
  engine.state.cultivation.spiritQi = 100;
  return engine;
}
const kingsRows = (engine) => engine.getScreen('military.arena').sections.find((s) => s.heading === 'Yêu Vương các phương').rows;

test('the odds on screen are the odds of the fight', () => {
  for (const [tier, stance] of [[1, 'qi'], [2, 'steady'], [3, 'qi'], [4, 'qi']]) {
    const foe = ARENA_CHALLENGES[tier === 2 ? 0 : tier];
    const { state } = fighter(tier);
    const shown = foeOdds(state, foe)[stance];
    let wins = 0;
    for (let i = 0; i < 200; i += 1) {
      const trial = structuredClone(state);
      trial.rngState = 1000 + i * 7919;
      if (fightFoe(trial, foe, stance).won) wins += 1;
    }
    assert.ok(Math.abs(wins / 2 - shown) <= 10, `${foe.nameVi} ${stance}: shown ${shown}%, won ${wins / 2}%`);
  }
});

test('looking at the odds changes nothing in the save', () => {
  const { state } = fighter(3);
  state.cultivation.daoPath = 'alchemy';
  const before = JSON.stringify(state);
  for (const foe of ARENA_CHALLENGES) foeOdds(state, foe);
  renderArenaScreen(state);
  assert.equal(JSON.stringify(state), before);
});

test('a stance the player cannot use has no odds', () => {
  const { state } = fighter(1);
  state.cultivation.spiritQi = 5;
  const odds = foeOdds(state, ARENA_CHALLENGES[0]);
  assert.equal(odds.qi, null);
  assert.equal(odds.path, null);
  assert.ok(Number.isInteger(odds.steady) && Number.isInteger(odds.fierce));
});

test('each king is a fair fight at its own realm and out of reach one realm below', () => {
  const realmOfKing = [1, 1, 2, 3, 4, 5];
  ARENA_CHALLENGES.forEach((king, index) => {
    const own = foeOdds(fighter(realmOfKing[index]).state, king).qi;
    const below = foeOdds(fighter(realmOfKing[index] - 1).state, king).qi;
    assert.ok(own >= 30 && own <= 70, `${king.nameVi}: ${own}%`);
    assert.ok(below <= 15, `${king.nameVi} one realm lower: ${below}%`);
  });
});

test('warForTier gives an even fight in the steady stance at every realm', () => {
  for (let tier = 0; tier <= 5; tier += 1) {
    const { steady } = foeOdds(fighter(tier).state, { code: 'x', nameVi: 'x', dangerLevel: tier + 1, element: 'thổ', recommendedWar: warForTier(tier) });
    assert.ok(steady >= 30 && steady <= 70, `tier ${tier}: ${steady}%`);
  }
});

test('a king is fought only in its own city, and returns 60 days after a defeat', () => {
  const away = fighter(1, { startCityId: 1 });
  const refused = away.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(refused.errorCode, 'arena.away');
  assert.match(refused.message, /Hoàng Sa Phù Khôi trấn ở /);
  const [farRow] = kingsRows(away);
  assert.deepEqual([farRow.commands.length, farRow.focusCityId], [0, 5]);
  assert.match(farRow.flag.text, /thắng ~\d+%/);

  const here = fighter(5);
  const [nearRow] = kingsRows(here);
  assert.deepEqual(nearRow.commands.filter((c) => c.isQuick).length, 1);
  const won = here.executeCommand('military.arena', 'fight:1:qi');
  assert.equal(won.ok, true, won.message);
  assert.match(won.message, /Hạ Hoàng Sa Phù Khôi/);
  assert.equal(here.executeCommand('military.arena', 'fight:1:qi').errorCode, 'arena.cooldown');
  assert.equal(here.state.arena.challengeCooldowns[1] - here.state.arena.lastChallengeDay, 60);
});

test('the power line on the screen adds up to the total', () => {
  const { state } = fighter(4);
  state.cultivation.daoPath = 'sword';
  const screen = renderArenaScreen(state);
  assert.match(screen.statusLine, /^Chiến lực \d+$/);
  const line = screen.adviceNotes?.[0] ?? '';
  const [, total, parts] = line.match(/^Chiến lực (\d+) = (.*)$/);
  const sum = parts.replace(/\([^)]*\)/g, '').match(/[+-]?\s*[^\d+-]*\d+/g).reduce((acc, part) => acc + (part.trim().startsWith('-') ? -1 : 1) * Number(part.match(/\d+/)[0]), 0);
  assert.equal(Number(total), computeCombatBreakdown(state).total);
  assert.equal(sum, Number(total), line);
  assert.equal(screen.statusLine, `Chiến lực ${total}`);
  assert.deepEqual(screen.statusTip, [line]);
  assert.equal(screen.metrics[0].hint, '');
  assert.match(screen.metrics[0].tip?.[0] ?? '', /Võ /);
});
