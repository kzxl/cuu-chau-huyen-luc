/**
 * Reusable section renderers and bag/family/card DOM helpers.
 * Split from screen-renderer.js.
 */
import { creatureArt, el, leaderRow, portrait } from './dom-utils.js';
import { siteUrl } from './site-url.js';
import { t } from '../engine/core/i18n.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** Category marks for the bag grid. Each item still waits on its own drawn icon. */
export const BAG_GLYPHS = {
  grain: ['M6 10.5h12l-1.2 8.2H7.2z', 'M8.2 10.5c.3-3 1.8-5 3.8-5s3.5 2 3.8 5', 'M10 14.2h4'],
  tea: ['M6.2 10h8.6v4.2A3.6 3.6 0 0 1 7.4 14.4V10', 'M14.8 11.2h2a1.8 1.8 0 0 1 0 3.6h-2', 'M8.4 7.4c.4-1.3 1.1-2 2-2', 'M12 7.4c.4-1.3 1.1-2 2-2'],
  silk: ['M5.5 8h13', 'M7 8c0 3.2 2 4.4 5 4.4s5-1.2 5-4.4', 'M8.2 12.4c0 3.2 1.6 5 3.8 5s3.8-1.8 3.8-5'],
  salt: ['M12 4.2l5.2 3.4-1.7 10.2H8.5L6.8 7.6z', 'M9.4 12h5.2', 'M12 8.4v7.2'],
  herb: ['M12 19.5v-6.2', 'M12 13.3c-2.4.2-4.4-1.4-4.8-4.2 2.8-.4 4.6 1 4.8 3.2', 'M12 12.2c2.6-.6 4.6-2.4 4.8-5.2-2.8.2-4.6 1.8-4.8 4.2', 'M12 8.2c0-2.2 1.2-3.6 3.2-4.2'],
  armor: ['M12 3.2l7.2 2.6v5.4c0 4.8-2.9 7.8-7.2 9.6-4.3-1.8-7.2-4.8-7.2-9.6V5.8z', 'M12 8.2v7.4'],
  mount: ['M4.8 15.6c1.3-3.4 3.4-5.6 6.4-5.6h3.2l2.8 2.4 1.6-.4', 'M7.6 15.6v3', 'M15 15.6v3', 'M5.6 12.8h11.2', 'M14.6 10V6.6h2.6l.8 2.2'],
  incense: ['M12 19.6V12', 'M8.6 19.6h6.8', 'M12 12c-2-1.5-1.4-3.6.2-5.4 1.8 1.6 1.6 3.6-.2 5.4', 'M13.4 7.2c1.2-.6 1.4-1.8.8-2.8'],
  gem: ['M7.6 9.4L12 4.4l4.4 5-4.4 9.8z', 'M7.6 9.4h8.8', 'M12 4.4v14.8'],
  pill: ['M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14z', 'M8.2 12h7.6', 'M12 8.2v7.6'],
  ore: ['M4.8 15.4l3-6.8 4.4-2.4 6.2 3.4-1.8 7.2H6.6z', 'M9.4 10.2l3.2 2.8 2.4-1.6'],
  weapon: ['M6.6 17.6L16.8 7.4', 'M14.4 5.6l4 4', 'M5.4 18.6l2.6-1.4', 'M8.2 15.2l1.6 1.6'],
  talisman: ['M7.6 3.8h8.8v15.6l-4.4-2-4.4 2z', 'M10 8.6h4', 'M12 8.6v5.2', 'M10.2 15.2h3.6'],
  scripture: ['M5.8 6h8.8A2.6 2.6 0 0 1 17.2 8.6V18H8.6A2.6 2.6 0 0 0 6 20.4', 'M5.8 6v12.2', 'M9 9.4h5.2', 'M9 12.2h4'],
  relic: ['M12 4.6a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8z', 'M12 8.4a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 0 1 0-7.2z', 'M12 4.6v2.2', 'M12 17.2v2.2'],
  treasure: ['M7 9.4h10l-1.2 6.2a3.8 3.8 0 0 1-7.6 0z', 'M5.6 9.4h12.8', 'M9 18.4l-1 2', 'M15 18.4l1 2', 'M12 3.6c1.4 1.4 1.4 2.6 0 3.8-1.4-1.2-1.4-2.4 0-3.8z'],
  wine: ['M9.6 4h4.8v3.2c2.4 1.2 3.6 3.2 3.6 5.8 0 4-2.4 6.6-6 6.6S6 17 6 13c0-2.6 1.2-4.6 3.6-5.8z', 'M9.6 7.2h4.8'],
  ring: ['M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10z', 'M9.6 6.2L12 3.6l2.4 2.6', 'M12 3.6v2.2'],
  belt: ['M3.8 9.6h16.4v4.8H3.8z', 'M10.4 9.6v4.8', 'M13.2 10.8h2.6v2.4h-2.6z'],
  sky: ['M12 8.4a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 0 1 0-7.2z', 'M12 3.4v2', 'M12 18.6v2', 'M3.4 12h2', 'M18.6 12h2', 'M5.9 5.9l1.4 1.4', 'M16.7 16.7l1.4 1.4', 'M18.1 5.9l-1.4 1.4', 'M7.3 16.7l-1.4 1.4'],
  root: ['M12 3.6v9', 'M12 7.6c1.8-.2 3-1.2 3.4-3', 'M12 9.4c-1.8-.2-3-1.2-3.4-3', 'M12 12.6c0 3-2 5-5.4 6.4', 'M12 12.6c0 3 2 5 5.4 6.4', 'M12 12.6v7.8'],
  sect: ['M4 9.4c3.4-.6 6-2.4 8-5 2 2.6 4.6 4.4 8 5', 'M6.4 9.4v9.4', 'M17.6 9.4v9.4', 'M4.4 18.8h15.2', 'M10 18.8v-4.6h4v4.6'],
  fatigue: ['M19 14.6A7.6 7.6 0 1 1 9.4 5a6 6 0 0 0 9.6 9.6z', 'M14.4 4.6h4.2l-4.2 4.8h4.2'],
  season: ['M12 20V9', 'M12 9c0-3 2-5 6-5 0 4-2 6-6 6', 'M12 13c0-2.6-1.8-4.4-5.4-4.4 0 3.6 1.8 5.4 5.4 5.4'],
  blood: ['M12 3.8c3 4 5.4 6.8 5.4 10a5.4 5.4 0 0 1-10.8 0c0-3.2 2.4-6 5.4-10z', 'M9.6 14.4a2.6 2.6 0 0 0 2.4 2.4'],
  karma: ['M12 4.4v15.2', 'M8 19.6h8', 'M5 7.4h14', 'M5 7.4l-2 5.4h4z', 'M19 7.4l-2 5.4h4z'],
  demon: ['M12 3.8c3.6 3.4 5.8 6 5.8 9.4a5.8 5.8 0 0 1-11.6 0c0-2 .9-3.6 2.4-5 .3 1.4.9 2.2 1.8 2.6-.2-2.6.4-4.8 1.6-7z', 'M9.8 14.4h.01', 'M14.2 14.4h.01'],
};

