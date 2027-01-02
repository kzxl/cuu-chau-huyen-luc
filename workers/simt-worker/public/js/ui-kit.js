/** Canonical reusable sumi-e DOM primitives shared across SimT screens. */
import { el, portrait } from './dom-utils.js';
import { createEventBus } from '@kzxl/zerojs/events';

export const uiEvents = createEventBus();

const SAFE_TONES = new Set(['neutral', 'good', 'warn', 'danger', 'gold', 'seal']);
const VARIANT_CLASS = {
  primary: 'is-primary',
  secondary: 'is-secondary',
  ghost: 'is-ghost',
  danger: 'is-danger',
};

function safeTone(raw) {
  const tone = String(raw ?? 'neutral').toLowerCase();
  return SAFE_TONES.has(tone) ? tone : 'neutral';
}

function joinClasses(...parts) {
  return parts.filter(Boolean).join(' ').trim();
}

export function uiButton(label, {
  variant = 'default',
  size = 'md',
  onClick = null,
  disabled = false,
  active = false,
  stopPropagation = false,
  ariaLabel = '',
  title = '',
  className = '',
} = {}) {
  const cls = joinClasses(
    'ui-btn',
    VARIANT_CLASS[variant] || '',
    size === 'sm' ? 'is-sm' : '',
    active ? 'is-active' : '',
    className
  );
  const node = el('button', cls, label);
  node.type = 'button';
  node.disabled = Boolean(disabled);
  if (ariaLabel) node.setAttribute('aria-label', String(ariaLabel));
  if (title) node.title = String(title);
  if (typeof onClick === 'function') {
    node.addEventListener('click', (event) => {
      if (stopPropagation && typeof event?.stopPropagation === 'function') event.stopPropagation();
      onClick(event);
    });
  }
  return node;
}

export function uiBadge(label, {
  tone = 'neutral',
  size = 'sm',
  title = '',
  ariaLabel = '',
  dataset = null,
  className = '',
} = {}) {
  const cls = joinClasses('ui-badge', `is-${safeTone(tone)}`, size === 'xs' ? 'is-xs' : '', className);
  const node = el('span', cls, label);
  if (title) node.title = String(title);
  if (ariaLabel) node.setAttribute('aria-label', String(ariaLabel));
  if (dataset && typeof dataset === 'object') {
    for (const [key, value] of Object.entries(dataset)) {
      if (value !== undefined && value !== null) node.dataset[key] = String(value);
    }
  }
  return node;
}

export function uiDisclosure(title, contentNodes = [], {
  open = false,
  count = null,
  meta = '',
  className = '',
  summaryClassName = '',
} = {}) {
  const details = el('details', joinClasses('ui-disclosure', className));
  details.open = Boolean(open);
  const summary = el('summary', joinClasses('ui-disclosure-summary', summaryClassName));
  summary.appendChild(el('strong', 'ui-disclosure-title', title));
  if (count !== null && count !== undefined) {
    summary.appendChild(uiBadge(String(count), { className: 'ui-disclosure-count tabular-nums' }));
  }
  if (meta) summary.appendChild(el('span', 'ui-disclosure-meta', meta));
  details.appendChild(summary);
  const nodes = Array.isArray(contentNodes) ? contentNodes : [contentNodes];
  for (const node of nodes) {
    if (node) details.appendChild(node);
  }
  return details;
}

export function uiQuickLinks(links = [], {
  ariaLabel = '',
  onOpen = () => {},
  className = '',
} = {}) {
  const nav = el('nav', joinClasses('ui-quicklinks', className));
  if (ariaLabel) nav.setAttribute('aria-label', String(ariaLabel));
  for (const link of Array.isArray(links) ? links : []) {
    if (!link) continue;
    const label = link.label || link.labelVi || link.title || '';
    nav.appendChild(uiButton(label, {
      size: 'sm',
      className: 'ui-quicklink',
      onClick: () => onOpen(link.screenId, link),
    }));
  }
  return nav;
}

export function uiCard({
  tag = 'article',
  className = '',
  selected = false,
  muted = false,
  accent = '',
  onClick = null,
} = {}) {
  const cls = joinClasses(
    'ui-card',
    selected ? 'is-selected' : '',
    muted ? 'is-muted' : '',
    accent ? `is-accent-${safeTone(accent)}` : '',
    typeof onClick === 'function' ? 'is-interactive' : '',
    className
  );
  const node = el(tag, cls);
  if (typeof onClick === 'function') node.addEventListener('click', onClick);
  return node;
}

