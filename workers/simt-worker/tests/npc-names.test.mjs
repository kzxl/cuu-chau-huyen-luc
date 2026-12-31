import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES } from '../src/core/world-data.js';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { governorOf } from '../src/modules/local-npcs.js';

const HERO_ALIASES = [
  'Vân Tiêu Chân Nhân',
  'Thanh Long Kiếm Tôn',
  'Hư Không Đạo Tôn',
  'Huyết Sát Ma Tôn',
  'Chu Tước Cầm Tôn',
  'Nguyệt Hoa Tiên Tử',
  'Thái Huyền Thiên Sư',
  'Bạch Long Kiếm Khách',
  'Bắc Huyền Điện Chủ',
  'Thanh Hư Kiếm Chủ',
  'Bích Hải Long Vương',
  'U Minh Quỷ Sư',
  'Dược Vương Lão Tổ',
  'Thiên Cơ Linh Nữ',
  'Tuyết Hải Chiến Thần',
  'Phượng Hoàng Hỏa Sư',
  'Lôi Trạch Cuồng Nhân',
  'Thủy Linh Thánh Nữ',
  'Doanh Châu Đan Tôn',
  'Vạn Yêu Tôn Chủ',
];

function newGame() {
  return SimEngine.createNew({ campaignId: 'names', name: 'Lâm Trần', scenarioCode: '184', seed: 19 });
}

test('Each famous hero has a personal name and keeps the old epithet as alias', () => {
  assert.equal(HERO_NPCS.length, HERO_ALIASES.length);
  const names = new Set();
  for (const hero of HERO_NPCS) {
    assert.equal(hero.aliasVi, HERO_ALIASES[hero.id - 1], hero.code);
    assert.ok(hero.nameVi && hero.nameVi !== hero.aliasVi, hero.code);
    assert.ok(hero.titleVi && hero.titleVi !== hero.nameVi, hero.code);
    assert.equal(names.has(hero.nameVi), false, hero.nameVi);
    names.add(hero.nameVi);
  }
});

test('Hero cards show the personal name, the alias, and the title in details', () => {
  const engine = newGame();
  const rows = engine.getScreen('social.heroes').sections[0].rows.filter((row) => String(row.key).startsWith('hero:'));
  assert.equal(rows.length, HERO_NPCS.length);
  for (const hero of HERO_NPCS) {
    const row = rows.find((item) => item.key === `hero:${hero.id}`);
    assert.equal(row.title, hero.nameVi);
    assert.equal(row.subtitle, hero.aliasVi);
    assert.equal(row.cells[0].includes(hero.nameVi), true);
    assert.ok(row.details.some((item) => item.label === 'Biệt hiệu' && item.value === hero.aliasVi));
    assert.ok(row.details.some((item) => item.label === 'Danh hiệu' && item.value === hero.titleVi));
  }
});

test('Every city governor is shown by personal name, with the public epithet as alias', () => {
  const names = new Set();
  for (const city of CITIES) {
    const governor = governorOf(city.id);
    assert.ok(governor.nameVi, city.nameVi);
    assert.ok(governor.aliasVi, city.nameVi);
    assert.notEqual(governor.nameVi, governor.aliasVi, city.nameVi);
    assert.equal(governor.aliasVi, city.governorNameVi, city.nameVi);
    assert.equal(names.has(governor.nameVi), false, governor.nameVi);
    names.add(governor.nameVi);
  }
  assert.equal(governorOf(4).id, 10);
  assert.equal(governorOf(5).id, 7);
  assert.equal(governorOf(7).id, 9);
});

test('An old save that stored the epithet shows the personal name again', () => {
  const engine = newGame();
  const hero = HERO_NPCS[0];
  engine.state.social.retainers.push({
    npcId: hero.id,
    nameVi: hero.aliasVi,
    titleVi: hero.titleVi,
    loyalty: 80,
  });
  engine.state.worldSim.lineage.spouseNpcId = 6;
  engine.state.worldSim.lineage.spouseNameVi = HERO_NPCS[5].aliasVi;
  engine.state.worldSim.letters = [{
    id: 1,
    senderNpcId: hero.id,
    senderNameVi: hero.aliasVi,
    subjectVi: 'Thư cũ',
    bodyVi: 'Giữ nguyên câu chữ cũ.',
    giftCash: 0,
    claimed: true,
    dayIndex: 0,
  }];
  const loaded = SimEngine.fromSnapshot(engine.serialize());
  const network = loaded.getScreen('social.letters');
  const retainer = network.sections.flatMap((section) => section.rows || []).find((row) => row.title === hero.nameVi || row.cells?.[0] === hero.nameVi);
  assert.ok(retainer, 'retainer row uses the personal name');
  const letter = network.sections.flatMap((section) => section.rows || []).find((row) => row.key === 'letter:1');
  assert.equal(letter.cells[0], hero.nameVi);
  assert.equal(letter.text, 'Giữ nguyên câu chữ cũ.');
  const lineage = loaded.getScreen('lineage.family');
  const spouseLine = JSON.stringify(lineage);
  assert.equal(spouseLine.includes(HERO_NPCS[5].nameVi), true);
  assert.equal(spouseLine.includes(`Đạo lữ: ${HERO_NPCS[5].aliasVi}`), false);
});