/** Marks for skill tags: who a skill hits, its element, its awakened intent, and the pinned lead skill. */
const SKILL_GLYPHS = {
  'role-single': ['M12 5.2a6.8 6.8 0 1 1 0 13.6 6.8 6.8 0 0 1 0-13.6z', 'M12 2.8v5', 'M12 16.2v5', 'M2.8 12h5', 'M16.2 12h5'],
  'role-cleave': ['M4 15.4C7.4 8 13.4 4.8 20.4 5.6 15.6 7.6 11.8 11.4 10 17.4', 'M13.4 18.6c1-2.6 2.8-4.6 5.4-6'],
  'role-aoe': ['M12 9.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z', 'M12 2.8v3.6', 'M12 17.6v3.6', 'M2.8 12h3.6', 'M17.6 12h3.6', 'M5.5 5.5L8 8', 'M16 16l2.5 2.5', 'M18.5 5.5L16 8', 'M8 16l-2.5 2.5'],
  'role-support': ['M12 3.4l7 2.5v5.3c0 4.7-2.8 7.6-7 9.4-4.2-1.8-7-4.7-7-9.4V5.9z', 'M12 8.4v7', 'M8.5 11.9h7'],
  'role-none': ['M12 4.6a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8z', 'M12 11.9h.01'],
  'el-kim': ['M6 18.4L17.6 6.8', 'M17.6 6.8l1.6-3.2-3.4 1.4', 'M6 13.6l4.6 4.6', 'M4.4 20l2.2-2.2'],
  'el-mộc': ['M5.6 18.6C5 10.4 10 5 19 4.8c.4 9-4.6 14.4-13.4 13.8z', 'M4.4 20.2L14 10'],
  'el-thủy': ['M12 3.6c3.2 4.2 5.6 7.2 5.6 10.4a5.6 5.6 0 0 1-11.2 0c0-3.2 2.4-6.2 5.6-10.4z', 'M9.2 14.2a2.8 2.8 0 0 0 2.8 2.8'],
  'el-hỏa': ['M12.6 3.2c.4 3.6 5.4 5.6 5.4 11a6 6 0 0 1-12 0c0-2.6 1.4-4.2 2.6-5.6.2 1.6.8 2.4 1.8 2.8-.4-3.2.4-6 2.2-8.2z', 'M12 20c-1.8-1.6-1.8-3.4 0-5.2 1.8 1.8 1.8 3.6 0 5.2z'],
  'el-thổ': ['M2.8 18.6L9.4 7l4 7', 'M11.4 10.6l2.6-3.2 7.2 11.2z', 'M2.8 18.6h18.4'],
  'el-lôi': ['M13.6 2.8L5.8 13.4h5.4l-1.4 7.8 8.4-11h-5.6z'],
  'el-nguyệt': ['M18.8 14.8A7.8 7.8 0 1 1 9.8 4.4a6.4 6.4 0 0 0 9 10.4z'],
  'el-hư': ['M12 12a1.8 1.8 0 1 1 1.8-1.8c0 3-2 4.8-4.4 4.8-2.8 0-4.6-2.2-4.6-5 0-3.8 3-6.4 6.8-6.4 4.6 0 7.6 3.4 7.6 7.8 0 5-3.6 8.4-8.6 8.4'],
  'evo-fierce': ['M4.6 4.6l14 14', 'M19.4 4.6l-14 14', 'M4.8 15.6l3.6 3.6', 'M19.2 15.6l-3.6 3.6'],
  'evo-refined': ['M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z', 'M12 4a4 4 0 0 1 0 8 4 4 0 0 0 0 8'],
  'evo-elemental': ['M12 3.4l8.4 6.2-3.2 10H6.8l-3.2-10z', 'M12 8.6l3.6 2.6-1.4 4.2H9.8l-1.4-4.2z'],
  lead: ['M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z'],
};

