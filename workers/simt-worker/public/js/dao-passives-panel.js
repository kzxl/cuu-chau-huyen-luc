import { el } from './dom-utils.js';
import { uiBadge, uiButton, uiCard } from './ui-kit.js';

const safe = (value, fallback = '') => value === null || value === undefined ? fallback : value;

function sectionHeading(title, status = null) {
  const heading = el('div', 'dao-passives-heading');
  heading.append(el('h3', '', title));
  if (status) heading.appendChild(status);
  return heading;
}

function renderAppraisal(appraisal, callbacks) {
  const block = el('section', 'dao-passives-block dao-appraisal');
  const learned = Boolean(appraisal?.learned);
  const level = Number(appraisal?.level) || 0;
  block.appendChild(sectionHeading('Giám Định (Thẩm Định) & Đường Học', uiBadge(
    learned ? `Cấp ${level}/5` : 'Chưa học', { tone: learned ? 'jade' : 'gold' }
  )));
  if (!appraisal) return block;

  if (appraisal.maxed !== true && appraisal.nextPoints !== undefined) {
    const points = Number(appraisal.points) || 0;
    const next = Number(appraisal.nextPoints) || 0;
    const ratio = next > 0 ? Math.max(0, Math.min(1, points / next)) : 0;
    const progress = el('div', 'dao-appraisal-progress');
    progress.appendChild(el('span', 'dao-tabular', `${points}/${next}`));
    const meter = el('div', 'dao-progress-track');
    const fill = el('span', 'dao-progress-fill');
    fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    meter.appendChild(fill);
    progress.appendChild(meter);
    block.appendChild(progress);
  }
  const benefits = Array.isArray(appraisal.benefitsVi) ? appraisal.benefitsVi : [];
  if (benefits.length) {
    const list = el('ul', 'dao-benefits');
    benefits.forEach((benefit) => list.appendChild(el('li', '', benefit)));
    block.appendChild(list);
  }
  if (learned) {
    if (appraisal.trainHintVi) block.appendChild(el('p', 'dao-hint', appraisal.trainHintVi));
    return block;
  }

  const paths = el('div', 'dao-learning-grid');
  const alone = appraisal.learnAlone || {};
  const aloneCard = el('div', 'dao-learning-path');
  aloneCard.appendChild(el('h4', '', 'Cách 1 · Tự lĩnh ngộ'));
  const counters = el('p', 'dao-counters dao-tabular');
  counters.textContent = `Ngộ Đạo ${safe(alone.enlightenmentHave, 0)}/${safe(alone.enlightenmentNeeded, 0)} · Linh Khí ${safe(alone.qiHave, 0)}/${safe(alone.qiNeeded, 0)} · ${safe(alone.days, 0)} ngày`;
  aloneCard.append(counters, uiButton('Tự lĩnh ngộ Giám Định', {
    disabled: !alone.ready,
    onClick: typeof callbacks.onCommand === 'function' ? () => callbacks.onCommand(alone.command) : null,
  }));
  if (!alone.ready && alone.missingReasonVi) aloneCard.appendChild(el('p', 'dao-hint dao-missing-reason', alone.missingReasonVi));
  paths.appendChild(aloneCard);

  const npcCard = el('div', 'dao-learning-path');
  npcCard.appendChild(el('h4', '', 'Cách 2 · Xin học NPC thân thiết'));
  npcCard.appendChild(el('p', 'dao-requirement', 'Giao tình ≥ 40 · 300 linh thạch · 5 ngày · cùng thành'));
  const teachers = Array.isArray(appraisal.teachersHere) ? appraisal.teachersHere : [];
  teachers.forEach((teacher) => {
    const row = el('div', 'dao-teacher-row');
    row.appendChild(el('span', 'dao-teacher-name', safe(teacher.nameVi)));
    if (teacher.canAsk) {
      row.appendChild(uiButton('Xin học', {
        size: 'sm', onClick: typeof callbacks.onCommand === 'function' ? () => callbacks.onCommand(teacher.command) : null,
      }));
    } else {
      row.append(uiBadge(`Cần thêm ${40 - (Number(teacher.affinity) || 0)} giao tình`, { tone: 'neutral' }), uiButton('Mở Anh Hùng', {
        size: 'sm', onClick: typeof callbacks.onOpenScreen === 'function' ? () => callbacks.onOpenScreen('social.heroes') : null,
      }));
    }
    npcCard.appendChild(row);
  });
  const closest = appraisal.closestTeacher;
  if (closest && !closest.isHere) {
    const hint = el('p', 'dao-hint dao-city-hint', `Có thể tìm người dạy ở ${safe(closest.cityNameVi)}.`);
    hint.appendChild(uiButton(`Tới ${safe(closest.cityNameVi)}`, {
      size: 'sm', onClick: typeof callbacks.onFocusCity === 'function' ? () => callbacks.onFocusCity(closest.focusCityId) : null,
    }));
    npcCard.appendChild(hint);
  }
  paths.appendChild(npcCard);
  block.appendChild(paths);
  return block;
}

