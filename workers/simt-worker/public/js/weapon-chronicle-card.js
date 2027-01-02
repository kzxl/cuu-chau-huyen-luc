import { el } from './dom-utils.js';
import { t, tr } from '../engine/core/i18n.js';
import { localizeText } from '../engine/core/localize-dto.js';

const getTallyRows = () => [
  [t('weaponUi.tallyLives'), 'lives'], [t('weaponUi.tallyDevoured'), 'devoured'], [t('weaponUi.tallyElite'), 'eliteKills'],
  [t('weaponUi.tallyBoss'), 'bossKills'], [t('weaponUi.tallyTribs'), 'tribs'],
];

/** One command button inside the 2-column action grid; every action routes through the normal command path. */
function actionButton(label, command, triggerCommand, tone = 'btn-secondary') {
  const displayLabel = localizeText(label);
  const btn = el('button', `btn ${tone} wk-action`, displayLabel);
  btn.type = 'button';
  btn.addEventListener('click', () => triggerCommand?.({ requiresQuantity: false, hasPreview: true, ...command, label: localizeText(command?.label || label) }));
  return btn;
}

/**
 * Render the compact forge and weapon record for an equipped slot.
 * `options.compact` is set when the provenance card already shows the name and LOT, so the header drops them.
 */
export function renderWeaponChronicleCard(slotDto, triggerCommand, options = {}) {
  if (!slotDto?.chronicle && !slotDto?.ascension) return null;
  const compact = Boolean(options.compact);
  const chronicle = slotDto.chronicle || {};
  const ascension = slotDto.ascension || {};
  const isNatal = Boolean(slotDto.isNatal || ascension.isNatal);
  const card = el('article', compact ? 'wk-card is-compact' : 'wk-card');
  const header = el('header', 'wk-head');
  const title = el('div', 'wk-title');
  if (!compact) title.appendChild(el('h3', '', chronicle.displayNameVi || slotDto.name || t('weaponUi.fallback')));
  title.appendChild(el('span', 'wk-grade', ascension.gradeNameVi || slotDto.gradeNameVi || t('weaponUi.mortalGrade')));
  if (isNatal) title.appendChild(el('span', 'wk-seal', t('weaponUi.natal')));
  header.appendChild(title);
  const stats = el('div', 'wk-stats tabular-nums');
  if (!compact) stats.appendChild(el('span', '', `LOT ${chronicle.lotCode || slotDto.provenance?.lotCode || '—'}`));
  const rawPower = slotDto.power ?? slotDto.attack ?? slotDto.combatPower;
  const parsedPower = rawPower != null ? Number(rawPower) : Number(String(slotDto.effect || '').match(/\+(\d+)\s*(?:chiến lực|combat power)/i)?.[1] ?? 0);
  if (parsedPower > 0) stats.appendChild(el('span', '', t('weaponUi.powerUnit', { n: parsedPower })));
  header.appendChild(stats);
  card.appendChild(header);

  const grade = Math.max(0, Math.min(5, Number(ascension.grade ?? slotDto.grade ?? 0)));
  const scars = Array.isArray(chronicle.scars) ? chronicle.scars : [];
  const scarCount = scars.length || Number(ascension.scarsCount ?? 0);
  const section = el('section', 'wk-section');
  section.appendChild(el('h4', '', t('weaponUi.ascension')));
  const progress = el('div', 'wk-progress');
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-label', t('weaponUi.progressAria'));
  progress.setAttribute('aria-valuemin', '0'); progress.setAttribute('aria-valuemax', '5'); progress.setAttribute('aria-valuenow', String(grade));
  const fill = el('span', 'wk-progress-fill'); fill.style.width = `${grade * 20}%`; progress.appendChild(fill);
  section.append(progress, el('span', 'wk-meta tabular-nums', `${grade}/5`));
  if (ascension.canRefine) section.appendChild(el('p', 'wk-meta tabular-nums', t('weaponUi.kiUan', { cur: ascension.kiUan ?? chronicle.kiUan ?? 0, cost: ascension.kiUanCost ?? 0 })));

  // 2-column action grid: refine spans both columns; bond / imprint / mend / devour fill the cells below.
  const grid = el('div', 'wk-action-grid');
  const refine = actionButton('Tế luyện · Nâng cấp vũ khí đang cầm', { id: `artifact:refine:${slotDto.key}`, label: 'Nâng cấp vũ khí đang cầm' }, triggerCommand, 'btn-seal');
  refine.classList.add('wk-action-wide');
  if (ascension.canRefine === false) {
    refine.disabled = true;
    refine.textContent = t('weaponUi.refineMax');
  }
  grid.appendChild(refine);
  if (!isNatal) grid.appendChild(actionButton('Kết Bản Mệnh', { id: `artifact:bond:${slotDto.key}` }, triggerCommand));
  if (grade >= 1) grid.appendChild(actionButton('Khắc Khí Văn', { id: `workshop:imprint:${slotDto.key}` }, triggerCommand));
  if (scarCount > 0) grid.appendChild(actionButton('Sửa vết nứt', { id: `artifact:mend:${slotDto.key}` }, triggerCommand));
  const devourChoices = Array.isArray(ascension.devourChoices) ? ascension.devourChoices : [];
  for (const c of devourChoices.slice(0, 3)) {
    const label = t('weaponUi.devour', { name: c.nameVi, gain: c.kiUanGain });
    grid.appendChild(actionButton(label, { id: `artifact:devour:${slotDto.key}:${c.itemId}`, label }, triggerCommand));
  }
  section.appendChild(grid);
  if (devourChoices.length === 0) section.appendChild(el('p', 'wk-meta', t('weaponUi.devourHint')));
  card.appendChild(section);

  const upgradeLog = Array.isArray(chronicle.upgradeLog) ? chronicle.upgradeLog.slice().reverse() : [];
  const logSection = el('section', 'wk-section wk-upgrades'); logSection.appendChild(el('h4', '', tr('weaponUi.upgradeLog', 'Lịch Sử Nâng Cấp')));
  const logLine = (entry) => el('li', '', `${entry?.day != null ? t('weaponUi.dayPrefix', { day: entry.day }) : ''}${entry?.text || entry?.kind || ''}`);
  if (upgradeLog.length) {
    const recent = el('ol', 'wk-history-list tabular-nums');
    for (const entry of upgradeLog.slice(0, 3)) recent.appendChild(logLine(entry));
    logSection.appendChild(recent);
    if (upgradeLog.length > 3) {
      const more = el('details', 'wk-history'); more.appendChild(el('summary', '', t('weaponUi.moreUpgrades', { n: upgradeLog.length - 3 })));
      const older = el('ol', 'wk-history-list tabular-nums');
      for (const entry of upgradeLog.slice(3)) older.appendChild(logLine(entry));
      more.appendChild(older); logSection.appendChild(more);
    }
  } else {
    logSection.appendChild(el('p', 'wk-meta', tr('weaponUi.noUpgrades', 'Chưa có nâng cấp nào')));
  }
  card.appendChild(logSection);

  // Scar repair lives in the action grid above; this section only reports the damage and thunder marks.
  const support = el('section', 'wk-section'); support.appendChild(el('h4', '', t('weaponUi.supportTitle')));
  if (scarCount > 0) support.appendChild(el('span', 'wk-count', t('weaponUi.scarCount', { n: scarCount })));
  const thunder = Number(chronicle.thunderScars ?? 0);
  if (thunder > 0) support.appendChild(el('span', 'wk-thunder', tr('weaponUi.thunderScars', `Lôi Văn ×${thunder} (+3 lực)`, { n: thunder })));
  if (support.childNodes.length > 1) card.appendChild(support);

  const milestones = Array.isArray(chronicle.milestones) ? chronicle.milestones : [];
  if (milestones.length || (chronicle.smiths || []).length || chronicle.tally) {
    const timeline = el('section', 'wk-section wk-timeline'); timeline.appendChild(el('h4', '', t('weaponUi.chronicle')));
    const latest = el('div', 'wk-milestones');
    for (const item of milestones.slice(-3).reverse()) latest.appendChild(el('span', 'wk-milestone', item?.labelVi || item?.text || item?.nameVi || String(item)));
    timeline.appendChild(latest);
    const details = el('details', 'wk-history'); details.appendChild(el('summary', '', t('weaponUi.fullChronicle')));
    const list = el('ol', 'wk-history-list');
    for (const item of milestones.slice().reverse()) list.appendChild(el('li', '', item?.labelVi || item?.text || item?.nameVi || String(item)));
    for (const smith of chronicle.smiths || []) list.appendChild(el('li', '', t('weaponUi.smithPrefix', { name: smith?.nameVi || smith?.name || smith })));
    details.appendChild(list);
    const tally = chronicle.tally || {};
    const tallyNode = el('div', 'wk-tally tabular-nums');
    for (const [label, key] of getTallyRows()) tallyNode.appendChild(el('span', '', `${label}: ${tally[key] ?? 0}`));
    details.appendChild(tallyNode); timeline.appendChild(details); card.appendChild(timeline);
  }
  return card;
}