/** Row icons under `crafting/` live beside the item art; everything else is an item icon. */
export function rowIconUrl(icon) {
  const code = String(icon || '');
  return code.startsWith('crafting/')
    ? siteUrl(`assets/icons/${code}.webp`)
    : siteUrl(`assets/icons/items/${code}.webp`);
}

/** Canonical crafting headings carry a small emblem; a section may also name its own `icon`. */
const SECTION_EMBLEMS = [
  { prefix: 'Thần Binh Phổ', icon: 'crafting/weapon_legends_emblem' },
  { prefix: 'Khách Cầu Nghệ', icon: 'crafting/craft_patron_badge' },
];

export function sectionEmblemIcon(sec) {
  if (sec?.icon) return String(sec.icon);
  const heading = String(sec?.heading || '');
  return SECTION_EMBLEMS.find((entry) => heading.startsWith(entry.prefix))?.icon || '';
}

/** A crisp decorative emblem; it removes itself if the art is missing. */
export function craftEmblem(icon, size = 20, className = 'craft-emblem-icon') {
  const img = document.createElement('img');
  img.className = className;
  img.src = rowIconUrl(icon);
  img.alt = '';
  img.width = size;
  img.height = size;
  img.decoding = 'async';
  img.setAttribute('aria-hidden', 'true');
  img.addEventListener('error', () => img.remove(), { once: true });
  return img;
}

/** Section heading with its optional emblem; the heading text stays the plain section heading. */
export function sectionHeading(sec) {
  const heading = el('h3', 'section-heading');
  const icon = sectionEmblemIcon(sec);
  if (icon) heading.appendChild(craftEmblem(icon, 20));
  heading.appendChild(document.createTextNode(String(sec?.heading ?? '')));
  return heading;
}

/** Patron requests hold the client's material in escrow; such rows show the escrow chest. */
export function isEscrowRow(row) {
  if (!row) return false;
  if (String(row.key || '').startsWith('craft_req:')) return true;
  const text = [row.title, row.subtitle, row.text, row.note, ...(row.cells || [])].filter(Boolean).join(' ');
  return /Ký gửi|Escrow/i.test(text);
}

function appendRowEmblems(title, row) {
  if (String(row.icon || '').startsWith('crafting/')) title.prepend(craftEmblem(row.icon, 16));
  if (isEscrowRow(row)) {
    const badge = el('span', 'craft-escrow-badge');
    badge.title = t('screenUi.escrowTitle');
    badge.appendChild(craftEmblem('crafting/escrow_chest', 16));
    title.appendChild(badge);
  }
}

export function bagIcon(row) {
  if (!row.icon) return bagGlyph(row.glyph || row.iconHint);
  const img = document.createElement('img');
  img.className = 'inv-item-icon';
  img.src = rowIconUrl(row.icon);
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => {
    img.replaceWith(bagGlyph(row.glyph || row.iconHint));
  }, { once: true });
  return img;
}

function strokeGlyph(paths) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('inv-glyph');
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
  }
  return svg;
}

export function bagGlyph(category) {
  return strokeGlyph(BAG_GLYPHS[category] || BAG_GLYPHS.relic);
}

export function cmdClass(kind) {
  if (kind === 'Primary') return 'btn btn-sm btn-seal';
  if (kind === 'Danger') return 'btn btn-sm btn-danger';
  return 'btn btn-sm';
}

export function planCommands(cmds) {
  const main = cmds.find((c) => c.isMain) || null;
  const common = cmds.filter((c) => c !== main && !c.group);
  const groups = new Map();
  for (const cmd of cmds) {
    if (cmd === main || !cmd.group) continue;
    if (!groups.has(cmd.group)) groups.set(cmd.group, []);
    groups.get(cmd.group).push(cmd);
  }
  return { main, common, groups, isPlanned: Boolean(main) || groups.size > 0 };
}

export function plannedCmdClass(cmd, isMain) {
  if (isMain) return 'btn btn-sm btn-seal btn-main';
  if (cmd.kind === 'Danger') return 'btn btn-sm btn-danger';
  return cmd.kind === 'Ghost' ? 'btn btn-sm btn-ghost' : 'btn btn-sm';
}

