import { siteUrl } from './site-url.js';

/** Must match the <link media> of styles/mobile.css in index.html. */
export const COMPACT_LAYOUT_QUERY = '(max-width: 900px), (max-height: 480px)';

export function isCompactLayout() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(COMPACT_LAYOUT_QUERY).matches;
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

export function leaderRow(label, value) {
  const row = el('div', 'leader-row');
  row.append(
    el('span', 'leader-label', label),
    el('span', 'leader-dots'),
    el('span', 'leader-value', value)
  );
  return row;
}

/** Round face by portrait code; people without a picture (or offline) show the first letter of their name. */
export function portrait(code, name, className = '') {
  const node = el('span', `portrait ${className}`.trim());
  const initial = String(name || '?').trim().charAt(0).toUpperCase();
  if (!code) {
    node.textContent = initial;
    node.setAttribute('aria-hidden', 'true');
    return node;
  }
  const img = document.createElement('img');
  img.alt = '';
  img.width = 160;
  img.height = 160;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => { node.textContent = initial; });
  img.src = siteUrl(`assets/scenes/portraits/${encodeURIComponent(code)}.webp`);
  node.appendChild(img);
  return node;
}

/** Half-body ink portrait for the NPC detail panel. Falls back to the round face if the bust is missing. */
export function bustPortrait(code, name) {
  const node = el('figure', 'portrait-bust');
  const initial = String(name || '?').trim().charAt(0).toUpperCase();
  if (!code) {
    node.textContent = initial;
    node.setAttribute('aria-hidden', 'true');
    return node;
  }
  const img = document.createElement('img');
  img.alt = name ? `Chân dung ${name}` : '';
  img.width = 480;
  img.height = 640;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => {
    if (img.dataset.fallback === 'face') {
      node.replaceChildren(document.createTextNode(initial));
      return;
    }
    img.dataset.fallback = 'face';
    img.src = siteUrl(`assets/scenes/portraits/${encodeURIComponent(code)}.webp`);
  });
  img.src = siteUrl(`assets/scenes/portraits/bust/${encodeURIComponent(code)}.webp`);
  node.appendChild(img);
  return node;
}

/** Square creature, flame, or species picture. Falls back to the first letter if the file is missing. */
export function creatureArt(code, name, className = '') {
  const node = el('span', `creature-art ${className}`.trim());
  const initial = String(name || '?').trim().charAt(0).toUpperCase();
  if (!code) {
    node.textContent = initial;
    node.setAttribute('aria-hidden', 'true');
    return node;
  }
  const img = document.createElement('img');
  img.alt = '';
  img.width = 256;
  img.height = 256;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => { node.textContent = initial; });
  img.src = siteUrl(`assets/creatures/${encodeURIComponent(code)}.webp`);
  node.appendChild(img);
  return node;
}

/** Scenic 4:3 ink-wash picture for mystic realms and rift gates. Falls back to the first letter if missing. */
export function realmArt(code, name, className = '') {
  const node = el('div', className);
  const initial = String(name || '玄').trim().charAt(0).toUpperCase();
  if (!code) {
    node.textContent = initial;
    return node;
  }
  const img = document.createElement('img');
  img.alt = '';
  img.width = 512;
  img.height = 384;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => {
    node.replaceChildren(document.createTextNode(initial));
  });
  img.src = siteUrl(`assets/scenes/realms/${encodeURIComponent(code)}.webp`);
  node.appendChild(img);
  return node;
}

/** Scenic picture by art code; it removes itself if the file cannot be loaded, e.g. offline. */
export function artFigure(code, captionText = '') {
  const figure = el('figure', 'art-figure');
  const img = document.createElement('img');
  img.alt = '';
  img.width = 768;
  img.height = 512;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.fetchPriority = 'low';
  img.addEventListener('error', () => figure.remove());
  img.src = siteUrl(`assets/scenes/art/${encodeURIComponent(code)}.webp`);
  figure.appendChild(img);
  if (captionText) figure.appendChild(el('figcaption', '', captionText));
  return figure;
}
