import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS, getNpcPersona } from '../src/modules/character-data.js';
import { computeCombatBreakdown, foeOdds } from '../src/modules/character-power.js';
import { localNpcsForCity } from '../src/modules/local-npcs.js';
import { companionTerms, renderPartySection, riskCompanion, tickParty } from '../src/modules/party.js';

const newGame = ({ seed = 3, startCityId = 5 } = {}) => {
  const engine = SimEngine.createNew({ campaignId: 'party', name: 'Lâm Trần', scenarioCode: '184', seed, startCityId });
  engine.state.ledger.liquid = 5000;
  engine.state.player.stamina = 100;
  return engine;
};
const here = (engine) => engine.state.player.currentCityId;
const townsfolk = (engine) => localNpcsForCity(here(engine)).filter((p) => !p.placeKind && !p.isGovernor);
const guardHere = (engine) => townsfolk(engine).find((p) => p.role === 'guard');
const partyCommand = (engine, action, npcId) => engine.executeCommand('military.arena', `party:${action}:${npcId}`);
/** Moves a hero next to the player and sets how close they are. */
function meetHero(engine, hero, affinity) {
  engine.state.worldSim.npcLocations[hero.id] = here(engine);
  engine.state.social.affinity[hero.id] = affinity;
}
const heroOf = (persona, state) => HERO_NPCS.find((hero) => getNpcPersona(hero.id).code === persona && !companionTerms(state, hero.id).refusalVi.startsWith('Đang'));

test('a hired guard costs a fee once and adds power in the field, not in duels', () => {
  const engine = newGame();
  const { state } = engine;
  const guard = guardHere(engine);
  const alone = computeCombatBreakdown(state).total;
  const cash = state.ledger.liquid;
  const { fee, power } = companionTerms(state, guard.id);
  assert.ok(fee > 0 && power > 0);

  const joined = partyCommand(engine, 'invite', guard.id);
  assert.equal(joined.ok, true, joined.message);
  assert.equal(state.ledger.liquid, cash - fee);
  assert.equal(computeCombatBreakdown(state, { withParty: true }).total, alone + power);
  assert.equal(computeCombatBreakdown(state).total, alone);
  const arena = engine.getScreen('military.arena');
  assert.match(arena.statusLine, /^Chiến lực \d+$/);
  assert.match(arena.adviceNotes?.[0] ?? '', new RegExp(`Đồng hành ${power}`));
  assert.equal(partyCommand(engine, 'invite', guard.id).errorCode, 'party.refused');
});

test('keepers and governors stay at their post, strangers in other cities cannot be asked', () => {
  const engine = newGame({ startCityId: 1 });
  const people = localNpcsForCity(here(engine));
  assert.match(companionTerms(engine.state, people.find((p) => p.placeKind).id).refusalVi, /trông quán/);
  assert.match(companionTerms(engine.state, people.find((p) => p.isGovernor).id).refusalVi, /Bận việc/);
  assert.match(companionTerms(engine.state, localNpcsForCity(5)[0].id).refusalVi, /Không ở thành này/);
});

test('heroes want friendship first; friends come for free and take a smaller share', () => {
  const engine = newGame();
  const { state } = engine;
  state.cultivation.realmTier = 5;
  const hero = heroOf('righteous', state) ?? HERO_NPCS[0];
  meetHero(engine, hero, 0);
  assert.match(companionTerms(state, hero.id).refusalVi, /cần hảo cảm \d+ \(đang 0\)/);
  meetHero(engine, hero, 40);
  const known = companionTerms(state, hero.id);
  assert.equal(known.refusalVi, '');
  assert.ok(known.fee > 0);
  meetHero(engine, hero, 50);
  const friend = companionTerms(state, hero.id);
  assert.equal(friend.fee, 0);
  assert.ok(friend.sharePct < known.sharePct);

  state.cultivation.realmTier = 0;
  if (state.worldSim.npcStates[hero.id].realmTier > 1) assert.match(companionTerms(state, hero.id).refusalVi, /Tu vi cao hơn/);
});

