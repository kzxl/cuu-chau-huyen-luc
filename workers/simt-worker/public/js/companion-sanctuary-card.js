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

const actionButton = (label, command, companion, triggerCommand, className = '') => {
  const button = el('button', `sanctuary-action ${className}`.trim(), label);
  button.type = 'button';
  button.addEventListener('click', () => triggerCommand(command, companion));
  return button;
};

export function renderCompanionSanctuary(dto = {}, triggerCommand = () => {}) {
  const root = el('section', 'companion-sanctuary');
  root.setAttribute('aria-label', 'Động Phủ Bạn Đạo');

  const aura = value(dto, 'abodeAura', 'assistBonuses') ?? {};
  const auraStrip = el('section', 'sanctuary-aura');
  auraStrip.setAttribute('aria-label', 'Linh khí Động Phủ');
  for (const [label, keys] of [['Chiến lực', ['combatPower', 'combat', 'power']], ['Tu vi', ['cultivation', 'cultivationBonus', 'tuVi']], ['Hộ kiếp', ['tribulation', 'tribulationProtection', 'hoKiep']]]) {
    const amount = value(aura, ...keys) ?? 0;
    const item = el('div', 'sanctuary-aura-item');
    item.append(el('span', 'sanctuary-aura-label', label), el('strong', 'sanctuary-aura-value', `+${amount}%`));
    auraStrip.append(item);
  }
  root.append(auraStrip);

  const heading = el('h2', 'sanctuary-heading', 'Bạn Đạo');
  root.append(heading);
  const grid = el('div', 'sanctuary-companion-grid');
  const companions = Array.isArray(dto.companions) ? dto.companions : [];
  for (const companion of companions) {
    const card = el('article', 'sanctuary-card');
    const portrait = el('div', 'sanctuary-portrait', value(companion, 'portraitFallback', 'initial') ?? '道');
    portrait.setAttribute('role', 'img');
    portrait.setAttribute('aria-label', `Chân dung ${value(companion, 'name') ?? 'bạn đạo'}`);
    const portraitUrl = value(companion, 'portraitUrl', 'portrait');
    if (portraitUrl) { portrait.style.backgroundImage = `url("${String(portraitUrl).replace(/["\\]/g, '')}")`; portrait.textContent = ''; }
    const identity = el('div', 'sanctuary-identity');
    identity.append(el('h3', 'sanctuary-name', value(companion, 'name') ?? 'Bạn đạo vô danh'));
    identity.append(el('span', 'sanctuary-stage', value(companion, 'bondStageLabel', 'stageLabel') ?? 'Sơ Kết'));
    const top = el('header', 'sanctuary-card-header'); top.append(portrait, identity); card.append(top);

    const progress = el('div', 'sanctuary-progress');
    const progressValue = Math.max(0, Math.min(100, Number(value(companion, 'stageProgress', 'progressPercent') ?? 0)));
    const progressTrack = el('div', 'sanctuary-progress-track');
    const progressFill = el('div', 'sanctuary-progress-fill'); progressFill.style.width = `${progressValue}%`;
    progressTrack.append(progressFill); progress.append(progressTrack);
    progress.append(el('span', 'sanctuary-progress-label', value(companion, 'nextStageLabel') ? `${progressValue}% · ${value(companion, 'nextStageLabel')}` : `${progressValue}%`));
    card.append(progress);

    const details = el('div', 'sanctuary-badges');
    const sameCity = value(companion, 'sameCity', 'isSameCity') === true;
    details.append(el('span', 'sanctuary-location', sameCity ? 'Cùng thành' : (value(companion, 'cityName', 'locationName') ?? 'Ngoại thành')));
    const resident = value(companion, 'isAbodeResident', 'abodeResident', 'resident') === true;
    if (resident) details.append(el('span', 'sanctuary-resident-seal', 'Cư trú Động Phủ'));
    card.append(details);

    const actions = el('div', 'sanctuary-actions');
    if (sameCity) actions.append(actionButton('Song tu', 'dualCultivateWithCompanion', companion, triggerCommand, 'sanctuary-action-primary'));
    actions.append(actionButton(resident ? 'Rời Động Phủ' : 'Mời về Động Phủ', resident ? 'removeCompanionFromAbode' : 'inviteCompanionToAbode', companion, triggerCommand));
    actions.append(actionButton('Truyền âm hạc thư', 'sendRemoteCompanionLetter', companion, triggerCommand));
    actions.append(actionButton('Thăm hỏi', 'visitCompanion', companion, triggerCommand));
    actions.append(actionButton('Tặng đan', 'giftCompanionPill', companion, triggerCommand));
    card.append(actions); grid.append(card);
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
      item.append(el('h3', 'sanctuary-keepsake-name', value(keepsake, 'name', 'title') ?? 'Tín vật'));
      const description = value(keepsake, 'description', 'note');
      if (description) item.append(el('p', 'sanctuary-keepsake-note', description));
      items.append(item);
    }
    gallery.append(items); root.append(gallery);
  }
  return root;
}
