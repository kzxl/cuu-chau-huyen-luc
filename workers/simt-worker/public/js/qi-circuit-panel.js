import { el } from './dom-utils.js';
import { buildAcupointButton, buildConduitSvg } from './qi-meridian-graph.js';
import { deltaParts } from './delta-chips.js';
import { t, tr, getCatalog } from '../engine/core/i18n.js';

const ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth', 'void'];
const getElementNames = () => Object.fromEntries(ELEMENTS.map((e) => [e, getCatalog()?.elements?.[e]?.name || e]));
const getGroups = () => [['convert', t('qiUi.groupConvert')], ['amplify', t('qiUi.groupAmplify')], ['harmony', t('qiUi.groupHarmony')]];
const LANES = ['nham', 'doc', 'xung'];
const getLaneNames = () => ({ nham: t('qiUi.laneNham'), doc: t('qiUi.laneDoc'), xung: t('qiUi.laneXung') });
const lastSnapshot = new Map();

function command(id, label, cost) {
  return { id, label, requiresQuantity: false, hasPreview: true, ...(cost === undefined ? {} : { cost }) };
}
function button(label, className, onClick, title = '') {
  const result = el('button', className, label);
  result.type = 'button';
  if (title) result.title = title;
  result.addEventListener('click', onClick);
  return result;
}
function fire(trigger, id, label, cost) { trigger(command(id, label, cost)); }