test('two people at most, and a disciple is not counted twice', () => {
  const engine = newGame();
  const { state } = engine;
  for (const person of townsfolk(engine)) state.social.affinity[person.id] = 60;
  const [a, b, c] = townsfolk(engine);
  assert.equal(partyCommand(engine, 'invite', a.id).ok, true);
  assert.equal(partyCommand(engine, 'invite', b.id).ok, true);
  assert.match(partyCommand(engine, 'invite', c.id).message, /Đã đủ 2 người/);

  const hero = HERO_NPCS[0];
  const other = newGame();
  other.state.social.retainers.push({ npcId: hero.id, loyalty: 70 });
  meetHero(other, hero, 100);
  assert.match(companionTerms(other.state, hero.id).refusalVi, /môn đồ/);
});

test('a won bounty is shared, and winning together brings people closer up to a limit', () => {
  const engine = newGame();
  const { state } = engine;
  state.player.attributes.war = 400;
  const guard = guardHere(engine);
  partyCommand(engine, 'invite', guard.id);
  const { sharePct } = state.party.members[0];
  const hunt = state.hunts.list.find((h) => h.cityId === here(engine));
  const cash = state.ledger.liquid;
  const won = engine.executeCommand('military.arena', `hunt:${hunt.id}:steady`);
  const share = Math.round((hunt.reward.cash * sharePct) / 100);
  assert.match(won.message, new RegExp(`Chia phần: ${guard.nameVi} ${share} linh thạch`));
  assert.ok(state.ledger.liquid <= cash + hunt.reward.cash - share);
  assert.equal(state.social.affinity[guard.id], 2);
  state.party.members[0].bond = 10;
  engine.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(state.social.affinity[guard.id], 2);
});

test('odds shown with a companion are the odds with that power', () => {
  const engine = newGame();
  const { state } = engine;
  state.cultivation.realmTier = 1;
  state.cultivation.spiritQi = 100;
  const foe = { code: 'x', nameVi: 'x', dangerLevel: 2, element: 'thổ', recommendedWar: 66 };
  const alone = foeOdds(state, foe).qi;
  partyCommand(engine, 'invite', guardHere(engine).id);
  const together = foeOdds(state, foe).qi;
  assert.ok(together > alone && together - alone <= 40, `${alone}% -> ${together}%`);
});

test('rifts and the wilds share loot too, and a lost floor puts companions at risk', () => {
  const run = (enter, step, war, seed) => {
    const engine = newGame({ seed });
    engine.state.player.attributes.war = war;
    partyCommand(engine, 'invite', guardHere(engine).id);
    const messages = [enter(engine)];
    for (let i = 0; i < 12 && engine.state.activeSession; i += 1) messages.push(step(engine));
    assert.ok(messages.every((m) => m.ok), messages.at(-1).message);
    assert.equal(engine.state.activeSession, null);
    return { engine, text: messages.map((m) => m.message).join(' '), last: messages.at(-1) };
  };
  const enterGate = (engine) => engine.executeCommand('world.realms', `gate:enter:${engine.state.worldSim.gates.find((g) => !g.isRedGate && !g.hasDoubleDungeon).id}`);
  const strikeGate = (engine) => engine.executeCommand('world.realms', 'gate:act:advance');
  const enterWild = (engine) => engine.executeCommand('world.map', `wild:enter:city:${here(engine)}`);
  const strikeWild = (engine) => {
    const choices = engine.state.activeSession.choices.map((c) => c.commandId);
    const bold = ['wild:act:fight', 'wild:act:advance_deep', 'wild:act:force_gather', 'wild:act:rescue_trap'].find((id) => choices.includes(id));
    return engine.executeCommand('world.chronicle', bold ?? choices[0]);
  };
  const gateRun = run(enterGate, strikeGate, 600, 3);
  assert.match(gateRun.text, /Đã phong ấn /);
  assert.match(String(gateRun.last.completedSession?.rewardVi || ''), /Chia phần:/);
  const gateEnd = gateRun.last.completedSession?.beats?.at(-1);
  assert.equal(gateEnd?.phaseVi, 'Hồi Kết');
  assert.match(String(gateEnd?.textVi || ''), /^Đã phong ấn .+\.$/);
  assert.doesNotMatch(String(gateEnd?.textVi || ''), /linh thạch|Tu Vi/);
  assert.match(String(gateEnd?.deltaVi || ''), /linh thạch/);
  assert.doesNotMatch(String(gateEnd?.deltaVi || ''), /Thu \d+/);
  const wildRun = run(enterWild, strikeWild, 600, 3);
  assert.match(wildRun.text, /Kết thúc /);
  assert.match(String(wildRun.last.completedSession?.rewardVi || ''), /Chia phần:/);

  const hurt = [1, 2, 3, 4, 5, 6].map((seed) => run(enterGate, strikeGate, 1, seed)).filter(({ text }) => /bị thương, phải dừng bước/.test(text));
  assert.ok(hurt.length > 0);
  assert.ok(hurt.every(({ engine }) => engine.state.party.members.length === 0 && engine.state.party.wounded.length === 1));
});

