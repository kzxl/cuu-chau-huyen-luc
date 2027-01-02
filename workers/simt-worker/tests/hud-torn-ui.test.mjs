import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatVitalRateTag, renderHudMissionPin, renderHudStatusStrip } from '../public/js/hud-torn.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeNode(tag = 'div') {
  const classes = new Set();
  const attrs = {};
  return {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    title: '',
    type: '',
    dataset: {},
    children: [],
    listeners: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => attrs[k],
    appendChild(child) { this.children.push(child); return child; },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = [...items]; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
  };
}

function withFakeDom(fn) {
  const prev = globalThis.document;
  globalThis.document = { createElement: (tag) => makeNode(tag) };
  try {
    return fn();
  } finally {
    globalThis.document = prev;
  }
}

test('hud-torn JS uses zero unsafe HTML APIs and CSS uses semantic tokens only', () => {
  const js = fs.readFileSync(path.join(root, 'public/js/hud-torn.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'public/styles/hud-torn.css'), 'utf8');
  assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums/);
});

test('formatVitalRateTag formats FULL and daily rates cleanly and handles unknown kinds', () => {
  const hud = {
    stamina: 80,
    maxStamina: 120,
    fatigue: 24,
    cultivation: { canBreakthrough: false, experiencePoints: 65 },
    tornHud: { vitalRates: { expPerDay: 4, staminaRegen: 3, fatigueDecay: 1 } },
  };
  assert.equal(formatVitalRateTag('exp', hud, 'vi'), '+4/n');
  assert.equal(formatVitalRateTag('stamina', hud, 'vi'), '+3/n');
  assert.equal(formatVitalRateTag('fatigue', hud, 'vi'), '-1/n');
  assert.equal(formatVitalRateTag('pool', hud, 'vi'), '');
  assert.equal(formatVitalRateTag('unknown', hud, 'vi'), '');

  const fullHud = {
    stamina: 120,
    maxStamina: 120,
    fatigue: 0,
    cultivation: { canBreakthrough: true, experiencePoints: 100 },
    tornHud: { vitalRates: { expPerDay: 4, staminaRegen: 3, fatigueDecay: 1 } },
  };
  assert.equal(formatVitalRateTag('exp', fullHud, 'vi'), 'ĐẦY');
  assert.equal(formatVitalRateTag('pool', fullHud, 'vi'), 'ĐẦY');
  assert.equal(formatVitalRateTag('stamina', fullHud, 'vi'), 'ĐẦY');
  assert.equal(formatVitalRateTag('fatigue', fullHud, 'vi'), '');

  const fractionalHud = {
    cultivation: { canBreakthrough: false },
    tornHud: { vitalRates: { expPerDay: 1 / 24 } },
  };
  assert.equal(formatVitalRateTag('exp', fractionalHud, 'vi'), '+0.04/n');
  assert.equal(formatVitalRateTag('exp', { cultivation: { canBreakthrough: false }, tornHud: { vitalRates: { expPerDay: 1.25 } } }, 'vi'), '+1.3/n');
});

test('hud-torn CSS keeps vital rows on 4 single-line columns and hides rates when collapsed', () => {
  const css = fs.readFileSync(path.join(root, 'public/styles/hud-torn.css'), 'utf8');
  assert.match(css, /\.hero-vitals\s+\.vital-row\s*\{[\s\S]*?grid-template-columns:\s*60px\s+minmax\(0,\s*1fr\)\s+52px\s+42px/);
  assert.match(css, /\.hero-card\.is-collapsed\s+\.vital-rate\s*\{[\s\S]*?display:\s*none/);
});

test('renderHudStatusStrip caps at 6 badges and hides when empty', () => {
  withFakeDom(() => {
    const host = makeNode('div');
    renderHudStatusStrip(host, []);
    assert.equal(host.classList.contains('hidden'), true);

    const badges = Array.from({ length: 8 }, (_, i) => ({
      code: `b${i}`,
      labelVi: `Badge ${i}`,
      tone: i % 2 === 0 ? 'good' : 'danger',
      tipVi: `Tip ${i}`,
    }));
    renderHudStatusStrip(host, badges);
    assert.equal(host.classList.contains('hidden'), false);
    assert.equal(host.children.length, 6);
    assert.equal(host.children[0].title, 'Tip 0');
  });
});

test('renderHudMissionPin hides when null and fires navigation callback on click', () => {
  withFakeDom(() => {
    const host = makeNode('div');
    renderHudMissionPin(host, null);
    assert.equal(host.classList.contains('hidden'), true);

    let opened = null;
    let focused = null;
    renderHudMissionPin(
      host,
      { labelVi: 'Mở Phường Thị mua hàng', targetScreenId: 'trade.bazaar', cityId: null },
      { onOpenScreen: (id) => { opened = id; }, onFocusCity: (cid) => { focused = cid; } }
    );
    assert.equal(host.classList.contains('hidden'), false);
    const goBtn = host.children[0].children.find((n) => n.tagName === 'BUTTON');
    assert.ok(goBtn);
    goBtn.listeners.click();
    assert.equal(opened, 'trade.bazaar');
    assert.equal(focused, null);

    renderHudMissionPin(
      host,
      { labelVi: 'Tới thành mục tiêu', targetScreenId: null, cityId: 5 },
      { onOpenScreen: (id) => { opened = id; }, onFocusCity: (cid) => { focused = cid; } }
    );
    const cityBtn = host.children[0].children.find((n) => n.tagName === 'BUTTON');
    cityBtn.listeners.click();
    assert.equal(focused, 5);
  });
});