export function costLabel(cmd) {
  return cmd.cost ? `${cmd.label} (${cmd.cost})` : cmd.label;
}

/** row.progress as a word, a number and a thin bar. */
export function progressBar(data) {
  const value = Number(data.value) || 0;
  const max = Number(data.max) || 0;
  const progress = el('div', 'row-progress-wrap');
  const meta = el('div', 'row-progress-meta');
  meta.appendChild(el('span', '', data.label || ''));
  meta.appendChild(el('span', 'tabular-nums', `${value}/${max}`));
  const track = el('div', 'row-progress-track');
  const fill = el('div', 'row-progress-fill');
  fill.style.transform = `scaleX(${Math.max(0, Math.min(1, max > 0 ? value / max : 0))})`;
  track.appendChild(fill);
  progress.append(meta, track);
  return progress;
}

export function tagChip(data) {
  return data ? el('span', `row-flag is-${data.tone || 'good'}`, data.text) : null;
}

export function rowFlag(row) {
  return tagChip(row.flag);
}

export const PIPS = 5;

/** row.progress as five small marks, for places too small for a bar. */
export function pips(data) {
  const value = Number(data.value) || 0;
  const filled = Math.ceil((value / (Number(data.max) || 100)) * PIPS);
  const node = el('span', 'pips');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `Giao tình ${value}/${data.max}`);
  for (let i = 0; i < PIPS; i++) node.appendChild(el('i', i < filled ? 'is-on' : ''));
  return node;
}

/** A person in the family tree. */
export function treeNode(person, className = '') {
  const node = el('div', `tree-node ${className}`.trim());
  node.append(el('span', 'tree-role', person.role), portrait(person.portrait, person.name), el('span', 'tree-name', person.name));
  if (person.note) node.appendChild(el('span', 'tree-note', person.note));
  return node;
}

/** Optional screen.familyTree: player, spouse beside, heirs and disciples below on a dashed line (no shared blood). */
export function familyTree(tree) {
  const wrap = el('div', 'family-tree');
  const couple = el('div', 'tree-couple');
  couple.appendChild(treeNode(tree.self, 'is-self'));
  if (tree.spouse) couple.append(el('span', 'tree-bond'), treeNode(tree.spouse));
  wrap.appendChild(couple);
  if (tree.below.length > 0) {
    const below = el('div', 'tree-below');
    for (const person of tree.below) below.appendChild(treeNode(person));
    if (tree.hiddenCount > 0) below.appendChild(treeNode({ role: 'Môn đồ', name: `Và ${tree.hiddenCount} người nữa`, portrait: null }, 'is-rest'));
    wrap.append(below, el('p', 'tree-legend', 'Nét đứt: thu nhận về, không cùng huyết thống.'));
  } else if (!tree.spouse) {
    wrap.appendChild(el('p', 'tree-legend', tree.emptyText));
  }
  return wrap;
}

let tipEl = null;
let tipAnchor = null;

export function hideTip() {
  if (!tipAnchor) return;
  tipAnchor.removeAttribute('aria-describedby');
  tipAnchor = null;
  if (tipEl.matches(':popover-open')) tipEl.hidePopover();
}

/** The one tooltip of the page. It lives in the top layer, so scrolling panels never clip it. */
function tooltip() {
  if (tipEl) return tipEl;
  tipEl = el('div', 'help-tip');
  tipEl.id = 'help-tip';
  tipEl.setAttribute('role', 'tooltip');
  tipEl.popover = 'manual';
  document.body.appendChild(tipEl);
  document.addEventListener('pointerdown', (e) => {
    if (!tipAnchor?.contains(e.target)) hideTip();
  }, true);
  document.addEventListener('scroll', hideTip, true);
  // Escape closes the tooltip first and leaves the drawer behind it open.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !tipAnchor) return;
    e.stopPropagation();
    hideTip();
  }, true);
  return tipEl;
}

function showTip(anchor, lines, title) {
  const tip = tooltip();
  hideTip();
  tip.replaceChildren(...(title ? [el('strong', '', title)] : []), ...lines.map((text) => el('p', '', text)));
  tip.showPopover();
  const at = anchor.getBoundingClientRect();
  const { width, height } = tip.getBoundingClientRect();
  const margin = 8;
  const left = Math.max(margin, Math.min(at.left + at.width / 2 - width / 2, window.innerWidth - width - margin));
  const above = at.top - height - margin;
  tip.style.left = `${left}px`;
  tip.style.top = `${above >= margin ? above : at.bottom + margin}px`;
  tipAnchor = anchor;
  anchor.setAttribute('aria-describedby', tip.id);
}