function wounded(engine) {
  const guard = guardHere(engine);
  partyCommand(engine, 'invite', guard.id);
  let note = '';
  while (!note) note = riskCompanion(engine.state, 'hang yêu');
  assert.match(note, new RegExp(`${guard.nameVi} bị thương`));
  assert.equal(engine.state.party.members.length, 0);
  return guard;
}

test('paying for medicine is remembered, and only asked for once', () => {
  const engine = newGame();
  const guard = wounded(engine);
  engine.state.social.affinity[guard.id] = 20;
  assert.ok(engine.getScreen('world.realms').sections.flatMap((s) => s.rows).some((r) => r.commands.some((c) => c.id === `party:care:${guard.id}`)));
  assert.deepEqual(engine.getMapScene().signals.wounded.map((w) => w.npcId), [guard.id]);
  const cash = engine.state.ledger.liquid;
  assert.equal(partyCommand(engine, 'care', guard.id).ok, true);
  assert.ok(engine.state.ledger.liquid < cash);
  assert.equal(engine.state.social.affinity[guard.id], 28);
  assert.equal(partyCommand(engine, 'care', guard.id).errorCode, 'party.no_care');
  engine.advanceDays(6);
  assert.equal(engine.state.social.affinity[guard.id], 28);
  assert.match(companionTerms(engine.state, guard.id).refusalVi, /dưỡng thương/);
  engine.advanceDays(8);
  assert.equal(companionTerms(engine.state, guard.id).refusalVi, '');
});

test('leaving a wounded companion alone costs their goodwill once', () => {
  const engine = newGame();
  const guard = wounded(engine);
  engine.state.social.affinity[guard.id] = 20;
  engine.advanceDays(6);
  assert.equal(engine.state.social.affinity[guard.id], 8);
  engine.advanceDays(3);
  assert.equal(engine.state.social.affinity[guard.id], 8);
  assert.ok(engine.state.worldSim.worldFeed.some((entry) => entry.titleVi === 'Người giúp ngươi lạnh lòng'));
});

test('companions travel along: heroes and townspeople stand where the player stands', () => {
  const engine = newGame();
  const { state } = engine;
  const hero = heroOf('martial', state) ?? HERO_NPCS[0];
  state.cultivation.realmTier = 5;
  meetHero(engine, hero, 60);
  const guard = guardHere(engine);
  assert.equal(partyCommand(engine, 'invite', hero.id).ok, true);
  assert.equal(partyCommand(engine, 'invite', guard.id).ok, true);
  const home = here(engine);
  state.player.currentCityId = 45;
  engine.advanceDays(3);

  const cities = engine.getMapScene().cities;
  const namesIn = (cityId) => cities.find((c) => c.id === cityId).presentHeroes.filter((p) => p.isCompanion).map((p) => p.id).sort();
  assert.deepEqual(namesIn(45), [hero.id, guard.id].sort());
  assert.deepEqual(namesIn(home), []);
  assert.ok(!cities.find((c) => c.id === home).presentHeroes.some((p) => p.id === guard.id));
  assert.equal(engine.executeCommand('social.heroes', `local_chat:${guard.id}`).ok, true);

  engine.advanceDays(15);
  assert.equal(state.party.members.length, 0);
  assert.match(companionTerms(state, hero.id).refusalVi, /Không ở|còn nghỉ/);
});

test('reading the list changes nothing; saves keep the party; a new life starts alone', () => {
  const engine = newGame();
  const before = JSON.stringify(engine.state);
  const section = renderPartySection(engine.state);
  assert.equal(section.heading, 'Người đi cùng (0/2)');
  assert.ok(section.rows.length >= 3 && section.rows.every((row) => row.isMore));
  assert.equal(JSON.stringify(engine.state), before);

  partyCommand(engine, 'invite', guardHere(engine).id);
  assert.deepEqual(SimEngine.fromJson(engine.toJson()).state.party, engine.state.party);
  const once = JSON.stringify(engine.state);
  tickParty(engine.state);
  assert.equal(JSON.stringify(engine.state), once);
});
