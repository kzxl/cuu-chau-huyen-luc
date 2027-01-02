import { el, portrait } from './dom-utils.js';
import { bagIcon } from './screen-sections.js';
import { tr } from '../engine/core/i18n.js';
import { formatInt } from '@kzxl/zerojs/text';

const list = (value) => Array.isArray(value) ? value : [];
const commandByPrefix = (row, prefix) => list(row?.commands).find((command) => String(command?.id || '').startsWith(prefix));
const button = (label, className, onClick) => {
  const node = el('button', className, label);
  node.type = 'button';
  node.addEventListener('click', (event) => { event.stopPropagation(); onClick(); });
  return node;
};
const qtyText = (value) => formatInt(Number(value) || 0);

export function renderBazaarHeader(screen, { onOpenScreen = () => {}, onOpenPerson = () => {} } = {}) {
  const section = el('section', 'bz-header');
  const quickLinks = list(screen?.bazaarMeta?.quickLinks);
  if (quickLinks.length) {
    const bar = el('nav', 'bz-quicklinks');
    bar.setAttribute('aria-label', tr('bazaarShelf.quickLinks', 'Lối tắt'));
    for (const link of quickLinks) bar.appendChild(button(link.label || link.title || '', 'bz-quicklink', () => onOpenScreen(link.screenId)));
    section.appendChild(bar);
  }
  const guide = el('details', 'bz-guide');
  guide.appendChild(el('summary', '', tr('bazaarShelf.guideTitle', 'Mẹo giao thương')));
  const content = el('div', 'bz-guide-copy');
  if (screen?.statusLine) content.appendChild(el('p', '', screen.statusLine));
  if (screen?.recommendation) content.appendChild(el('p', '', screen.recommendation));
  const notes = list(screen?.adviceNotes);
  if (notes.length) {
    const ul = el('ul', 'bz-advice-notes');
    for (const note of notes) ul.appendChild(el('li', '', typeof note === 'string' ? note : note?.text || note?.label || ''));
    content.appendChild(ul);
  }
  guide.appendChild(content);
  section.appendChild(guide);
  const vendor = screen?.vendor;
  if (vendor) {
    const card = el('article', 'bz-vendor-card');
    const open = () => onOpenPerson(vendor.id);
    const face = button('', 'bz-vendor-portrait', open);
    face.appendChild(portrait(vendor.portrait, vendor.nameVi));
    const identity = button('', 'bz-vendor-identity', open);
    identity.append(el('strong', '', vendor.nameVi || ''), el('span', 'bz-vendor-title', vendor.titleVi || vendor.title || ''));
    const quote = el('blockquote', 'bz-vendor-quote', vendor.quoteVi || tr('bazaarShelf.vendorQuote', 'Cứ xem hàng, đạo hữu. Giá cả có thể thương lượng.'));
    const affinity = el('span', 'bz-affinity', `${tr('bazaarShelf.affinity', 'Hảo cảm')} ${qtyText(vendor.affinity)}/100`);
    const patience = Number(vendor.patience) || 0;
    const maxPatience = Number(vendor.maxPatience) || patience;
    const badge = el('span', `bz-patience${patience <= 0 ? ' is-empty' : ''}`, patience > 0
      ? `${tr('bazaarShelf.patience', 'Trả giá còn')} ${qtyText(patience)}/${qtyText(maxPatience)}`
      : tr('bazaarShelf.noPatience', 'hết lượt'));
    card.append(face, identity, quote, affinity, badge);
    section.appendChild(card);
  }
  return section;
}

export function renderBazaarSellStrip(sellSection, filteredEntries = [], { triggerCommand = () => {}, onSelectRow = () => {} } = {}) {
  const details = el('details', 'bz-sell-strip');
  details.open = true;
  const summary = el('summary', 'bz-sell-summary');
  summary.append(el('strong', '', sellSection?.heading || tr('bazaarShelf.sellHeading', 'Đồ trong túi')),
    el('span', 'bz-count tabular-nums', qtyText(filteredEntries.length)),
    el('span', 'bz-sell-labels', `${tr('bazaarShelf.sellPrice', 'Giá bán')} · ${tr('bazaarShelf.owned', 'Đang có')}`));
  details.appendChild(summary);
  if (!filteredEntries.length) {
    details.appendChild(el('p', 'bz-sell-empty', sellSection?.emptyText || tr('bazaarShelf.emptySell', 'Túi đang trống, chưa có gì để bán.')));
    return details;
  }
  const rows = el('div', 'bz-sell-rows');
  for (const row of filteredEntries) {
    const item = el('article', 'bz-sell-row');
    const thumb = el('span', 'bz-sell-thumb'); thumb.appendChild(bagIcon(row));
    const copy = el('button', 'bz-sell-copy'); copy.type = 'button';
    copy.append(el('strong', '', row.title || row.name || ''), el('span', 'bz-category', row.categoryLabelVi || ''));
    copy.addEventListener('click', () => onSelectRow(row));
    const qty = Number(row.ownedQty) || 0;
    const stats = el('span', 'bz-sell-stats');
    stats.append(el('span', 'bz-price tabular-nums', qtyText(row.unitPrice)), el('span', 'bz-quantity tabular-nums', qtyText(qty)));
    const actions = el('span', 'bz-sell-actions');
    const sellCmd = commandByPrefix(row, 'sell:');
    if (sellCmd) {
      actions.appendChild(button(tr('bazaarShelf.sellOne', 'Bán 1'), 'bz-action', () => triggerCommand(sellCmd, 1)));
      if (qty > 1) actions.appendChild(button(tr('bazaarShelf.sellAll', 'Bán hết'), 'bz-action', () => triggerCommand(sellCmd, qty)));
    }
    const listCmd = commandByPrefix(row, 'list:');
    if (listCmd) actions.appendChild(button(tr('bazaarShelf.listStall', 'Bày sạp'), 'bz-action', () => triggerCommand(listCmd, 1)));
    item.append(thumb, copy, stats, actions);
    rows.appendChild(item);
  }
  details.appendChild(rows);
  return details;
}