/** Tooltip on hover or keyboard focus; a tap toggles it on touch screens. */
export function attachTip(anchor, lines, title = '') {
  let isMouse = false;
  const show = () => showTip(anchor, lines, title);
  anchor.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(); });
  anchor.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(); });
  anchor.addEventListener('pointerdown', (e) => { isMouse = e.pointerType === 'mouse'; });
  anchor.addEventListener('focus', () => { if (anchor.matches(':focus-visible')) show(); });
  anchor.addEventListener('blur', hideTip);
  anchor.addEventListener('click', () => {
    if (tipAnchor === anchor && !isMouse) hideTip();
    else show();
  });
  return anchor;
}

/** Small "?" that explains the fact beside it. */
export function helpButton(label, lines) {
  const btn = el('button', 'help-btn', '?');
  btn.type = 'button';
  btn.setAttribute('aria-label', `Giải thích ${label}`);
  return attachTip(btn, lines);
}

export const LONG_DETAIL = 110;
export const MAX_DETAILS = 7;

export function isFigure(value) {
  return /^[-+×]?\d/.test(value);
}

/** Columns of a row that say something its title does not. */
export function cellFacts(sec, row) {
  const title = String(row.title || row.cells?.[0] || '');
  const withoutTitle = (text) => (title && text !== title && text.startsWith(title) ? text.slice(title.length).replace(/^[\s·(]+|\)$/g, '') : text);
  return (row.cells || [])
    .map((value, i) => ({ label: sec?.columns?.[i] || '', value: withoutTitle(String(value ?? '').trim()) }))
    .filter(({ value }) => value && value !== '—' && !(title.includes(value) && !isFigure(value)));
}

/** Panel facts: the row's own details plus every column they do not repeat; long texts go behind "Xem thêm". */
export function splitDetails(sec, row) {
  const details = row.details || [];
  if (details.some((d) => d.isMore)) {
    return { shown: details.filter((d) => !d.isMore), more: details.filter((d) => d.isMore) };
  }
  const known = new Set(details.flatMap((d) => [d.label, String(d.value)]));
  const facts = cellFacts(sec, row).filter((f) => !known.has(f.label) && !known.has(f.value));
  const all = [...facts, ...details];
  const short = all.filter((d) => String(d.value).length <= LONG_DETAIL);
  const long = all.filter((d) => String(d.value).length > LONG_DETAIL);
  if (short.length === 0) return { shown: long, more: [] };
  return { shown: short.slice(0, MAX_DETAILS), more: [...short.slice(MAX_DETAILS), ...long] };
}

/** Commands safe to run straight from a row. Ones that need a quantity wait for the panel and its stepper. */
export function quickCommands(cmds) {
  // A screen may name the buttons its rows show, two at most.
  const picked = cmds.filter((c) => c.isQuick);
  if (picked.length > 0) return picked.slice(0, 2);
  const { main, isPlanned } = planCommands(cmds);
  if (isPlanned) return main && !main.requiresQuantity ? [main] : [];
  const direct = cmds.filter((c) => !c.requiresQuantity);
  if (direct.length <= 2) return direct;
  return direct.filter((c) => c.kind === 'Primary').slice(0, 1);
}

/** Tooltip lines of a bag item: its kind, then every detail that says more than that. */
export function itemTipLines(row) {
  const facts = (row.details || []).filter((d) => d.value && d.value !== '—' && d.value !== row.subtitle);
  return [row.subtitle, ...facts.map((d) => `${d.label}: ${d.value}`)].filter(Boolean);
}

/** Read-only facts as a strip of icons: the name and what it means wait in the tooltip. */
/** Where the player stands on a ladder of ranks, and what the next step still asks for. */
export function renderLadder({ steps, current, needs, note }) {
  const node = el('div', 'rank-ladder');
  const line = el('div', 'rank-ladder-line');
  line.append(el('strong', '', steps[current] || '—'));
  if (steps[current + 1]) line.append(el('span', 'rank-ladder-arrow', '→'), el('span', '', steps[current + 1]));
  line.append(el('span', 'rank-ladder-count tabular', `${current + 1}/${steps.length}`));
  const track = el('div', 'rank-ladder-steps');
  steps.forEach((_, index) => track.appendChild(el('span', index < current ? 'is-past' : index === current ? 'is-now' : '')));
  node.append(line, track, ...needs.map(progressBar));
  if (note) node.appendChild(el('p', 'section-note', note));
  return node;
}

/** Small daily acts: one button each; what cannot be done now is dimmed and says why. */
export function renderActionChips(items) {
  const wrap = el('div', 'action-chips');
  for (const { row, origIdx } of items) {
    const commands = row.commands || [];
    for (const cmd of commands) {
      const btn = el('button', `action-chip${cmd.kind === 'Primary' ? ' is-main' : ''}`);
      btn.type = 'button';
      btn.dataset.ridx = String(origIdx);
      btn.append(el('strong', '', cmd.label), el('span', '', (cmd.cost === '0 ngày' ? '' : cmd.cost) || row.cells[1] || ''));
      const lines = (row.details || []).filter((d) => d.value).map((d) => `${d.label}: ${d.value}`);
      if (lines.length > 0) btn.title = lines.join('\n');
      btn.addEventListener('click', () => this.triggerCommand(cmd));
      wrap.appendChild(btn);
    }
    if (commands.length === 0) {
      const done = el('span', 'action-chip is-done');
      done.append(el('strong', '', row.title), el('span', '', row.cells[2] || ''));
      wrap.appendChild(done);
    }
  }
  return wrap;
}

