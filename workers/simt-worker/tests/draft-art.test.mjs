import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readdir } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { ARENA_CHALLENGES, HERO_NPCS } from '../src/modules/character-data.js';
import { MONSTER_FAMILIES, WILD_LAIRS, buildWildPack } from '../src/modules/bestiary-data.js';
import { BASIC_SKILLS } from '../src/modules/skills/catalog.js';
import { BEAST_SPECIES } from '../src/modules/spirit-beasts.js';
import { WILD_FLAMES, flameArtCode } from '../src/modules/flame-tribulation.js';
import { heirPortrait, rivalPortrait } from '../src/modules/local-npcs.js';
import { MYSTIC_REALMS } from '../src/core/world-data.js';
import { REALM_ART_CODES, realmArtCode } from '../src/modules/realms-screen.js';
import { GATE_ART_CODES, gateArtCode } from '../src/modules/gates.js';

const DRAFT_DIRS = [
  '../art-src/icons/drafts',
  '../art-src/portraits/drafts',
  '../art-src/creatures/drafts',
  '../art-src/skills/drafts',
];

async function exists(rel) {
  await access(new URL(rel, import.meta.url));
}

test('Used draft folders stay empty so finished art is not processed twice', async () => {
  for (const dir of DRAFT_DIRS) {
    let names;
    try {
      names = await readdir(new URL(dir, import.meta.url));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    assert.deepEqual(names.filter((name) => !name.startsWith('.')), [], dir);
  }
});

test('Published creature, skill, heir, and rival art matches the game codes', async () => {
  for (const hero of HERO_NPCS) {
    await exists(`../public/assets/scenes/portraits/${hero.code}.webp`);
    await exists(`../public/assets/scenes/portraits/bust/${hero.code}.webp`);
  }
  for (const id of [1, 2, 3, 4, 5, 6]) {
    const portrait = rivalPortrait({ id });
    await exists(`../public/assets/scenes/portraits/${portrait}.webp`);
    await exists(`../public/assets/scenes/portraits/bust/${portrait}.webp`);
    const heir = heirPortrait({ id });
    await exists(`../public/assets/scenes/portraits/${heir}.webp`);
    await exists(`../public/assets/scenes/portraits/bust/${heir}.webp`);
  }
  for (const skill of BASIC_SKILLS) await exists(`../public/assets/skills/${skill.code}.webp`);
  for (const hero of HERO_NPCS) await exists(`../public/assets/skills/${hero.skillCode}.webp`);
  for (const family of MONSTER_FAMILIES) await exists(`../public/assets/creatures/${family.code}.webp`);
  for (const challenge of ARENA_CHALLENGES) await exists(`../public/assets/creatures/${challenge.code}.webp`);
  for (const flame of WILD_FLAMES) await exists(`../public/assets/creatures/${flame.code}.webp`);
  for (const code of Object.keys(BEAST_SPECIES)) await exists(`../public/assets/creatures/species_${code}.webp`);
  assert.equal(flameArtCode('lotus_frost_fusion'), 'azure_lotus_flame');
});

test('Bestiary, lair, arena, and rival rows carry the published art code', () => {
  const engine = SimEngine.createNew({ campaignId: 'draft-art', name: 'Lâm Trần', scenarioCode: '184', seed: 77 });
  const chronicle = engine.getScreen('world.chronicle');
  const family = chronicle.sections.flatMap((section) => section.rows || []).find((row) => row.key === `family:${MONSTER_FAMILIES[0].code}`);
  const lair = chronicle.sections.flatMap((section) => section.rows || []).find((row) => row.key === `lair:${WILD_LAIRS[0].code}`);
  assert.equal(family?.art, MONSTER_FAMILIES[0].code);
  assert.equal(lair?.art, WILD_LAIRS[0].familyCode);

  const arena = engine.getScreen('military.arena');
  const foe = arena.sections.flatMap((section) => section.rows || []).find((row) => row.title === ARENA_CHALLENGES[0].nameVi);
  assert.equal(foe?.art, ARENA_CHALLENGES[0].code);
  const hunt = arena.sections.flatMap((section) => section.rows || []).find((row) => String(row.key || '').startsWith('hunt:'));
  assert.ok(hunt?.art);

  const ranking = engine.getScreen('society.rankings').sections.find((section) => section.viewMode === 'RankingBoard');
  const rival = ranking?.rows?.find((row) => row.title === 'Thẩm Vạn Tam');
  assert.equal(rival?.portrait, 'rival_kim_ngoc');

  const pack = buildWildPack(engine.state, { biomeInfo: { code: 'forest', element: 'mộc' }, step: 1 });
  assert.ok(pack.length > 0);
  assert.ok(pack.every((unit) => unit.art === unit.code.replace(/_(minion|elite|boss)$/, '')));
});

test('Published mystic realm and rift gate artworks cover all realms and gates', async () => {
  for (const code of [...REALM_ART_CODES, ...GATE_ART_CODES]) {
    await exists(`../public/assets/scenes/realms/${code}.webp`);
  }
  const realmCodes = new Set(REALM_ART_CODES);
  for (const realm of MYSTIC_REALMS) {
    assert.ok(realmCodes.has(realmArtCode(realm)), `invalid realm art for ${realm.code}`);
  }
  const gateCodes = new Set(GATE_ART_CODES);
  const engine = SimEngine.createNew({ campaignId: 'realm-art', name: 'Lâm Trần', scenarioCode: '184', seed: 91 });
  const screen = engine.getScreen('world.realms');
  const cardRows = screen.sections
    .flatMap((section) => section.rows || [])
    .filter((row) => String(row.key || '').startsWith('realm:') || String(row.key || '').startsWith('gate:'));
  assert.ok(cardRows.length >= MYSTIC_REALMS.length);
  for (const row of cardRows) {
    assert.ok(realmCodes.has(row.art) || gateCodes.has(row.art), `missing/invalid art on ${row.key}: ${row.art}`);
  }
  assert.ok(gateCodes.has(gateArtCode({ isRedGate: true, titleVi: 'Huyết Môn' })));
});
