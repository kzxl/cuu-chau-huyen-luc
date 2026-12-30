import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_POINTERS, collectMapEvents, layoutPointers } from '../public/js/map-events.js';
import { SimEngine } from '../src/modules/engine.js';

const VIEW = { width: 390, height: 844, center: { x: 195, y: 540 } };

test('Map events: urgent ones come first, one per place, each at a known city', () => {
  const engine = SimEngine.createNew({ campaignId: 'events', name: 'A', scenarioCode: '184', seed: 7 });
  const scene = engine.getMapScene();
  const cityId = scene.cities[4].id;
  scene.signals.calamity = { cityId, titleVi: 'Đại Kiếp thử' };
  scene.signals.auction = { cityId, titleVi: 'Đấu giá thử' };
  scene.signals.letters = [{ id: 1, titleVi: 'Cầu viện thử', cityId: scene.cities[9].id, daysRemaining: 3 }];
  const events = collectMapEvents(scene);
  assert.equal(events[0].title, 'Đại Kiếp thử');
  assert.equal(events[1].title, 'Cầu viện thử');
  assert.equal(events.filter((e) => e.gateId == null && e.cityId === cityId).length, 1);
  assert.ok(events.some((e) => e.gateId != null), 'open gates within reach are listed');
  assert.ok(events.every((e) => e.placeVi && e.title));
  assert.deepEqual(collectMapEvents(null), []);
});

test('Map events: letters that name a place reach the scene, compact map included', () => {
  const engine = SimEngine.createNew({ campaignId: 'letters', name: 'A', scenarioCode: '184', seed: 7 });
  const today = engine.state.clock.dayIndex;
  engine.state.social.affinity[1] = 10;
  engine.state.worldSim.npcProposals = [
    { id: 1, kind: 'rescue_sos', npcId: 1, titleVi: 'Cầu viện', cityId: 5, expiresDay: today + 2 },
    { id: 2, kind: 'trade_offer', npcId: 1, titleVi: 'Gạ mua', cityId: 6, expiresDay: today + 2 },
    { id: 3, kind: 'spar_challenge', npcId: 1, titleVi: 'Hết hạn', cityId: 7, expiresDay: today - 1 }
  ];
  for (const options of [{}, { compact: true }]) {
    assert.deepEqual(engine.getMapScene(null, options).signals.letters, [{ id: 1, titleVi: 'Cầu viện', cityId: 5, daysRemaining: 2 }]);
  }
});

test('Map pointers: only for places out of view, clear of panels and of each other', () => {
  const obstacles = [{ left: 8, top: 8, right: 382, bottom: 330 }, { left: 290, top: 538, right: 382, bottom: 780 }];
  const targets = Array.from({ length: 16 }, (_, i) => ({
    sx: 195 + Math.cos(i * 0.4) * 2000,
    sy: 540 + Math.sin(i * 0.4) * 2000,
    event: { cityId: i }
  }));
  targets.push({ sx: 200, sy: 500, event: { cityId: 99 } });
  const pointers = layoutPointers(targets, { ...VIEW, obstacles });
  assert.ok(pointers.length > 3 && pointers.length <= MAX_POINTERS);
  assert.ok(!pointers.some((p) => p.event.cityId === 99), 'a place in plain view needs no pointer');
  for (const [i, p] of pointers.entries()) {
    assert.ok(p.sx >= 0 && p.sx <= VIEW.width && p.sy >= 0 && p.sy <= VIEW.height);
    assert.ok(!obstacles.some((o) => p.sx > o.left && p.sx < o.right && p.sy > o.top && p.sy < o.bottom), 'not under a panel');
    assert.ok(pointers.every((q, j) => i === j || Math.hypot(p.sx - q.sx, p.sy - q.sy) >= 30), 'far enough apart to tap');
  }
});