const ROOT_NODES = { metal_root: ['metal', 'Kim'], wood_root: ['wood', 'Mộc'], water_root: ['water', 'Thủy'], fire_root: ['fire', 'Hỏa'], earth_root: ['earth', 'Thổ'] };

/** Fate perks: the rare bodies on top, the five roots in a ring around the points left to spend. */
export function renderDestinyWheel(sec, items, sIdx) {
  const wrap = el('div', 'destiny');
  const gifts = el('div', 'destiny-gifts');
  const ring = el('div', 'destiny-ring');
  const centre = el('div', 'destiny-centre');
  centre.append(el('strong', 'tabular', String(sec.points ?? 0)), el('span', '', 'điểm mệnh'));
  ring.appendChild(centre);
  let place = 0;
  for (const { row, origIdx } of items) {
    const node = ROOT_NODES[row.perkCode];
    const state = row.isLit ? 'Đã khai' : `${row.cost} điểm`;
    const btn = el('button', `${node ? `destiny-node dao-root-node is-${node[0]}` : 'destiny-gift'}${row.isLit ? ' is-lit' : ''}`);
    btn.type = 'button';
    btn.dataset.sidx = String(sIdx);
    btn.dataset.ridx = String(origIdx);
    btn.setAttribute('aria-label', `${row.title}: ${state}`);
    btn.append(el('strong', '', node ? node[1] : row.title), el('span', '', state));
    btn.addEventListener('click', () => this.selectRow(row, sIdx, origIdx));
    if (node) {
      btn.style.setProperty('--turn', `${place * 72}deg`);
      place += 1;
      ring.appendChild(btn);
    } else gifts.appendChild(btn);
  }
  if (gifts.childElementCount > 0) wrap.appendChild(gifts);
  if (place > 0) wrap.appendChild(ring);
  return wrap;
}

/** One skill tag as an icon; its name and meaning sit in the tooltip. */
export function skillTagIcon(glyph, label, lines = [], tone = '') {
  const btn = el('button', `skill-tag-icon${tone ? ` ${tone}` : ''}`);
  btn.type = 'button';
  btn.setAttribute('aria-label', label);
  btn.appendChild(strokeGlyph(SKILL_GLYPHS[glyph] || SKILL_GLYPHS['role-none']));
  return attachTip(btn, lines, label);
}

export function renderStatusIcons(items) {
  const strip = el('div', 'status-strip');
  for (const { row } of items) {
    const [label, value] = row.cells;
    const btn = el('button', `status-icon${row.isWarning ? ' is-warning' : ''}`);
    btn.type = 'button';
    btn.setAttribute('aria-label', `${label}: ${value}`);
    btn.appendChild(bagGlyph(row.iconHint));
    if (row.badge) btn.appendChild(el('span', 'tabular', row.badge));
    const lines = row.details.filter((d) => d.value).map((d) => `${d.label}: ${d.value}`);
    strip.appendChild(attachTip(btn, lines, `${label}: ${value}`));
  }
  return strip;
}

export function renderBagGrid(sec, items, sIdx, isFiltering) {
  const wrap = el('div', 'inv-bag');
  const grid = el('div', 'inv-bag-grid');
  grid.setAttribute('role', 'list');
  for (const { row, origIdx } of items) {
    const cell = el('button', 'inv-bag-cell');
    cell.type = 'button';
    cell.dataset.sidx = String(sIdx);
    cell.dataset.ridx = String(origIdx);
    if (row.rarityHint) cell.dataset.rarity = String(row.rarityHint).toLowerCase();
    const qty = Number(row.qty) || 0;
    cell.setAttribute('aria-label', `${row.title || 'Vật phẩm'}, ${row.subtitle || ''}, ${qty}`.replace(/,\s*,/g, ','));
    cell.appendChild(bagIcon(row));
    if (qty > 0) cell.appendChild(el('span', 'inv-bag-qty tabular-nums', `×${qty}`));
    // Selecting an item opens its panel, which closes the tooltip; so a tap goes straight to the panel.
    attachTip(cell, itemTipLines(row), row.title);
    cell.addEventListener('click', () => this.selectRow(row, sIdx, origIdx));
    grid.appendChild(cell);
  }

  const bag = this.screen?.bagGrid || {};
  if (!isFiltering) {
    const emptySlots = Math.max(0, Number(bag.emptySlots) || 0);
    const overflowSlots = Math.max(0, Number(bag.overflowSlots) || 0);
    const capacity = Math.max(0, Number(this.screen?.equipment?.capacity) || 0);
    for (let i = 0; i < emptySlots; i++) {
      const cell = el('div', 'inv-bag-cell is-empty');
      cell.setAttribute('aria-hidden', 'true');
      grid.appendChild(cell);
    }
    const shownOverflow = capacity > 0 ? Math.min(overflowSlots, capacity) : overflowSlots;
    for (let i = 0; i < shownOverflow; i++) {
      const cell = el('div', 'inv-bag-cell is-overflow');
      cell.title = 'Dư sức mang';
      cell.setAttribute('aria-hidden', 'true');
      grid.appendChild(cell);
    }
  }

  if (items.length === 0 && (isFiltering || grid.childElementCount === 0)) {
    wrap.appendChild(el('p', 'section-note', sec.emptyText || 'Túi đồ đang trống.'));
  } else {
    wrap.appendChild(grid);
  }
  wrap.appendChild(el('p', 'inv-bag-hint', 'Chạm một ô để xem món. Ô mờ là chỗ còn trống trong sức mang.'));
  return wrap;
}