export function uiShelfGrid({ cols = 3, className = '' } = {}) {
  const count = cols === 2 ? 2 : 3;
  return el('div', joinClasses('ui-shelf-grid', `is-cols-${count}`, className));
}

export function uiNpcBanner(person, {
  quote = '',
  badges = [],
  onOpen = null,
  className = '',
} = {}) {
  const card = uiCard({ className: joinClasses('ui-npc-banner', className) });
  const name = person?.nameVi || person?.name || '';
  const role = person?.titleVi || person?.title || '';
  const open = typeof onOpen === 'function' ? () => onOpen(person?.id, person) : null;

  const face = uiButton('', {
    variant: 'ghost',
    className: 'ui-npc-portrait',
    stopPropagation: true,
    onClick: open,
    ariaLabel: name,
  });
  face.appendChild(portrait(person?.portrait, name));

  const identity = uiButton('', {
    variant: 'ghost',
    className: 'ui-npc-identity',
    stopPropagation: true,
    onClick: open,
  });
  identity.append(el('strong', 'ui-npc-name', name));
  if (role) identity.appendChild(el('span', 'ui-npc-title', role));

  card.append(face, identity);
  if (quote) card.appendChild(el('blockquote', 'ui-npc-quote', quote));

  const badgeList = Array.isArray(badges) ? badges : [];
  if (badgeList.length) {
    const strip = el('div', 'ui-npc-badges');
    for (const item of badgeList) {
      if (!item) continue;
      if (typeof item === 'object' && 'tagName' in item) {
        strip.appendChild(item);
      } else if (typeof item === 'object') {
        strip.appendChild(uiBadge(item.label ?? '', {
          tone: item.tone,
          size: item.size || 'sm',
          title: item.title || '',
          className: item.className || '',
        }));
      }
    }
    card.appendChild(strip);
  }
  return card;
}

export function uiMeter(ratio, {
  tone = 'good',
  label = '',
  className = '',
} = {}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(Number(ratio)) ? Number(ratio) : 0));
  const wrap = el('div', joinClasses('ui-meter', className));
  const track = el('div', 'ui-meter-track');
  const fill = el('span', joinClasses('ui-meter-fill', `is-${safeTone(tone)}`));
  if (fill.style) fill.style.transform = `scaleX(${clamped.toFixed(4)})`;
  track.appendChild(fill);
  wrap.appendChild(track);
  if (label) wrap.appendChild(el('span', 'ui-meter-label tabular-nums', label));
  return wrap;
}

export function uiEmptyState(message, {
  actionLabel = '',
  onAction = null,
  className = '',
} = {}) {
  const wrap = el('div', joinClasses('ui-empty', className));
  wrap.appendChild(el('p', 'ui-empty-text', message));
  if (actionLabel && typeof onAction === 'function') {
    wrap.appendChild(uiButton(actionLabel, { variant: 'secondary', size: 'sm', onClick: onAction }));
  }
  return wrap;
}

export function uiQtyPicker({
  options = [1, 5, 10],
  value = 1,
  onChange = () => {},
  className = '',
} = {}) {
  const wrap = el('div', joinClasses('ui-qty-picker', className));
  let current = Number(value) || options[0] || 1;
  wrap.dataset.quantity = String(current);
  const buttons = [];
  for (const raw of options) {
    const amount = Number(raw);
    const btn = uiButton(`×${amount}`, {
      size: 'sm',
      active: amount === current,
      stopPropagation: true,
      className: 'ui-qty-btn tabular-nums',
      onClick: () => {
        current = amount;
        wrap.dataset.quantity = String(amount);
        for (const entry of buttons) entry.node.classList.toggle('is-active', entry.amount === amount);
        onChange(amount);
      },
    });
    buttons.push({ amount, node: btn });
    wrap.appendChild(btn);
  }
  return wrap;
}

export function uiKpiStrip(metrics = [], {
  cols = 3,
  className = '',
} = {}) {
  const count = cols === 2 ? 2 : 3;
  const grid = el('div', joinClasses('ui-kpi-strip', `is-cols-${count}`, className));
  for (const metric of Array.isArray(metrics) ? metrics : []) {
    if (!metric) continue;
    const item = el('div', 'ui-kpi-item');
    item.append(
      el('span', 'ui-kpi-label', metric.label || ''),
      el('strong', 'ui-kpi-value tabular-nums', metric.value ?? '—')
    );
    if (metric.hint) item.appendChild(el('span', 'ui-kpi-hint', metric.hint));
    grid.appendChild(item);
  }
  return grid;
}
