import test from 'node:test';
import assert from 'node:assert/strict';
import { deltaParts, uncoveredDeltaParts } from '../public/js/delta-chips.js';
import { endingRewardVi } from '../src/modules/event-beats.js';

test('reward lines split into gain and cost chips', () => {
  assert.deepEqual(deltaParts('+25 linh thạch, +6 Tu Vi, +4 danh, mệt +10, +6 thiện duyên'), [
    { text: '+25 linh thạch', tone: 'gain' },
    { text: '+6 Tu Vi', tone: 'gain' },
    { text: '+4 danh', tone: 'gain' },
    { text: 'mệt +10', tone: 'cost' },
    { text: '+6 thiện duyên', tone: 'gain' },
  ]);
  assert.deepEqual(deltaParts('-30 linh thạch, tâm -8, +4 thiện duyên'), [
    { text: '-30 linh thạch', tone: 'cost' },
    { text: 'tâm -8', tone: 'gain' },
    { text: '+4 thiện duyên', tone: 'gain' },
  ]);
});

test('combat beat lines stay intact when they contain brackets or a versus score', () => {
  const line = '88 vs 52 · [Giáp địch -26%, Kháng địch (Hỏa +28%) -> ST 64]';
  assert.deepEqual(deltaParts(line), [{ text: line, tone: 'neutral' }]);
});

test('session ending rewards stay as separate chips and drop a repeated pickup line', () => {
  const reward = endingRewardVi({
    cash: 110,
    exp: 31,
    itemLabels: ['1 Yêu Hạch Hạ Phẩm', '1 Thanh Trúc Linh Mộc'],
    extras: 'Thu 1 Yêu Hạch Hạ Phẩm! · Sa Nhập chạm bình cảnh · Hộ thể: -8 mệt, +10 thể lực, -1 tâm ma · Nhặt bí kíp Nhất Điểm Phá Giáp (Phàm giai) · đã tự lắp · Đốn ngộ Thái Huyền Kiếm Quyết',
  });
  assert.equal(
    reward,
    '+110 linh thạch · +31 Tu Vi · 1 Yêu Hạch Hạ Phẩm · 1 Thanh Trúc Linh Mộc · Sa Nhập chạm bình cảnh · Hộ thể: -8 mệt · +10 thể lực · -1 tâm ma · Nhặt bí kíp Nhất Điểm Phá Giáp (Phàm giai) · đã tự lắp · Đốn ngộ Thái Huyền Kiếm Quyết',
  );
  const chips = deltaParts(reward);
  assert.ok(chips.length >= 8);
  assert.ok(chips.every((chip) => chip.text.length < 60));
});

test('pending stroll status stays one line, and beat deltas already shown are not repeated', () => {
  assert.deepEqual(deltaParts('Chờ chọn món.'), [{ text: 'Chờ chọn món.', tone: 'status' }]);
  const beats = [{ deltaVi: '+25 linh thạch, +6 Tu Vi, +4 danh, mệt +10, +6 thiện duyên' }];
  assert.deepEqual(uncoveredDeltaParts('+25 linh thạch, +6 Tu Vi, +4 danh, mệt +10, +6 thiện duyên', beats), []);
  assert.deepEqual(
    uncoveredDeltaParts('+6 Tu Vi · phá án +30 Tu Vi, +8 danh', [{ deltaVi: '+6 Tu Vi' }]).map((part) => part.text),
    ['phá án +30 Tu Vi', '+8 danh'],
  );
});
