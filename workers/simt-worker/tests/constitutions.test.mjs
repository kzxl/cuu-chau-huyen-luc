import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { localNpcsForCity } from '../src/modules/local-npcs.js';
import { getEffectiveLifespan } from '../src/core/state.js';
import {
  CONSTITUTIONS,
  constitutionForHero,
  ensurePlayerConstitution,
  findConstitution,
  npcConstitutionDetails,
  playerConstitutionView,
  scaleFatigueGain,
  scaleHeartDemonGain,
} from '../src/modules/constitutions.js';

function newGame(seed = 77) {
  return SimEngine.createNew({ campaignId: `body-${seed}`, name: 'Lâm Trần', scenarioCode: '184', seed });
}

test('The world catalog holds many unique constitutions across rarity tiers', () => {
  assert.ok(CONSTITUTIONS.length >= 96, `only ${CONSTITUTIONS.length} constitutions`);
  assert.equal(new Set(CONSTITUTIONS.map((item) => item.code)).size, CONSTITUTIONS.length);
  assert.equal(new Set(CONSTITUTIONS.map((item) => item.nameVi)).size, CONSTITUTIONS.length);
  for (const tier of ['mortal', 'spirit', 'rare', 'sacred']) {
    assert.ok(CONSTITUTIONS.some((item) => item.tier === tier), tier);
  }
  assert.ok(CONSTITUTIONS.some((item) => item.awakenRealm >= 2));
  for (const item of CONSTITUTIONS) {
    assert.ok(item.trait?.nameVi && item.trait?.plusVi && item.trait?.minusVi, item.code);
    const fx = item.effects;
    const gained = fx.stamina > 0 || fx.exp > 0 || fx.breakthrough > 0 || fx.toxicity < 1 || fx.combat > 0 || fx.fatigue < 1 || fx.demon < 1 || fx.lifespan > 0;
    const cost = fx.stamina < 0 || fx.exp < 0 || fx.breakthrough < 0 || fx.toxicity > 1 || fx.combat < 0 || fx.fatigue > 1 || fx.demon > 1 || fx.lifespan < 0;
    assert.ok(gained && cost, item.code);
    if (item.tier === 'rare' || item.tier === 'sacred') {
      assert.ok(item.extraVi || item.special, item.code);
    }
  }
});

test('A new cultivator is born with one constitution, stable for the same seed', () => {
  const first = newGame(91);
  const second = newGame(91);
  const code = first.state.player.constitutionCode;
  assert.ok(findConstitution(code), code);
  assert.equal(second.state.player.constitutionCode, code);
  const sheet = first.getScreen('self.cultivation').characterSheet;
  assert.equal(sheet.attributes.find((attr) => attr.key === 'con').label, 'Căn cốt');
  assert.ok(sheet.constitution?.name);
  assert.match(sheet.constitution.name, /Thể|Cốt|Thân/);
  assert.ok(sheet.constitution.traitPlus);
  assert.ok(sheet.constitution.traitMinus);
});

test('Named heroes and city folk each carry a constitution', () => {
  for (const hero of HERO_NPCS) {
    const body = constitutionForHero(hero);
    assert.ok(findConstitution(body.code), hero.code);
  }
  const engine = newGame();
  const screen = engine.getScreen('social.heroes');
  const heroRow = screen.sections[0].rows.find((row) => row.key === 'hero:1');
  assert.ok(heroRow.details.some((item) => item.label === 'Thể chất'));
  assert.equal(heroRow.details.some((item) => item.label === 'Đặc tính'), false);
  const local = localNpcsForCity(engine.state.player.currentCityId)[0];
  assert.ok(findConstitution(local.constitutionCode), local.constitutionCode);
  const localRow = screen.sections[0].rows.find((row) => row.key === `local:${local.id}`);
  assert.ok(localRow.details.some((item) => item.label === 'Thể chất'));
  const localBody = findConstitution(local.constitutionCode);
  if (localBody.tier === 'rare' || localBody.tier === 'sacred') {
    assert.equal(localRow.details.some((item) => item.label === 'Đặc tính'), false);
  } else {
    assert.ok(localRow.details.some((item) => item.label === 'Đặc tính'));
  }
});

test('A sleeping sacred constitution stays hidden until its realm', () => {
  const engine = newGame();
  const sacred = CONSTITUTIONS.find((item) => item.tier === 'sacred' && item.awakenRealm >= 2);
  engine.state.player.constitutionCode = sacred.code;
  engine.state.cultivation.realmTier = 0;
  ensurePlayerConstitution(engine.state);
  const asleep = playerConstitutionView(engine.state);
  assert.equal(asleep.awakened, false);
  assert.equal(asleep.name, 'Thể chất đang ngủ');
  engine.state.cultivation.realmTier = sacred.awakenRealm;
  const awake = playerConstitutionView(engine.state);
  assert.equal(awake.awakened, true);
  assert.equal(awake.name, sacred.nameVi);
  assert.ok(awake.traitPlus);
  assert.ok(awake.specialLabel || awake.extra);
});

test('An awakened constitution changes combat when it carries a combat gift', () => {
  const engine = newGame();
  const gifted = CONSTITUTIONS.find((item) => (item.effects.combat ?? 0) >= 4 && item.awakenRealm === 0);
  const plain = CONSTITUTIONS.find((item) => item.code === 'mortal_body');
  engine.state.player.constitutionCode = plain.code;
  ensurePlayerConstitution(engine.state);
  const base = engine.getScreen('self.cultivation').characterSheet.effects.find((item) => item.label === 'Chiến lực').value;
  engine.state.player.constitutionCode = gifted.code;
  ensurePlayerConstitution(engine.state);
  const boosted = engine.getScreen('self.cultivation').characterSheet.effects.find((item) => item.label === 'Chiến lực').value;
  assert.ok(Number(boosted) > Number(base), `${boosted} <= ${base}`);
});

test('Rare special stats change fatigue, heart demon, and lifespan', () => {
  const engine = newGame();
  engine.state.player.constitutionCode = 'verdant_wood_body';
  ensurePlayerConstitution(engine.state);
  assert.equal(scaleFatigueGain(engine.state, 22), 19);
  engine.state.player.constitutionCode = 'greater_yin';
  engine.state.cultivation.realmTier = 1;
  ensurePlayerConstitution(engine.state);
  assert.equal(scaleHeartDemonGain(engine.state, 10), 8);
  engine.state.player.constitutionCode = 'dragon_blood';
  engine.state.cultivation.realmTier = 2;
  ensurePlayerConstitution(engine.state);
  const gifted = getEffectiveLifespan(engine.state).maxYears;
  engine.state.player.constitutionCode = 'mortal_body';
  ensurePlayerConstitution(engine.state);
  const plain = getEffectiveLifespan(engine.state).maxYears;
  assert.equal(gifted, plain + 4);
  const hidden = npcConstitutionDetails('sword_bone', false);
  assert.equal(hidden.length, 0);
  const shown = npcConstitutionDetails('sword_bone', true);
  assert.ok(shown.some((row) => row.label === 'Chỉ số đặc biệt'));
});
