import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import {
  APPRAISAL_LEVEL_POINTS,
  APPRAISAL_QI_COST,
  appraisalProgress,
  canSeeThrough,
  npcConstitutionHelp,
} from '../src/modules/appraisal.js';
import { CONSTITUTIONS, constitutionStatLines, findConstitution, playerConstitutionView } from '../src/modules/constitutions.js';
import { allLocalNpcs, localNpcsForCity } from '../src/modules/local-npcs.js';

const newGame = () => SimEngine.createNew({ campaignId: 'appraisal', name: 'Thử', seed: 77 });
const codeOf = (tier) => CONSTITUTIONS.find((item) => item.tier === tier).code;
const studyMany = (state, count) => {
  state.player.appraisal = { people: allLocalNpcs().slice(-count).map((person) => person.id) };
};
const rowOf = (engine, key) => engine.getScreen('social.heroes').sections[0].rows.find((row) => row.key === key);
const bodyDetail = (row) => row.details.find((detail) => detail.label === 'Thể chất');

test('constitution stats list exact numbers and skip neutral effects', () => {
  assert.deepEqual(constitutionStatLines(findConstitution('clear_bone')), ['Tốc độ tu luyện +2%', 'Thể lực tối đa −3']);
  assert.deepEqual(constitutionStatLines(findConstitution('light_body')), ['Chiến lực −1', 'Thể lực tối đa +4', 'Mệt mỏi tích lũy −10%']);
  assert.deepEqual(constitutionStatLines(findConstitution('turbid_body')), ['Thể lực tối đa +3', 'Đan độc tích lũy +12%']);
});

test('the player sees exact stats only once the body is awake', () => {
  const engine = newGame();
  engine.state.player.constitutionCode = 'clear_bone';
  assert.equal(engine.getScreen('self.cultivation').characterSheet.constitution.stats.length, 2);
  engine.state.player.constitutionCode = CONSTITUTIONS.find((item) => item.awakenRealm >= 2).code;
  assert.deepEqual(playerConstitutionView(engine.state).stats, []);
});

test('levels follow the point table and unlock rare, then sacred bodies', () => {
  const { state } = newGame();
  const levelAt = (points) => { studyMany(state, points); return appraisalProgress(state).level; };
  APPRAISAL_LEVEL_POINTS.forEach((points, index) => {
    if (points > 0) assert.equal(levelAt(points - 1), index);
    assert.equal(points > 0 ? levelAt(points) : appraisalProgress(newGame().state).level, index + 1);
  });
  studyMany(state, APPRAISAL_LEVEL_POINTS[2]);
  assert.equal(canSeeThrough(state, codeOf('rare')), true);
  assert.equal(canSeeThrough(state, codeOf('sacred')), false);
  studyMany(state, APPRAISAL_LEVEL_POINTS[4]);
  assert.equal(canSeeThrough(state, codeOf('sacred')), true);
});

test('studied relics also count toward the skill', () => {
  const { state } = newGame();
  state.player.craftEvo = { appraisals: { 9: { stage: 'examined' }, 35: { stage: 'understood' } } };
  assert.equal(appraisalProgress(state).points, 3);
});

test('help for a hidden body never leaks its name or tier', () => {
  const { state } = newGame();
  for (const tier of ['rare', 'sacred']) {
    const item = findConstitution(codeOf(tier));
    const hidden = npcConstitutionHelp(state, { npcId: 1, code: item.code, isKnown: false, isHere: true });
    assert.equal(hidden.lines.some((line) => line.includes(item.descVi) || line.includes(item.trait.plusVi)), false);
    const known = npcConstitutionHelp(state, { npcId: 1, code: item.code, isKnown: true, isHere: true });
    assert.ok(known.lines[0].includes(item.descVi));
  }
  const rare = npcConstitutionHelp(state, { npcId: 1, code: codeOf('rare'), isKnown: false, isHere: true });
  const sacred = npcConstitutionHelp(state, { npcId: 1, code: codeOf('sacred'), isKnown: false, isHere: true });
  assert.deepEqual(rare, sacred, 'hidden tiers read the same');
});

test('studying a person costs qi, counts once, and leaves RNG and time alone', () => {
  const engine = newGame();
  const [person] = localNpcsForCity(engine.state.player.currentCityId);
  const help = bodyDetail(rowOf(engine, `local:${person.id}`)).help;
  assert.equal(help.command.id, `appraise:${person.id}`);
  const { rngState, clock: { dayIndex }, cultivation: { spiritQi } } = structuredClone(engine.state);

  const first = engine.executeCommand('social.heroes', help.command.id);
  assert.equal(first.ok, true, first.message);
  assert.equal(engine.state.cultivation.spiritQi, spiritQi - APPRAISAL_QI_COST);
  assert.equal(engine.state.rngState, rngState);
  assert.equal(engine.state.clock.dayIndex, dayIndex);
  assert.equal(appraisalProgress(engine.state).points, 1);
  assert.equal(bodyDetail(rowOf(engine, `local:${person.id}`)).help.command, null);

  const again = engine.executeCommand('social.heroes', help.command.id);
  assert.equal(again.ok, false);
  assert.equal(engine.state.cultivation.spiritQi, spiritQi - APPRAISAL_QI_COST);
});

test('studying is refused for absent people, unknown ids, and empty qi', () => {
  const engine = newGame();
  const here = engine.state.player.currentCityId;
  const away = allLocalNpcs().find((person) => person.cityId !== here);
  assert.equal(engine.executeCommand('social.heroes', `appraise:${away.id}`).ok, false);
  assert.equal(engine.executeCommand('social.heroes', 'appraise:nope').ok, false);
  engine.state.cultivation.spiritQi = APPRAISAL_QI_COST - 1;
  assert.equal(engine.executeCommand('social.heroes', `appraise:${localNpcsForCity(here)[0].id}`).ok, false);
  assert.equal(engine.state.cultivation.spiritQi, APPRAISAL_QI_COST - 1);
  assert.equal(appraisalProgress(engine.state).points, 0);
});

test('a skilled appraiser sees a stranger hero, and the skill survives a save', () => {
  const engine = newGame();
  const hiddenRow = engine.getScreen('social.heroes').sections[0].rows
    .find((row) => row.key.startsWith('hero:') && bodyDetail(row).value === 'Chưa nhìn ra');
  assert.ok(hiddenRow);
  studyMany(engine.state, APPRAISAL_LEVEL_POINTS[4]);
  const reloaded = SimEngine.fromJson(engine.toJson());
  const row = rowOf(reloaded, hiddenRow.key);
  assert.notEqual(bodyDetail(row).value, 'Chưa nhìn ra');
  assert.ok(row.details.some((detail) => detail.label === 'Đặc tính'));
  assert.equal(bodyDetail(row).help.command, null, 'a master has nothing left to train');
});

test('opening screens does not write appraisal state into a save', () => {
  const engine = newGame();
  engine.getScreen('social.heroes');
  engine.getScreen('self.cultivation');
  assert.equal('appraisal' in engine.state.player, false);
});