export function renderRowsSection(sec, items, sIdx) {
  const list = el('div', 'row-list');
  for (const { row, origIdx } of items) {
    const card = el('article', `row-card${row.isMuted ? ' is-muted' : ''}`);
    card.dataset.sidx = String(sIdx);
    card.dataset.ridx = String(origIdx);
    if (row.rarityHint) card.dataset.rarity = String(row.rarityHint).toLowerCase();

    const open = el('button', 'row-open');
    open.type = 'button';
    const title = el('span', 'row-title', row.title || row.cells[0] || '—');
    const flag = rowFlag(row);
    if (flag) title.appendChild(flag);
    appendRowEmblems(title, row);
    if (row.art) open.appendChild(creatureArt(row.art, row.title || row.cells[0]));
    open.appendChild(title);
    const facts = cellFacts(sec, row);
    if (facts.length > 0) {
      const line = el('span', 'row-facts');
      for (const fact of facts) {
        const item = el('span', 'row-fact');
        if (isFigure(fact.value)) item.append(el('span', 'row-fact-label', `${fact.label} `));
        item.append(fact.value);
        line.appendChild(item);
      }
      open.appendChild(line);
    }
    card.appendChild(open);

    const quick = quickCommands(row.commands || []);
    const locateBtn = quick.length === 0 ? this.createLocateBtn(row) : null;
    if (quick.length > 0 || locateBtn) {
      const actions = el('div', 'row-actions');
      for (const cmd of quick) {
        const btn = el('button', cmdClass(cmd.requiresQuantity ? 'Secondary' : cmd.kind), cmd.quickLabel || cmd.label);
        btn.type = 'button';
        const cost = cmd.quickCost || cmd.cost;
        if (cost) btn.appendChild(el('span', 'btn-cost', cost));
        btn.addEventListener('click', () => {
          this.qty = 1; // a row button always deals in one piece
          this.selectRow(row, sIdx, origIdx);
          this.triggerCommand(cmd);
        });
        actions.appendChild(btn);
      }
      if (locateBtn) actions.appendChild(locateBtn);
      card.appendChild(actions);
    }

    card.addEventListener('click', (e) => {
      if (!e.target.closest('.row-actions')) this.selectRow(row, sIdx, origIdx);
    });
    list.appendChild(card);
  }
  return list;
}

export function renderRelationSection(sec, items, sIdx, isFiltering) {
  const map = el('div', 'rel-map');
  const grouping = sec.groupings.find((g) => g.key === this.groupBy) || sec.groupings[0];

  const root = el('div', 'rel-root');
  const rootText = el('div', 'rel-text');
  const rootName = el('div', 'rel-name');
  rootName.append(el('span', 'self-tag', 'Ta'), sec.root.name);
  rootText.append(rootName, el('div', 'rel-line', sec.root.note));
  root.append(portrait(sec.root.portrait, sec.root.name), rootText);
  const sorter = el('div', 'rel-sort');
  sorter.setAttribute('role', 'group');
  sorter.setAttribute('aria-label', 'Xếp theo');
  sorter.appendChild(el('span', 'rel-sort-label', 'Xếp theo'));
  for (const option of sec.groupings) {
    const btn = el('button', `filter-chip${option === grouping ? ' is-active' : ''}`, option.label);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(option === grouping));
    btn.addEventListener('click', () => {
      this.groupBy = option.key;
      this.render(this.screen, { keepSelection: true });
      this.bodyEl.querySelector('.rel-sort .is-active')?.focus({ preventScroll: true });
    });
    sorter.appendChild(btn);
  }
  map.append(sorter, root);

  const branches = el('div', 'rel-branches');
  for (const group of grouping.groups) {
    const members = items.filter(({ row }) => row.groupKeys?.[grouping.key] === group.key);
    if (members.length === 0) continue;
    const label = el('span', 'rel-group-label', group.label);
    const branch = this.disclosure(`rel:${group.key}`, label, `rel-group is-${group.tone || 'plain'}`, { isOpen: group.isOpen, isForced: isFiltering });
    if (group.note && !isFiltering) label.after(el('span', 'rel-group-note', group.note));
    branch.querySelector('summary').appendChild(el('span', 'rel-count', String(members.length)));
    const cards = el('div', 'rel-cards');
    for (const { row, origIdx } of members) cards.appendChild(this.personCard(row, sIdx, origIdx));
    branch.appendChild(cards);
    const joint = el('div', 'rel-branch'); // carries the connector line
    joint.appendChild(branch);
    branches.appendChild(joint);
  }
  map.appendChild(branches);
  return map;
}

