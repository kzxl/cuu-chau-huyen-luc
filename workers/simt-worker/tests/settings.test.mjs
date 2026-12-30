import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, visibleAlerts, visibleFeed } from '../public/js/settings.js';

test('settings fill defaults and honor an old dismissed hint', () => {
  const fresh = normalizeSettings(null, false);
  assert.equal(fresh.hints, true);
  assert.equal(fresh.preview, true);
  assert.equal(fresh.travellers, true);
  assert.equal(fresh.routes, false);
  assert.equal(normalizeSettings(null, true).hints, false);
  assert.equal(normalizeSettings({ font: 'huge', news: 'all' }).font, 'md');
});

test('letter alerts and quiet world news can be hidden', () => {
  const alerts = [
    { message: 'Tu Vi đã viên mãn', screenId: 'self.cultivation' },
    { message: 'Có 2 bức thư & quà cố nhân chưa nhận.', screenId: 'social.letters' },
    { message: 'Có danh sĩ gửi thư mời bạn hộ pháp độ kiếp', screenId: 'social.heroes' }
  ];
  assert.equal(visibleAlerts(alerts, { letters: false }).length, 1);
  assert.equal(visibleAlerts(alerts, { letters: true }).length, 3);

  const feed = [{ kind: 'price' }, { kind: 'war' }, { kind: 'npc' }];
  assert.deepEqual(visibleFeed(feed, 'off'), []);
  assert.deepEqual(visibleFeed(feed, 'important').map((item) => item.kind), ['war']);
  assert.equal(visibleFeed(feed, 'all').length, 3);
});
