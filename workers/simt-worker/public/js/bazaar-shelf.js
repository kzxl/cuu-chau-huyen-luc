/** Bazaar Shelf UI built on shared ui-kit primitives (header, vendor banner, sell strip, 3-col buy shelf). */
import { el } from './dom-utils.js';
import { bagIcon } from './screen-sections.js';
import { tr } from '../engine/core/i18n.js';
import { formatInt } from '@kzxl/zerojs/text';
import {
  uiBadge,
  uiButton,
  uiCard,
  uiDisclosure,
  uiEmptyState,
  uiNpcBanner,
  uiQtyPicker,
  uiQuickLinks,
  uiShelfGrid,
} from './ui-kit.js';

const list = (value) => Array.isArray(value) ? value : [];
const commandByPrefix = (row, prefix) => list(row?.commands).find((command) => String(command?.id || '').startsWith(prefix));
const qtyText = (value) => formatInt(Number(value) || 0);

export function renderBazaarHeader(screen, { onOpenScreen = () => {}, onOpenPerson = () => {} } = {}) {
  const section = el('section', 'bz-header');
  const quickLinks = list(screen?.bazaarMeta?.quickLinks);
  if (quickLinks.length) {
    section.appendChild(uiQuickLinks(quickLinks, {
      ariaLabel: tr('bazaarShelf.quickLinks', 'Lối tắt'),
      onOpen: (screenId) => onOpenScreen(screenId),
      className: 'bz-quicklinks',
    }));
  }

  const guideNodes = [];
  const copy = el('div', 'bz-guide-copy');
  if (screen?.statusLine) copy.appendChild(el('p', '', screen.statusLine));
  if (screen?.recommendation) copy.appendChild(el('p', '', screen.recommendation));
  const notes = list(screen?.adviceNotes);
  if (notes.length) {
    const ul = el('ul', 'bz-advice-notes');
    for (const note of notes) ul.appendChild(el('li', '', typeof note === 'string' ? note : note?.text || note?.label || ''));
    copy.appendChild(ul);
  }
  guideNodes.push(copy);
  section.appendChild(uiDisclosure(tr('bazaarShelf.guideTitle', 'Mẹo giao thương'), guideNodes, { className: 'bz-guide' }));

  const vendor = screen?.vendor;
  if (vendor) {
    const patience = Number(vendor.patience) || 0;
    const maxPatience = Number(vendor.maxPatience) || patience;
    const badges = [
      uiBadge(`${tr('bazaarShelf.affinity', 'Hảo cảm')} ${qtyText(vendor.affinity)}/100`, { tone: 'good', className: 'bz-affinity' }),
      uiBadge(
        patience > 0
          ? `${tr('bazaarShelf.patience', 'Trả giá còn')} ${qtyText(patience)}/${qtyText(maxPatience)}`
          : tr('bazaarShelf.noPatience', 'hết lượt'),
        { tone: patience > 0 ? 'gold' : 'danger', className: `bz-patience${patience <= 0 ? ' is-empty' : ''}` }
      ),
    ];
    section.appendChild(uiNpcBanner(vendor, {
      quote: vendor.quoteVi || tr('bazaarShelf.vendorQuote', 'Cứ xem hàng, đạo hữu. Giá cả có thể thương lượng.'),
      badges,
      onOpen: (id) => onOpenPerson(id),
      className: 'bz-vendor-card',
    }));
  }
  return section;
}

export function renderBazaarSellStrip(sellSection, filteredEntries = [], { triggerCommand = () => {}, onSelectRow = () => {} } = {}) {
  const content = [];
  if (!filteredEntries.length) {
    content.push(uiEmptyState(sellSection?.emptyText || tr('bazaarShelf.emptySell', 'Túi đang trống, chưa có gì để bán.'), { className: 'bz-sell-empty' }));
  } else {
    const rows = el('div', 'bz-sell-rows');
    for (const row of filteredEntries) {
      const item = el('article', 'bz-sell-row');
      const thumb = el('span', 'bz-sell-thumb');
      thumb.appendChild(bagIcon(row));
      const copy = el('button', 'bz-sell-copy');
      copy.type = 'button';
      copy.append(el('strong', '', row.title || row.name || ''), el('span', 'bz-category', row.categoryLabelVi || ''));
      copy.addEventListener('click', () => onSelectRow(row));
      const qty = Number(row.ownedQty) || 0;
      const stats = el('span', 'bz-sell-stats');
      stats.append(el('span', 'bz-price tabular-nums', qtyText(row.unitPrice)), el('span', 'bz-quantity tabular-nums', qtyText(qty)));
      const actions = el('span', 'bz-sell-actions');
      const sellCmd = commandByPrefix(row, 'sell:');
      if (sellCmd) {
        actions.appendChild(uiButton(tr('bazaarShelf.sellOne', 'Bán 1'), { size: 'sm', stopPropagation: true, className: 'bz-action', onClick: () => triggerCommand(sellCmd, 1) }));
        if (qty > 1) actions.appendChild(uiButton(tr('bazaarShelf.sellAll', 'Bán hết'), { size: 'sm', stopPropagation: true, className: 'bz-action', onClick: () => triggerCommand(sellCmd, qty) }));
      }
      const listCmd = commandByPrefix(row, 'list:');
      if (listCmd) actions.appendChild(uiButton(tr('bazaarShelf.listStall', 'Bày sạp'), { size: 'sm', stopPropagation: true, className: 'bz-action', onClick: () => triggerCommand(listCmd, 1) }));
      item.append(thumb, copy, stats, actions);
      rows.appendChild(item);
    }
    content.push(rows);
  }
  return uiDisclosure(sellSection?.heading || tr('bazaarShelf.sellHeading', 'Đồ trong túi'), content, {
    open: true,
    count: qtyText(filteredEntries.length),
    meta: `${tr('bazaarShelf.sellPrice', 'Giá bán')} · ${tr('bazaarShelf.owned', 'Đang có')}`,
    className: 'bz-sell-strip',
    summaryClassName: 'bz-sell-summary',
  });
}