function renderPassives(overview, callbacks) {
  const block = el('section', 'dao-passives-block dao-passives-list');
  block.appendChild(sectionHeading(`Tổng Hợp Bị Động (${safe(overview.activeCount, 0)}/${safe(overview.totalCount, 0)} đang bật)`));
  const chips = el('div', 'dao-summary-chips');
  (Array.isArray(overview.summaryChips) ? overview.summaryChips : []).forEach((chip) => {
    chips.appendChild(uiBadge(`${safe(chip.labelVi, chip.label || '')} ${safe(chip.count, '')}`, { className: 'dao-tabular' }));
  });
  block.appendChild(chips);
  let showActive = Number(overview.activeCount) > 0;
  const filters = el('div', 'dao-filter-row');
  const items = Array.isArray(overview.passives) ? overview.passives : [];
  const grid = el('div', 'dao-card-grid');
  const buttons = [];
  const refresh = () => {
    buttons.forEach(({ button, active }) => button.classList.toggle('is-active', active === showActive));
    grid.replaceChildren();
    const visible = items.filter((item) => !showActive || item.active === true || item.enabled === true);
    if (!visible.length) grid.appendChild(el('p', 'dao-empty', showActive ? 'Chưa có nội tại đang kích hoạt.' : 'Chưa có nội tại để hiển thị.'));
    visible.forEach((passive) => {
      const card = uiCard({ className: 'dao-info-card' });
      card.append(uiBadge(safe(passive.categoryLabelVi), { tone: 'gold' }), el('h4', '', safe(passive.nameVi)), el('p', 'dao-status', safe(passive.statusVi)), el('p', 'dao-effect', safe(passive.effectVi)));
      card.appendChild(uiButton(`Mở ${safe(passive.sourceLabelVi)}`, {
        size: 'sm', onClick: typeof callbacks.onOpenScreen === 'function' ? () => callbacks.onOpenScreen(passive.sourceScreenId) : null,
      }));
      grid.appendChild(card);
    });
  };
  for (const [label, active] of [['Đang kích hoạt', true], ['Tất cả', false]]) {
    const button = uiButton(label, { size: 'sm', active: active === showActive, onClick: () => { showActive = active; refresh(); } });
    buttons.push({ button, active });
    filters.appendChild(button);
  }
  block.append(filters, grid);
  refresh();
  return block;
}

function renderLifeSkills(skills, callbacks) {
  const block = el('section', 'dao-passives-block dao-life-skills');
  block.appendChild(sectionHeading('Kỹ Năng Nghề & Đời Sống'));
  const grid = el('div', 'dao-card-grid');
  const list = Array.isArray(skills) ? skills : [];
  if (!list.length) grid.appendChild(el('p', 'dao-empty', 'Chưa có kỹ năng nghề và đời sống.'));
  list.forEach((skill) => {
    const card = uiCard({ className: 'dao-info-card' });
    card.append(el('h4', '', safe(skill.nameVi)), uiBadge(safe(skill.rankVi), { tone: 'jade' }), el('p', 'dao-progress-text dao-tabular', safe(skill.progressVi)), el('p', 'dao-effect', safe(skill.effectVi)));
    card.appendChild(uiButton(`Mở ${safe(skill.sourceLabelVi)}`, {
      size: 'sm', onClick: typeof callbacks.onOpenScreen === 'function' ? () => callbacks.onOpenScreen(skill.sourceScreenId) : null,
    }));
    grid.appendChild(card);
  });
  block.appendChild(grid);
  return block;
}

export function renderDaoPassivesPanel(overview, { onCommand, onOpenScreen, onFocusCity } = {}) {
  const panel = el('section', 'dao-passives-panel');
  if (!overview) return panel;
  const callbacks = { onCommand, onOpenScreen, onFocusCity };
  panel.append(renderAppraisal(overview.appraisal, callbacks), renderPassives(overview, callbacks), renderLifeSkills(overview.lifeSkills, callbacks));
  return panel;
}
