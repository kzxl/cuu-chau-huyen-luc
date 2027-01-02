import { t } from '../engine/core/i18n.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
};

const value = (object, ...keys) => {
  for (const key of keys) if (object?.[key] !== undefined && object[key] !== null) return object[key];
  return undefined;
};

const actionButton = (label, commandId, companion, triggerCommand, className = '') => {
  const button = el('button', `sanctuary-action ${className}`.trim(), label);
  button.type = 'button';
  button.addEventListener('click', () => {
    const npcId = value(companion, 'npcId', 'id');
    triggerCommand({ id: commandId, label }, companion, npcId);
  });
  return button;
};

const formatPct = (raw) => {
  const n = Number(raw);
  if (!Number.isFinite(n) || n === 0) return '0%';
  return `${Number.isInteger(n) ? n : Number(n.toFixed(1))}%`;
};

export function renderCompanionSanctuary(dto = {}, triggerCommand = () => {}) {
  const root = el('section', 'companion-sanctuary');
  root.setAttribute('aria-label', t('companionUi.aria'));

  const assist = value(dto, 'assistBonuses', 'abodeAura') ?? {};
  const abodeAura = dto.abodeAura ?? {};
  const auraStrip = el('section', 'sanctuary-aura');
  auraStrip.setAttribute('aria-label', t('companionUi.auraAria'));
  for (const [label, keys] of [
    [t('companionUi.combatPower'), ['combatPct', 'combatPower', 'combat', 'power']],
    [t('companionUi.exp'), ['expPct', 'cultivation', 'cultivationBonus', 'tuVi']],
    [t('companionUi.protection'), ['breakthroughPct', 'tribulation', 'tribulationProtection', 'hoKiep']],
  ]) {
    const amount = value(assist, ...keys) ?? 0;
    const item = el('div', 'sanctuary-aura-item');
    item.append(el('span', 'sanctuary-aura-label', label), el('strong', 'sanctuary-aura-value tabular', `+${formatPct(amount)}`));
    auraStrip.append(item);
  }
  if (dto.abodeFounded && (abodeAura.expBonusPct > 0 || abodeAura.abodeDefensePct > 0)) {
    const abodeNote = el(
      'div',
      'sanctuary-aura-sub',
      t('companionUi.auraNote', { exp: formatPct(abodeAura.expBonusPct), def: formatPct(abodeAura.abodeDefensePct) })
    );
    auraStrip.append(abodeNote);
  }
  root.append(auraStrip);

  const heading = el('h2', 'sanctuary-heading', t('companionUi.heading'));
  root.append(heading);
  const grid = el('div', 'sanctuary-companion-grid');
  const companions = Array.isArray(dto.companions) ? dto.companions : [];
  for (const companion of companions) {
    const npcId = value(companion, 'npcId', 'id');
    const card = el('article', 'sanctuary-card');
    const portrait = el('div', 'sanctuary-portrait', value(companion, 'portraitFallback', 'initial') ?? '道');
    portrait.setAttribute('role', 'img');
    portrait.setAttribute('aria-label', t('companionUi.portraitAria', { name: value(companion, 'name', 'nameVi') ?? t('companionUi.anonymous') }));
    const portraitUrl = value(companion, 'portraitUrl', 'portrait');
    if (portraitUrl && typeof portraitUrl === 'string') {
      portrait.style.backgroundImage = `url("${portraitUrl.replace(/["\\]/g, '')}")`;
      portrait.textContent = '';
    }
    const identity = el('div', 'sanctuary-identity');
    identity.append(el('h3', 'sanctuary-name', value(companion, 'name', 'nameVi') ?? t('companionUi.unnamed')));
    const stageLabel = value(companion, 'bondStageLabel', 'stageLabel') ?? companion?.stage?.nameVi ?? t('companionUi.defaultStage');
    identity.append(el('span', 'sanctuary-stage', stageLabel));
    const top = el('header', 'sanctuary-card-header');
    top.append(portrait, identity);
    card.append(top);

    const progress = el('div', 'sanctuary-progress');
    const progressValue = Math.max(0, Math.min(100, Number(value(companion, 'stageProgress', 'progressPercent') ?? 0)));
    const progressTrack = el('div', 'sanctuary-progress-track');
    const progressFill = el('div', 'sanctuary-progress-fill');
    progressFill.style.transform = `scaleX(${(progressValue / 100).toFixed(3)})`;
    progressTrack.append(progressFill);
    progress.append(progressTrack);
    progress.append(el('span', 'sanctuary-progress-label tabular', value(companion, 'nextStageLabel') ? `${progressValue}% · ${value(companion, 'nextStageLabel')}` : `${progressValue}%`));
    card.append(progress);

    const details = el('div', 'sanctuary-badges');
    const sameCity = value(companion, 'sameCity', 'isSameCity') === true;
    details.append(el('span', 'sanctuary-location', sameCity ? t('companionUi.sameCity') : (value(companion, 'cityName', 'locationName') ?? t('companionUi.outside'))));
    const resident = value(companion, 'isAbodeResident', 'abodeResident', 'resident', 'inAbode') === true;
    if (resident) details.append(el('span', 'sanctuary-resident-seal', t('companionUi.resident')));
    card.append(details);

    const actions = el('div', 'sanctuary-actions');
    if (sameCity && npcId != null) {
      actions.append(actionButton(t('companionUi.dualCultivate'), `companion:dual_cultivate:${npcId}`, companion, triggerCommand, 'sanctuary-action-primary'));
    }
    if (npcId != null && dto.abodeFounded) {
      actions.append(actionButton(resident ? 'Rời Động Phủ' : 'Mời về Động Phủ', `companion:toggle_abode:${npcId}`, companion, triggerCommand));
    }
    if (npcId != null) {
      actions.append(actionButton('Truyền âm hạc thư', `companion:remote_letter:${npcId}`, companion, triggerCommand));
      actions.append(actionButton('Ghim đầu danh sách', `companion:pin:${npcId}`, companion, triggerCommand));
    }
    card.append(actions);
    grid.append(card);
  }
  if (!companions.length) grid.append(el('p', 'sanctuary-empty', 'Động Phủ đang vắng lặng.'));
  root.append(grid);

  const keepsakes = Array.isArray(dto.keepsakes) ? dto.keepsakes : (Array.isArray(dto.mementos) ? dto.mementos : []);
  if (keepsakes.length) {
    const gallery = el('section', 'sanctuary-keepsakes');
    gallery.append(el('h2', 'sanctuary-heading', 'Bộ Sưu Tập Tín Vật'));
    const items = el('div', 'sanctuary-keepsake-grid');
    for (const keepsake of keepsakes) {
      const item = el('article', 'sanctuary-keepsake');
      item.append(el('h3', 'sanctuary-keepsake-name', value(keepsake, 'name', 'title', 'nameVi') ?? 'Tín vật'));
      const description = value(keepsake, 'description', 'note', 'memorialNote');
      if (description) item.append(el('p', 'sanctuary-keepsake-note', description));
      items.append(item);
    }
    gallery.append(items);
    root.append(gallery);
  }
  return root;
}
