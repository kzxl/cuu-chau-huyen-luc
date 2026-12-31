import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';

function newGame(id, seed = 17) {
  return SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed });
}

function screenCommands(screen) {
  return [...(screen.commands || []), ...(screen.sections || []).flatMap((s) => (s.rows || []).flatMap((r) => r.commands || []))];
}

test('starter step 1 is tu dao; first hint points to Be quan or Huyen Canh', () => {
  const e = newGame('declutter_starter');
  const journal = e.getScreen('self.journal');
  const starter = journal.sections.find((s) => String(s.heading || '').includes('Đạo Lộ Tân Thủ'));
  assert.ok(starter);
  assert.match(String(starter.rows[0].cells[0] || starter.rows[0].title || ''), /Tu đạo/i);
  assert.match(String(starter.rows[1].cells[0] || starter.rows[1].title || ''), /Phường Thị/i);
  assert.match(String(starter.rows[2].cells[0] || starter.rows[2].title || ''), /Kết giao|Trừ yêu/i);

  const hint = e.getHudState().starterGuide.hintVi;
  assert.match(hint, /Bế quan|Huyền Cảnh/i);
  assert.doesNotMatch(hint, /Phường Thị/);
});

test('new game cultivation screen does not offer choose_path before Luyen Khi', () => {
  const e = newGame('declutter_paths');
  assert.equal(e.state.cultivation.realmTier ?? 0, 0);
  const cult = e.getScreen('self.cultivation');
  const cmds = screenCommands(cult);
  assert.equal(cmds.filter((c) => String(c.id).startsWith('choose_path')).length, 0);

  const daoSec = cult.sections.find((s) => String(s.heading || '').includes('Con Đường Đạo Tu'));
  assert.ok(daoSec);
  assert.ok(daoSec.rows.length >= 8);
  for (const row of daoSec.rows) {
    assert.ok(row.isMore || row.isMuted);
    assert.equal((row.commands || []).filter((c) => String(c.id).startsWith('choose_path')).length, 0);
  }
});

test('Dao Than opens on the character sheet and keeps the long lists behind chips', async () => {
  const e = newGame('declutter_self');
  const cult = e.getScreen('self.cultivation');
  assert.equal(cult.defaultChip, 'tu');
  assert.deepEqual(cult.filterChips.map((c) => c.key), ['tu', 'path', 'destiny']);
  assert.equal(cult.sections.some((s) => /Pháp bảo đang mang|Đan dược & Linh vật/.test(s.heading || '')), false);
  assert.deepEqual(cult.metrics, [], 'realm and foundation live under the name, not in cards above it');
  assert.match(cult.characterSheet.footing, /^Căn cơ \d+% · Ngộ đạo \d+ · Tâm ma \d+ · Đan độc \d+$/);
  const self = cult.sections.find((s) => s.heading === 'Đạo thân');
  assert.ok(self);
  const text = JSON.stringify(self);
  assert.match(text, /Linh căn|Ngũ Hành/);
  assert.match(text, /Chiến lực/);
  assert.match(text, /Ý chí/);
  assert.match(text, /tuổi/);
  assert.match(text, /Danh vọng/);
  assert.match(text, /Tông môn/);
  const seclude = (cult.commands || []).find((c) => c.id === 'mystic:seclude:7');
  const train = (cult.commands || []).find((c) => c.id === 'train_root');
  assert.deepEqual(seclude?.tags, ['tu']);
  assert.deepEqual(train?.tags, ['destiny']);
  const visible = cult.sections.flatMap((s) => s.rows || []).filter((r) => (r.tags || []).includes('tu'));
  assert.ok(visible.length >= 4);
  assert.ok(visible.length <= 6);
  assert.ok(cult.sections.some((s) => (s.rows || []).some((r) => (r.tags || []).includes('destiny'))));

  e.state.cultivation.cultivationExp = 9999;
  const ready = e.getScreen('self.cultivation');
  assert.match(ready.recommendation, /^Đạo tâm \d+\/\d+$/);
  assert.ok(ready.adviceNotes?.some((line) => /Nền \d+/.test(line)));
  assert.doesNotMatch(ready.recommendation, /Nền |Hộ pháp|Chọn phương thức/);

  assert.equal(cult.layout, 'dao-than');
  const sheet = cult.characterSheet;
  assert.ok(sheet);
  assert.equal(sheet.attributes.length, 8);
  assert.deepEqual(sheet.attributes.map((a) => a.label), ['Chiến', 'Thống lĩnh', 'Trí tuệ', 'Chính sự', 'Mị lực', 'Ý chí', 'Căn cốt', 'Khí vận']);
  assert.deepEqual(sheet.bars.map((bar) => bar.label), ['Khí huyết', 'Mệt mỏi', 'Tu vi', 'Linh khí', 'Thọ nguyên']);
  assert.equal(sheet.bars[4].text.startsWith('còn '), true);
  assert.deepEqual(sheet.vitals.map((item) => item.label), ['Chiến lực', 'Lịch luyện', 'Linh thạch']);
  assert.ok(sheet.cityName);
  assert.deepEqual(sheet.root.elements.map((el) => el.label), ['Kim', 'Mộc', 'Thủy', 'Hỏa', 'Thổ']);
  assert.equal(sheet.root.elements.every((el) => el.lit === false), true);
  assert.equal(sheet.gear.length, 7);
  assert.equal(sheet.gear.every((g) => g.carried === false), true);
  const renderer = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');
  assert.match(renderer, /filter\(\(item\) => item\.carried\)/);
  assert.doesNotMatch(renderer, /isCompactLayout\(\) \? 'Trống'/);
  assert.equal(sheet.primary.id, 'mystic:seclude:7');
  assert.match(sheet.attributes.find((a) => a.key === 'wil').sources.join(' '), /Tu tập/);
});