export function renderQiCircuitPanel(dto, skills = {}, triggerCommand = () => {}, previewCommand = null) {
  const ELEMENT_NAMES = getElementNames();
  const GROUPS = getGroups();
  const LANE_NAMES = getLaneNames();
  const data = dto || { configured: false, lanes: [], catalog: [], keystones: [], evaluation: {}, v2Teasers: [] };
  const root = el('section', 'qi-circuit');
  root.setAttribute('aria-label', t('qiUi.title'));
  let selected = null;
  let previewSequence = 0;

  if (!data.configured) {
    root.append(el('h3', 'qi-circuit-title', t('qiUi.title')));
    root.append(el('p', 'qi-circuit-intro', t('qiUi.intro')));
    root.append(button(t('qiUi.open'), 'qi-circuit-action', () => {
      const picker = el('div', 'qi-picker qi-empty-picker');
      for (const [kind, title] of GROUPS) {
        const group = el('div', 'qi-group');
        group.append(el('strong', '', title));
        for (const node of data.catalog || []) {
          if (node.kind === kind) group.append(button(node.nameVi, 'qi-node', () => {
            fire(triggerCommand, `qi_circuit:place:nham:0:${node.id}`, t('qiUi.place', { name: node.nameVi }));
          }));
        }
        picker.append(group);
      }
      root.append(picker);
    }));
    return root;
  }

  const evaluation = data.evaluation || {};
  const head = el('header', 'qi-circuit-head');
  const origin = el('div', 'qi-origin');
  origin.append(el('strong', '', t('qiUi.dantian')));
  const originRadios = el('div', 'qi-origin-radios');
  originRadios.setAttribute('role', 'radiogroup');
  originRadios.setAttribute('aria-label', t('qiUi.dantianAria'));
  for (const element of ELEMENTS) {
    const seal = button(ELEMENT_NAMES[element], `qi-origin-seal el-${element}`, () => {
      for (const radio of originRadios.querySelectorAll('[role="radio"]')) {
        radio.setAttribute('aria-checked', 'false');
        radio.setAttribute('aria-pressed', 'false');
      }
      seal.setAttribute('aria-checked', 'true');
      seal.setAttribute('aria-pressed', 'true');
      fire(triggerCommand, `qi_circuit:origin:${element}`, `${t('qiUi.dantian')}: ${ELEMENT_NAMES[element]}`);
    });
    seal.setAttribute('role', 'radio');
    seal.setAttribute('aria-checked', String(element === evaluation.originElement));
    seal.setAttribute('aria-pressed', String(element === evaluation.originElement));
    originRadios.append(seal);
  }
  origin.append(originRadios);
  head.append(origin);
  const kpis = el('div', 'qi-kpis');
  for (const [label, value] of [
    [t('qiUi.kpiPower'), evaluation.bonuses?.combatBonus], [t('qiUi.kpiExp'), evaluation.bonuses?.expBonusPct],
    [t('qiUi.kpiBt'), evaluation.bonuses?.breakthroughPct], [t('qiUi.kpiClash'), evaluation.clashCount], [t('qiUi.kpiScar'), evaluation.scarredCount],
  ]) kpis.append(el('span', 'qi-kpi tabular', `${label} ${value ?? 0}`));
  head.append(kpis);
  root.append(head);

  const figure = el('figure', 'qi-meridian');
  figure.setAttribute('aria-label', t('qiUi.diagramAria'));
  figure.append(buildConduitSvg(data, {
    smallCycleActive: evaluation.smallCycleActive,
    grandCycleActive: evaluation.resonance?.grandCycleActive,
  }));
  const pointLayer = el('div', 'qi-meridian-points');
  const slotsByKey = new Map();
  for (const lane of data.lanes || []) {
    slotsByKey.set(lane.key, lane);
    for (const [index, slot] of (lane.slots || []).entries()) {
      const snapshotKey = `${lane.key}:${index}`;
      const snapshot = JSON.stringify([slot.nodeId, slot.element, slot.temper, slot.scarred]);
      const fresh = lastSnapshot.has(snapshotKey) && lastSnapshot.get(snapshotKey) !== snapshot;
      lastSnapshot.set(snapshotKey, snapshot);
      const orb = buildAcupointButton(slot, lane.key, index, {
        locked: lane.lockedByKeystone,
        selected: selected?.[0] === lane.key && selected?.[1] === index,
        fresh,
      });
      orb.addEventListener('click', () => { selected = [lane.key, index]; drawPicker(); });
      pointLayer.append(orb);
    }
  }
  figure.append(pointLayer);
  figure.append(el('span', 'qi-meridian-dantian', t('qiUi.dantian')));
  figure.append(el('span', 'qi-meridian-crown', t('qiUi.skyGate')));
  root.append(figure);

  const side = el('div', 'qi-circuit-side');
  if (evaluation.smallCycleActive) side.append(el('span', 'qi-pill qi-active', tr('qiUi.smallCycle', 'Tiểu Chu Thiên')));
  if (evaluation.resonance?.grandCycleActive) side.append(el('span', 'qi-pill qi-grand', tr('qiUi.grandCycle', 'Đại Chu Thiên')));
  if (evaluation.resonance?.summaryVi) side.append(el('p', 'qi-resonance-line', evaluation.resonance.summaryVi));
  const legend = el('div', 'qi-lane-legend');
  for (const lane of data.lanes || []) {
    const skill = (skills?.equipped || [])[lane.skillSlot];
    const skillName = typeof skill === 'string' ? skill : skill?.nameVi || skill?.name || '';
    legend.append(el('span', 'qi-legend-plaque', `${lane.nameVi} · ${skillName} · ${lane.outputElementVi || ELEMENT_NAMES[lane.outputElement] || '—'}`));
  }
  side.append(legend);

  const picker = el('section', 'qi-picker');
  picker.setAttribute('aria-label', 'Bộ chọn huyệt');
  side.append(picker);
  function drawPicker() {
    const requestId = ++previewSequence;
    picker.replaceChildren();
    if (!selected) return;
    const [laneKey, index] = selected;
    const lane = slotsByKey.get(laneKey);
    const slot = lane?.slots[index];
    picker.append(el('h3', 'qi-picker-title', `${lane?.nameVi || ''} · Huyệt ${index + 1}`));
    const actions = el('div', 'qi-picker-actions');
    if (index > 0) actions.append(button('Đổi với huyệt trước', 'qi-swap', () => fire(triggerCommand, `qi_circuit:swap:${laneKey}:${index - 1}:${index}`, 'Đổi huyệt')));
    if (index < 2) actions.append(button('Đổi với huyệt sau', 'qi-swap', () => fire(triggerCommand, `qi_circuit:swap:${laneKey}:${index}:${index + 1}`, 'Đổi huyệt')));
    if (slot?.nodeId && Number(slot.temper || 0) < 2) actions.append(button('Tôi mạch (Dị Hỏa)', 'qi-temper', () => fire(triggerCommand, `qi_circuit:temper:${laneKey}:${index}`, `Tôi mạch ${lane.nameVi} #${index + 1}`)));
    if (slot?.scarred) actions.append(button('Chữa sẹo', 'qi-heal', () => fire(triggerCommand, `qi_circuit:heal_scar:${laneKey}:${index}`, 'Chữa sẹo', data.healScarCost ?? 15)));
    if (slot?.nodeId) actions.append(button('Tháo huyệt', 'qi-remove', () => fire(triggerCommand, `qi_circuit:remove:${laneKey}:${index}`, 'Tháo huyệt')));
    picker.append(actions);

    const tablist = el('div', 'qi-catalog-tabs');
    tablist.setAttribute('role', 'tablist');
    picker.append(tablist);
    const catalog = el('div', 'qi-catalog');
    const activeKind = (data.catalog || []).find((node) => node.id === slot?.nodeId)?.kind || 'convert';
    catalog.dataset.kind = activeKind;
    picker.append(catalog);
    const panels = new Map();
    for (const [kind, title] of GROUPS) {
      const panel = el('section', 'qi-group');
      panel.setAttribute('role', 'tabpanel');
      panel.hidden = kind !== activeKind;
      panel.append(el('h4', '', title));
      panels.set(kind, panel);
      catalog.append(panel);
      for (const node of (data.catalog || []).filter((item) => item.kind === kind)) {
        const card = button(`${node.nameVi} · ${node.summaryVi || ''}`, 'qi-node', () => fire(triggerCommand, `qi_circuit:place:${laneKey}:${index}:${node.id}`, `Đặt ${node.nameVi}`));
        panel.append(card);
        if (previewCommand) Promise.resolve(previewCommand(command(`qi_circuit:place:${laneKey}:${index}:${node.id}`, `Đặt ${node.nameVi}`)))
          .then((result) => {
            if (requestId !== previewSequence || !card.isConnected) return;
            const chips = el('span', 'qi-delta-chips');
            for (const part of deltaParts(result?.deltaVi ?? result?.previewVi ?? result?.preview ?? '')) chips.append(el('span', `qi-delta-chip is-${part.tone}`, part.text));
            card.append(chips);
          }).catch(() => {});
      }
    }
    for (const [kind, title] of GROUPS) {
      const tab = button(title, 'qi-tab', () => {
        catalog.dataset.kind = kind;
        for (const [panelKind, panel] of panels) panel.hidden = panelKind !== kind;
        for (const other of tablist.querySelectorAll('[role="tab"]')) other.setAttribute('aria-selected', String(other === tab));
      });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(kind === activeKind));
      tablist.append(tab);
    }
  }

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !selected) return;
    event.preventDefault();
    const [laneKey, index] = selected;
    selected = null;
    picker.replaceChildren();
    root.querySelector(`.qi-slot[aria-label="${slotsByKey.get(laneKey)?.slots[index]?.nameVi || `Huyệt ${index + 1}`}"]`)?.focus();
  });

  const keystones = el('div', 'qi-keystones');
  keystones.setAttribute('role', 'radiogroup');
  keystones.append(el('strong', '', 'Kỳ Huyệt'));
  for (const stone of data.keystones || []) {
    const radio = button(stone.nameVi, `qi-key${stone.active ? ' is-active' : ''}`, () => fire(triggerCommand, `qi_circuit:keystone:${stone.id}`, stone.nameVi), stone.summaryVi);
    radio.setAttribute('role', 'radio');
    radio.setAttribute('aria-checked', String(Boolean(stone.active)));
    keystones.append(radio);
  }
  if (evaluation.keystone === 'converge_one') {
    const focusLanes = el('div', 'qi-converge-lanes');
    for (const laneKey of LANES) {
      focusLanes.append(button(LANE_NAMES[laneKey], 'qi-converge-lane', () => fire(triggerCommand, `qi_circuit:keystone:converge_one:${laneKey}`, 'Hội Tụ Nhất Mạch')));
    }
    keystones.append(focusLanes);
  }
  if (evaluation.keystone === 'reverse_cycle') keystones.append(el('div', 'qi-band-gauge', `Tâm Ma · ${evaluation.heartDemonBand || 'Thuận Đạo'}`));
  side.append(keystones);
  if (evaluation.keystoneEffectVi) side.append(el('p', 'qi-keystone-note', evaluation.keystoneEffectVi));
  root.append(side);

  const details = el('details', 'qi-v2-teasers');
  details.append(el('summary', '', 'Lộ trình nối tiếp (V2)'));
  for (const item of data.v2Teasers || []) details.append(el('p', 'qi-teaser', `${item.labelVi} · ${item.hintVi}`));
  root.append(details);
  return root;
}
