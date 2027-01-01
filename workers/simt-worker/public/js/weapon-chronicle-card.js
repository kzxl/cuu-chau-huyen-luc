import { el } from './dom-utils.js';

const tallyRows = [
  ['Đời', 'lives'], ['Thực binh', 'devoured'], ['Trảm yêu', 'eliteKills'],
  ['Diệt vương', 'bossKills'], ['Độ kiếp', 'tribs'],
];

/** Render the compact forge and weapon record for an equipped slot. */
export function renderWeaponChronicleCard(slotDto, triggerCommand) {
  if (!slotDto?.chronicle && !slotDto?.ascension) return null;
  const chronicle = slotDto.chronicle || {};
  const ascension = slotDto.ascension || {};
  const card = el('article', 'wk-card');
  const header = el('header', 'wk-head');
  const title = el('div', 'wk-title');
  title.append(el('h3', '', chronicle.displayNameVi || slotDto.name || 'Binh khí'), el('span', 'wk-grade', ascension.gradeNameVi || slotDto.gradeNameVi || 'Phàm Khí'));
  header.appendChild(title);
  if (slotDto.isNatal) header.appendChild(el('span', 'wk-seal', 'Bản Mệnh'));
  const stats = el('div', 'wk-stats tabular-nums');
  stats.append(el('span', '', `LOT ${chronicle.lotCode || slotDto.provenance?.lotCode || '—'}`), el('span', '', `${slotDto.power ?? slotDto.attack ?? slotDto.combatPower ?? 0} lực`));
  header.appendChild(stats);
  card.appendChild(header);

  const grade = Math.max(0, Math.min(5, Number(ascension.grade ?? slotDto.grade ?? 0)));
  const section = el('section', 'wk-section');
  section.appendChild(el('h4', '', 'Thăng Phẩm'));
  const progress = el('div', 'wk-progress');
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-label', 'Tiến độ thăng phẩm');
  progress.setAttribute('aria-valuemin', '0'); progress.setAttribute('aria-valuemax', '5'); progress.setAttribute('aria-valuenow', String(grade));
  const fill = el('span', 'wk-progress-fill'); fill.style.width = `${grade * 20}%`; progress.appendChild(fill);
  section.append(progress, el('span', 'wk-meta tabular-nums', `${grade}/5`));
  if (ascension.canRefine) section.appendChild(el('p', 'wk-meta tabular-nums', `Khí Uẩn ${ascension.kiUan ?? chronicle.kiUan ?? 0}/${ascension.kiUanCost ?? 0}`));
  const refine = el('button', 'btn btn-seal wk-action', 'Nâng cấp vũ khí đang cầm'); refine.type = 'button';
  refine.addEventListener('click', () => triggerCommand?.({ id: `artifact:refine:${slotDto.key}`, label: 'Nâng cấp vũ khí đang cầm', requiresQuantity: false, hasPreview: true }));
  section.appendChild(refine);
  const devourChoices = Array.isArray(ascension.devourChoices) ? ascension.devourChoices : [];
  if (devourChoices.length > 0) {
    const devourRow = el('div', 'wk-inline wk-devour');
    for (const c of devourChoices.slice(0, 3)) {
      const label = `Dung luyện ${c.nameVi} (+${c.kiUanGain} Khí Uẩn)`;
      const devour = el('button', 'btn btn-secondary btn-sm wk-action', label); devour.type = 'button';
      devour.addEventListener('click', () => triggerCommand?.({ id: `artifact:devour:${slotDto.key}:${c.itemId}`, label, requiresQuantity: false, hasPreview: true }));
      devourRow.appendChild(devour);
    }
    section.appendChild(devourRow);
  } else {
    section.appendChild(el('p', 'wk-meta', 'Dung Luyện binh khí dư trong túi để tích Khí Uẩn.'));
  }
  card.appendChild(section);

  const upgradeLog = Array.isArray(chronicle.upgradeLog) ? chronicle.upgradeLog.slice().reverse() : [];
  const logSection = el('section', 'wk-section wk-upgrades'); logSection.appendChild(el('h4', '', 'Lịch Sử Nâng Cấp'));
  const logLine = (entry) => el('li', '', `${entry?.day != null ? `Ngày ${entry.day} · ` : ''}${entry?.text || entry?.kind || ''}`);
  if (upgradeLog.length) {
    const recent = el('ol', 'wk-history-list tabular-nums');
    for (const entry of upgradeLog.slice(0, 3)) recent.appendChild(logLine(entry));
    logSection.appendChild(recent);
    if (upgradeLog.length > 3) {
      const more = el('details', 'wk-history'); more.appendChild(el('summary', '', `Xem thêm ${upgradeLog.length - 3} lần nâng cấp`));
      const older = el('ol', 'wk-history-list tabular-nums');
      for (const entry of upgradeLog.slice(3)) older.appendChild(logLine(entry));
      more.appendChild(older); logSection.appendChild(more);
    }
  } else {
    logSection.appendChild(el('p', 'wk-meta', 'Chưa có nâng cấp nào'));
  }
  card.appendChild(logSection);

  const scars = Array.isArray(chronicle.scars) ? chronicle.scars : [];
  const support = el('section', 'wk-section'); support.appendChild(el('h4', '', 'Bổ Trợ / Vết Nứt'));
  if (scars.length) {
    const row = el('div', 'wk-inline'); row.appendChild(el('span', 'wk-count', `${scars.length} vết nứt`));
    const mend = el('button', 'btn btn-secondary wk-action', 'Sửa vết nứt'); mend.type = 'button';
    mend.addEventListener('click', () => triggerCommand?.({ id: `artifact:mend:${slotDto.key}`, label: 'Sửa vết nứt', requiresQuantity: false, hasPreview: true })); row.appendChild(mend); support.appendChild(row);
  }
  const thunder = Number(chronicle.thunderScars ?? 0);
  if (thunder > 0) support.appendChild(el('span', 'wk-thunder', `Lôi Văn ×${thunder} (+3 lực)`));
  if (support.childNodes.length > 1) card.appendChild(support);

  const milestones = Array.isArray(chronicle.milestones) ? chronicle.milestones : [];
  if (milestones.length || (chronicle.smiths || []).length || chronicle.tally) {
    const timeline = el('section', 'wk-section wk-timeline'); timeline.appendChild(el('h4', '', 'Binh Lịch'));
    const latest = el('div', 'wk-milestones');
    for (const item of milestones.slice(-3).reverse()) latest.appendChild(el('span', 'wk-milestone', item?.labelVi || item?.text || item?.nameVi || String(item)));
    timeline.appendChild(latest);
    const details = el('details', 'wk-history'); details.appendChild(el('summary', '', 'Toàn bộ binh lịch'));
    const list = el('ol', 'wk-history-list');
    for (const item of milestones.slice().reverse()) list.appendChild(el('li', '', item?.labelVi || item?.text || item?.nameVi || String(item)));
    for (const smith of chronicle.smiths || []) list.appendChild(el('li', '', `Thợ rèn: ${smith?.nameVi || smith?.name || smith}`));
    details.appendChild(list);
    const tally = chronicle.tally || {};
    const tallyNode = el('div', 'wk-tally tabular-nums');
    for (const [label, key] of tallyRows) tallyNode.appendChild(el('span', '', `${label}: ${tally[key] ?? 0}`));
    details.appendChild(tallyNode); timeline.appendChild(details); card.appendChild(timeline);
  }
  return card;
}
