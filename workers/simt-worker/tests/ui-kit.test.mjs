import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  uiBadge,
  uiButton,
  uiCard,
  uiDisclosure,
  uiEmptyState,
  uiKpiStrip,
  uiMeter,
  uiNpcBanner,
  uiQtyPicker,
  uiQuickLinks,
  uiShelfGrid,
} from '../public/js/ui-kit.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function makeNode(tag = 'div') {
  const classes = new Set();
  const attrs = {};
  const node = {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    title: '',
    type: '',
    disabled: false,
    open: false,
    style: {},
    dataset: {},
    children: [],
    listeners: {},
    classList: {
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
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
  return node;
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

test('ui-kit JS uses zero unsafe HTML sinks and CSS follows token hygiene', () => {
  const js = read('public/js/ui-kit.js');
  const css = read('public/styles/ui-kit.css');
  assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums/);
  assert.match(css, /min-height:\s*44px/);
});

test('all six adopted UI modules import shared primitives from ui-kit.js', () => {
  for (const rel of [
    'public/js/bazaar-shelf.js',
    'public/js/hud-torn.js',
    'public/js/crafts-rpg-panel.js',
    'public/js/parchment-dossier.js',
    'public/js/abode-diorama.js',
    'public/js/realm-gate-deck.js',
  ]) {
    assert.match(read(rel), /from\s+['"]\.\/ui-kit\.js['"]/, `${rel} imports ui-kit.js`);
  }
});

test('tokens.css defines canonical danger and warn semantic tokens', () => {
  const tokens = read('public/styles/tokens.css');
  for (const name of ['--danger:', '--danger-soft:', '--warn:', '--warn-soft:']) {
    assert.ok(tokens.includes(name), `tokens.css defines ${name}`);
  }
});

test('ui-kit primitives render expected classes, handlers, and safe bounds', () => {
  withFakeDom(() => {
    let clicked = 0;
    let stopped = false;
    const btn = uiButton('Mua', {
      variant: 'primary',
      size: 'sm',
      active: true,
      stopPropagation: true,
      ariaLabel: 'Mua vật phẩm',
      onClick: () => { clicked += 1; },
    });
    assert.match(btn.className, /\bui-btn\b.*\bis-primary\b.*\bis-sm\b.*\bis-active\b/);
    assert.equal(btn.getAttribute('aria-label'), 'Mua vật phẩm');
    btn.listeners.click({ stopPropagation: () => { stopped = true; } });
    assert.equal(clicked, 1);
    assert.equal(stopped, true);

    const badge = uiBadge('Giá hời', { tone: 'unknown', size: 'xs', dataset: { code: 'deal' } });
    assert.match(badge.className, /\bui-badge is-neutral is-xs\b/);
    assert.equal(badge.dataset.code, 'deal');

    const disc = uiDisclosure('Đồ trong túi', [makeNode('p')], { open: true, count: 3, meta: 'Giá bán' });
    assert.equal(disc.open, true);
    assert.equal(disc.children[0].children.length, 3);

    let openedScreen = null;
    const nav = uiQuickLinks([{ screenId: 'self.inventory', labelVi: 'Hành Trang' }], {
      ariaLabel: 'Lối tắt',
      onOpen: (id) => { openedScreen = id; },
    });
    assert.equal(nav.getAttribute('aria-label'), 'Lối tắt');
    nav.children[0].listeners.click({});
    assert.equal(openedScreen, 'self.inventory');

    const card = uiCard({ selected: true, muted: true, accent: 'gold', onClick: () => {} });
    assert.match(card.className, /\bui-card is-selected is-muted is-accent-gold is-interactive\b/);

    const grid = uiShelfGrid({ cols: 2 });
    assert.match(grid.className, /\bui-shelf-grid is-cols-2\b/);

    let openedNpc = null;
    const banner = uiNpcBanner(
      { id: 'npc_1', nameVi: 'Chủ Quầy', titleVi: 'Thương nhân', portrait: '' },
      { quote: 'Mời xem hàng', badges: [{ label: 'Hảo cảm 10', tone: 'good' }], onOpen: (id) => { openedNpc = id; } }
    );
    banner.children[0].listeners.click({});
    assert.equal(openedNpc, 'npc_1');
    assert.equal(banner.children[2].textContent, 'Mời xem hàng');

    const meter = uiMeter(1.8, { tone: 'warn', label: '100%' });
    assert.equal(meter.children[0].children[0].style.transform, 'scaleX(1.0000)');
    assert.equal(meter.children[1].textContent, '100%');

    let retried = false;
    const empty = uiEmptyState('Trống', { actionLabel: 'Thử lại', onAction: () => { retried = true; } });
    empty.children[1].listeners.click({});
    assert.equal(retried, true);

    let picked = 1;
    const picker = uiQtyPicker({ options: [1, 5, 10], value: 1, onChange: (n) => { picked = n; } });
    assert.equal(picker.dataset.quantity, '1');
    picker.children[2].listeners.click({ stopPropagation: () => {} });
    assert.equal(picker.dataset.quantity, '10');
    assert.equal(picked, 10);
    assert.equal(picker.children[2].classList.contains('is-active'), true);
    assert.equal(picker.children[0].classList.contains('is-active'), false);

    const kpis = uiKpiStrip([{ label: 'Danh vọng', value: 42, hint: 'Cấp 1' }], { cols: 3 });
    assert.match(kpis.className, /\bui-kpi-strip is-cols-3\b/);
    assert.equal(kpis.children[0].children[1].textContent, '42');
  });
});