export function personCard(row, sIdx, origIdx) {
  const card = el('button', 'rel-card');
  card.type = 'button';
  card.dataset.sidx = String(sIdx);
  card.dataset.ridx = String(origIdx);
  const text = el('span', 'rel-text');
  const place = el('span', `rel-line${row.isHere ? ' is-here' : ''}`, row.place || '');
  text.append(el('span', 'rel-name', row.title), row.chip ? place : el('span', 'rel-line', row.subtitle || ''));
  const foot = el('span', 'rel-foot');
  if (!row.chip) foot.appendChild(place);
  for (const chip of [tagChip(row.chip), rowFlag(row)]) if (chip) foot.appendChild(chip);
  if (row.chip && row.progress) foot.appendChild(pips(row.progress));
  text.appendChild(foot);
  card.append(portrait(row.portrait, row.title), text);
  card.addEventListener('click', () => this.selectRow(row, sIdx, origIdx));
  return card;
}

export function renderCardsSection(sec, items, sIdx) {
  const grid = el('div', 'card-grid');
  const cols = sec.columns || [];
  for (const { row, origIdx } of items) {
    const card = el('article', 'paper-card');
    card.dataset.sidx = String(sIdx);
    card.dataset.ridx = String(origIdx);
    if (row.rarityHint) card.dataset.rarity = String(row.rarityHint).toLowerCase();
    if (row.isMuted) card.classList.add('is-muted');
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      this.selectRow(row, sIdx, origIdx);
    });

    const title = el('div', 'paper-card-title', row.title || row.cells[0] || '—');
    const flag = rowFlag(row);
    if (flag) title.appendChild(flag);
    appendRowEmblems(title, row);
    // Rows with a subtitle or text read as a short note instead of a list of columns.
    const isNote = row.subtitle !== undefined || row.text !== undefined;
    const head = el('div', 'paper-card-head');
    if (row.portrait !== undefined) head.appendChild(portrait(row.portrait, row.cells[0] || row.title));
    else if (row.art) head.appendChild(creatureArt(row.art, row.title || row.cells[0]));
    const names = el('div', 'rel-text');
    names.appendChild(title);
    if (row.subtitle) names.appendChild(el('div', 'paper-card-sub', row.subtitle));
    head.appendChild(names);
    card.appendChild(head);
    if (row.text) card.appendChild(el('p', 'paper-card-text', row.text));
    if (row.note) card.appendChild(el('div', 'paper-card-note', row.note));

    const startCol = row.title ? 0 : 1;
    for (let i = startCol; !isNote && i < Math.min(row.cells.length, startCol + 4); i++) {
      card.appendChild(leaderRow(cols[i] || `Mục ${i + 1}`, row.cells[i]));
    }

    if (row.progress && typeof row.progress === 'object') {
      card.appendChild(progressBar(row.progress));
    }

    const locateBtn = this.createLocateBtn(row);
    const plan = planCommands(row.commands || []);
    if (plan.isPlanned) {
      card.appendChild(this.renderPlannedCardActions(row, plan, locateBtn, () => this.selectRow(row, sIdx, origIdx)));
    } else if (row.commands?.length > 0 || locateBtn) {
      const actions = el('div', 'paper-card-actions');
      if (locateBtn) actions.appendChild(locateBtn);
      for (const cmd of row.commands) {
        const btn = el('button', cmdClass(cmd.kind), cmd.cost ? `${cmd.label} (${cmd.cost})` : cmd.label);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          this.selectRow(row, sIdx, origIdx);
          this.triggerCommand(cmd);
        });
        actions.appendChild(btn);
      }
      card.appendChild(actions);
    }

    grid.appendChild(card);
  }
  return grid;
}

export function renderPlannedCardActions(row, plan, locateBtn, select) {
  const wrap = el('div', 'paper-card-actions');
  const add = (parent, cmd, isMain) => {
    const btn = el('button', plannedCmdClass(cmd, isMain), costLabel(cmd));
    btn.type = 'button';
    btn.addEventListener('click', () => {
      select();
      this.triggerCommand(cmd);
    });
    parent.appendChild(btn);
  };
  if (plan.main) add(wrap, plan.main, true);
  for (const cmd of plan.common) add(wrap, cmd, false);
  if (locateBtn) wrap.appendChild(locateBtn);
  if (plan.groups.size > 0) {
    const more = this.disclosure(`card:${row.key || row.title}`, 'Việc khác');
    for (const [label, cmds] of plan.groups) {
      more.appendChild(el('div', 'cmd-group-label', label));
      const group = el('div', 'action-btn-group');
      for (const cmd of cmds) add(group, cmd, false);
      more.appendChild(group);
    }
    wrap.appendChild(more);
  }
  return wrap;
}