function itemCard(row, triggerCommand, onSelectRow, selectedKey) {
  const selected = row.key === selectedKey;
  const card = el('article', `bz-item-card${selected ? ' is-selected' : ''}${row.isMuted ? ' is-muted' : ''}`);
  const rarity = String(row.rarity || 'common').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const thumb = el('span', `bz-thumb is-${rarity}`); thumb.appendChild(bagIcon(row));
  const copy = el('span', 'bz-item-copy');
  const title = el('span', 'bz-item-titleline'); title.appendChild(el('strong', 'bz-item-title', row.title || row.name || ''));
  if (row.flag?.tone === 'good') title.appendChild(el('span', 'bz-flag is-good', tr('bazaarShelf.goodDeal', 'Giá hời')));
  if (row.isSpecialty) title.appendChild(el('span', 'bz-flag is-specialty', tr('bazaarShelf.specialty', 'Đặc sản')));
  const price = el('span', 'bz-item-priceline');
  price.appendChild(el('strong', 'bz-price tabular-nums', qtyText(row.unitPrice)));
  const delta = Number(row.priceDeltaPct);
  if (Number.isFinite(delta)) price.appendChild(el('span', `bz-delta tabular-nums${delta < 0 ? ' is-cheap' : delta > 0 ? ' is-high' : ''}`, `${delta > 0 ? '+' : ''}${qtyText(delta)}%`));
  const meta = el('span', 'bz-item-metaline', row.categoryLabelVi || '');
  if (Number(row.ownedQty) > 0) meta.appendChild(el('span', 'bz-owned tabular-nums', `${tr('bazaarShelf.owned', 'Đang có')} ×${qtyText(row.ownedQty)}`));
  copy.append(title, price, meta);
  card.append(thumb, copy);
  card.addEventListener('click', () => onSelectRow(row));
  if (selected) {
    const tray = el('span', 'bz-inline-buy');
    const buyCmd = commandByPrefix(row, 'buy:');
    const haggleCmd = commandByPrefix(row, 'haggle:');
    for (const amount of [1, 5, 10]) tray.appendChild(button(`×${amount}`, 'bz-qty-button', () => { tray.dataset.quantity = String(amount); }));
    if (buyCmd) tray.appendChild(button(tr('bazaarShelf.buy', 'Mua'), 'bz-buy-primary', () => triggerCommand({ ...buyCmd, requiresQuantity: false }, Number(tray.dataset.quantity) || 1)));
    if (haggleCmd) tray.appendChild(button(tr('bazaarShelf.haggle', 'Trả giá'), 'bz-haggle-secondary', () => triggerCommand(haggleCmd, 1)));
    card.appendChild(tray);
  }
  return card;
}

export function renderBazaarBuyGrid(buySection, filteredEntries = [], { triggerCommand = () => {}, onSelectRow = () => {}, selectedKey = null, keepsOpen = false } = {}) {
  const grid = el('div', 'bz-shelf-grid');
  const mainEntries = filteredEntries.filter((row) => !row.isMore);
  const moreEntries = filteredEntries.filter((row) => row.isMore);
  for (const row of keepsOpen ? filteredEntries : mainEntries) grid.appendChild(itemCard(row, triggerCommand, onSelectRow, selectedKey));
  if (!keepsOpen && moreEntries.length) {
    const more = el('details', 'more');
    more.appendChild(el('summary', '', `${buySection?.moreLabel || tr('bazaarShelf.moreGoods', 'Hàng khác')} (${moreEntries.length})`));
    const extra = el('div', 'bz-shelf-grid bz-shelf-more');
    for (const row of moreEntries) extra.appendChild(itemCard(row, triggerCommand, onSelectRow, selectedKey));
    more.appendChild(extra);
    grid.appendChild(more);
  }
  return grid;
}