function itemCard(row, triggerCommand, onSelectRow, selectedKey) {
  const selected = row.key === selectedKey;
  const card = uiCard({
    selected,
    muted: Boolean(row.isMuted),
    className: 'bz-item-card',
    onClick: () => onSelectRow(row),
  });
  const rarity = String(row.rarity || 'common').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const thumb = el('span', `bz-thumb is-${rarity}`);
  thumb.appendChild(bagIcon(row));
  const copy = el('span', 'bz-item-copy');
  const title = el('span', 'bz-item-titleline');
  title.appendChild(el('strong', 'bz-item-title', row.title || row.name || ''));
  if (row.flag?.tone === 'good') title.appendChild(uiBadge(tr('bazaarShelf.goodDeal', 'Giá hời'), { tone: 'good', className: 'bz-flag' }));
  if (row.isSpecialty) title.appendChild(uiBadge(tr('bazaarShelf.specialty', 'Đặc sản'), { tone: 'gold', className: 'bz-flag is-specialty' }));
  const price = el('span', 'bz-item-priceline');
  price.appendChild(el('strong', 'bz-price tabular-nums', qtyText(row.unitPrice)));
  const delta = Number(row.priceDeltaPct);
  if (Number.isFinite(delta)) {
    price.appendChild(uiBadge(`${delta > 0 ? '+' : ''}${qtyText(delta)}%`, {
      tone: delta < 0 ? 'good' : delta > 0 ? 'danger' : 'neutral',
      className: `bz-delta tabular-nums${delta < 0 ? ' is-cheap' : delta > 0 ? ' is-high' : ''}`,
    }));
  }
  const meta = el('span', 'bz-item-metaline', row.categoryLabelVi || '');
  if (Number(row.ownedQty) > 0) meta.appendChild(uiBadge(`${tr('bazaarShelf.owned', 'Đang có')} ×${qtyText(row.ownedQty)}`, { className: 'bz-owned tabular-nums' }));
  copy.append(title, price, meta);
  card.append(thumb, copy);
  if (selected) {
    const tray = el('span', 'bz-inline-buy');
    const picker = uiQtyPicker({ options: [1, 5, 10], value: 1 });
    tray.appendChild(picker);
    const buyCmd = commandByPrefix(row, 'buy:');
    const haggleCmd = commandByPrefix(row, 'haggle:');
    if (buyCmd) {
      tray.appendChild(uiButton(tr('bazaarShelf.buy', 'Mua'), {
        variant: 'primary',
        size: 'sm',
        stopPropagation: true,
        className: 'bz-buy-primary',
        onClick: () => triggerCommand({ ...buyCmd, requiresQuantity: false }, Number(picker.dataset.quantity) || 1),
      }));
    }
    if (haggleCmd) {
      tray.appendChild(uiButton(tr('bazaarShelf.haggle', 'Trả giá'), {
        variant: 'secondary',
        size: 'sm',
        stopPropagation: true,
        className: 'bz-haggle-secondary',
        onClick: () => triggerCommand(haggleCmd, 1),
      }));
    }
    card.appendChild(tray);
  }
  return card;
}

export function renderBazaarBuyGrid(buySection, filteredEntries = [], { triggerCommand = () => {}, onSelectRow = () => {}, selectedKey = null, keepsOpen = false } = {}) {
  const grid = uiShelfGrid({ cols: 3, className: 'bz-shelf-grid' });
  const mainEntries = filteredEntries.filter((row) => !row.isMore);
  const moreEntries = filteredEntries.filter((row) => row.isMore);
  for (const row of keepsOpen ? filteredEntries : mainEntries) grid.appendChild(itemCard(row, triggerCommand, onSelectRow, selectedKey));
  if (!keepsOpen && moreEntries.length) {
    const extra = uiShelfGrid({ cols: 3, className: 'bz-shelf-grid bz-shelf-more' });
    for (const row of moreEntries) extra.appendChild(itemCard(row, triggerCommand, onSelectRow, selectedKey));
    const more = uiDisclosure(`${buySection?.moreLabel || tr('bazaarShelf.moreGoods', 'Hàng khác')} (${moreEntries.length})`, [extra], { className: 'more' });
    grid.appendChild(more);
  }
  return grid;
}