test('mystic:purify appears once among cultivation commands and row commands combined', () => {
  const e = newGame('declutter_purify');
  const cult = e.getScreen('self.cultivation');
  const purify = screenCommands(cult).filter((c) => c.id === 'mystic:purify');
  assert.equal(purify.length, 1);
});

test('inventory chip label is Linh vat and key stays trade', () => {
  const e = newGame('declutter_inv');
  const inv = e.getScreen('self.inventory');
  const chip = inv.filterChips.find((c) => c.key === 'trade');
  assert.ok(chip);
  assert.equal(chip.label, 'Linh vật');
  assert.ok(inv.filterChips.length >= 4);
});

test('inventory lists carried goods and omits the item catalog', () => {
  const e = newGame('declutter_inv_bag');
  const inv = e.getScreen('self.inventory');
  assert.equal(inv.title, 'Hành Trang');
  assert.equal(inv.sections.length, 1);
  assert.equal(inv.layout, 'inventory');
  assert.equal(inv.equipment.slots.length, 7);
  assert.ok(inv.sections.every((s) => s.heading !== 'Vạn vật phổ'));
  assert.ok(inv.sections[0].rows.length >= 1);
  assert.ok(inv.sections[0].rows.every((row) => Number(String(row.cells[1]).replace('×', '')) > 0));
  assert.doesNotMatch(JSON.stringify(inv), /Vạn vật phổ|Vạn Vật Phổ|Đồ Giám/);
});

test('bazaar still has layout trade-workspace, Market first, and 4 chips', () => {
  const e = newGame('declutter_bazaar');
  const bazaar = e.getScreen('trade.bazaar');
  assert.equal(bazaar.layout, 'trade-workspace');
  assert.equal(bazaar.filterChips.length, 4);
  assert.ok(Array.isArray(bazaar.sections) && bazaar.sections.length > 1);
  assert.equal(bazaar.sections[0].viewMode, 'ItemGrid');
});

test('today\'s sky and body state are icons whose tooltips tell the real numbers', () => {
  const e = SimEngine.createNew({ campaignId: 'status_icons', name: 'Thử', scenarioCode: '184', seed: 7 });
  Object.assign(e.state.player, { fatigue: 72, stress: 90 });
  e.state.cultivation.heartDemon = 20;
  const strip = e.getScreen('self.journal').sections.find((s) => s.viewMode === 'StatusIcons');
  assert.deepEqual(strip.rows.map((row) => row.iconHint), ['season', 'sky', 'blood', 'root', 'sect', 'fatigue', 'demon', 'karma']);
  const [fatigue, demon] = strip.rows.slice(5);
  assert.deepEqual([fatigue.badge, fatigue.isWarning], ['72', true]);
  assert.deepEqual([demon.badge, demon.isWarning], ['20', false], 'heart demon, not stress');
  assert.match(demon.details[0].value, /8% tỉ lệ đột phá/);
});
