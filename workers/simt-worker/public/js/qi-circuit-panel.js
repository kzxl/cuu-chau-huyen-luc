/** Path of Exile–style Chu Thiên Khí Đồ passive tree & contextual node inspector built on ui-kit. */
import { el } from './dom-utils.js';
import { buildAcupointButton, buildConduitSvg, buildKeystoneButton, KEYSTONE_NODES } from './qi-meridian-graph.js';
import { deltaParts } from './delta-chips.js';
import { t, tr, getCatalog } from '../engine/core/i18n.js';
import { uiBadge, uiButton, uiCard, uiDisclosure, uiKpiStrip } from './ui-kit.js';
import { createUndoStack } from '@kzxl/zerojs/sync';

const ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth', 'void'];
const ELEMENT_GLYPHS = { metal: '金', wood: '木', water: '水', fire: '火', earth: '土', thunder: '雷', void: '虛' };
const getElementNames = () => Object.fromEntries(ELEMENTS.map((e) => [e, getCatalog()?.elements?.[e]?.name || e]));
const getGroups = () => [['convert', t('qiUi.groupConvert')], ['amplify', t('qiUi.groupAmplify')], ['harmony', t('qiUi.groupHarmony')]];
const LANES = ['nham', 'doc', 'xung'];
const getLaneNames = () => ({ nham: t('qiUi.laneNham'), doc: t('qiUi.laneDoc'), xung: t('qiUi.laneXung') });
const lastSnapshot = new Map();
const qiUndoStack = createUndoStack(null, { maxHistory: 20 });

function recordQiUndo(commandId, inverseCommandId, label) {
  if (!commandId || !inverseCommandId) return;
  qiUndoStack.push({ commandId, inverseCommandId, label });
}

function command(id, label, cost) {
  return { id, label, requiresQuantity: false, hasPreview: true, ...(cost === undefined ? {} : { cost }) };
}
function fire(trigger, id, label, cost) {
  trigger(command(id, label, cost));
}

function firstEmptySocket(lanes) {
  for (const lane of lanes || []) {
    const idx = (lane.slots || []).findIndex((slot) => !slot?.nodeId);
    if (idx >= 0) return [lane.key, idx];
  }
  return ['nham', 0];
}

export function renderQiCircuitPanel(dto, skills = {}, triggerCommand = () => {}, previewCommand = null) {
  const ELEMENT_NAMES = getElementNames();
  const GROUPS = getGroups();
  const LANE_NAMES = getLaneNames();
  const data = dto || { configured: false, lanes: [], catalog: [], keystones: [], evaluation: {}, v2Teasers: [] };
  const evaluation = data.evaluation || {};
  const lanes = Array.isArray(data.lanes) && data.lanes.length
    ? data.lanes
    : LANES.map((key, idx) => ({ key, skillSlot: idx, nameVi: LANE_NAMES[key], slots: [0, 1, 2].map((index) => ({ index, nodeId: null })) }));

  const root = el('section', `qi-circuit${data.configured ? '' : ' is-unconfigured'}`);
  root.setAttribute('aria-label', t('qiUi.title'));

  const slotsByKey = new Map(lanes.map((lane) => [lane.key, lane]));
  let selected = firstEmptySocket(lanes);
  let previewSequence = 0;

  // --- Header bar: Title, Origin radiogroup, KPI strip, cycle status ---
  const head = el('header', 'qi-circuit-head');
  const titleRow = el('div', 'qi-head-top');
  const titleGroup = el('div', 'qi-head-title-group');
  titleGroup.append(el('h3', 'qi-circuit-title', t('qiUi.title')));
  if (evaluation.smallCycleActive) titleGroup.append(uiBadge(tr('qiUi.smallCycle', 'Tiểu Chu Thiên'), { tone: 'good', className: 'qi-pill qi-active' }));
  if (evaluation.resonance?.grandCycleActive) titleGroup.append(uiBadge(tr('qiUi.grandCycle', 'Đại Chu Thiên'), { tone: 'gold', className: 'qi-pill qi-grand' }));
  titleRow.append(titleGroup);

  if (!data.configured) {
    titleRow.append(uiButton(t('qiUi.open'), {
      variant: 'primary',
      size: 'sm',
      className: 'qi-circuit-action',
      onClick: () => {
        selected = firstEmptySocket(lanes);
        syncSelectionHighlight();
        drawPicker();
        picker.querySelector?.('.qi-node')?.focus?.();
      },
    }));
  }
  head.append(titleRow);

  const originRow = el('div', 'qi-origin');
  originRow.append(el('strong', 'qi-origin-label', t('qiUi.dantian')));
  const originRadios = el('div', 'qi-origin-radios');
  originRadios.setAttribute('role', 'radiogroup');
  originRadios.setAttribute('aria-label', t('qiUi.dantianAria'));
  const originButtons = [];
  for (const element of ELEMENTS) {
    const active = element === (evaluation.originElement || 'earth');
    const seal = uiButton(`${ELEMENT_GLYPHS[element] || ''} ${ELEMENT_NAMES[element]}`.trim(), {
      size: 'sm',
      active,
      className: `qi-origin-seal el-${element}`,
      onClick: () => {
        for (const radio of originButtons) {
          radio.setAttribute('aria-checked', 'false');
          radio.setAttribute('aria-pressed', 'false');
          radio.classList.remove('is-active');
        }
        seal.setAttribute('aria-checked', 'true');
        seal.setAttribute('aria-pressed', 'true');
        seal.classList.add('is-active');
        const prevOrigin = evaluation.originElement || 'earth';
        if (prevOrigin !== element) {
          recordQiUndo(`qi_circuit:origin:${element}`, `qi_circuit:origin:${prevOrigin}`, t('qiUi.dantian'));
        }
        fire(triggerCommand, `qi_circuit:origin:${element}`, `${t('qiUi.dantian')}: ${ELEMENT_NAMES[element]}`);
      },
    });
    seal.setAttribute('role', 'radio');
    seal.setAttribute('aria-checked', String(active));
    seal.setAttribute('aria-pressed', String(active));
    originButtons.push(seal);
    originRadios.append(seal);
  }
  originRow.append(originRadios);
  head.append(originRow);

  const kpis = el('div', 'qi-kpis');
  kpis.append(uiKpiStrip([
    { label: t('qiUi.kpiPower'), value: evaluation.bonuses?.combatBonus ?? 0 },
    { label: t('qiUi.kpiExp'), value: evaluation.bonuses?.expBonusPct ?? 0 },
    { label: t('qiUi.kpiBt'), value: evaluation.bonuses?.breakthroughPct ?? 0 },
  ], { cols: 3, className: 'qi-kpi-strip' }));
  kpis.append(
    uiBadge(`${t('qiUi.kpiClash')} ${evaluation.clashCount ?? 0}`, { tone: (evaluation.clashCount ?? 0) > 0 ? 'warn' : 'neutral', className: 'qi-kpi tabular' }),
    uiBadge(`${t('qiUi.kpiScar')} ${evaluation.scarredCount ?? 0}`, { tone: (evaluation.scarredCount ?? 0) > 0 ? 'danger' : 'neutral', className: 'qi-kpi tabular' })
  );
  head.append(kpis);
  if (evaluation.resonance?.summaryVi) head.append(el('p', 'qi-resonance-line', evaluation.resonance.summaryVi));
  else if (!data.configured) head.append(el('p', 'qi-circuit-intro', t('qiUi.intro')));
  root.append(head);

  // --- Left pane: Interactive PoE Passive Tree viewport with zoom & pan ---
  const figure = el('figure', 'qi-meridian qi-tree-stage');
  figure.setAttribute('aria-label', t('qiUi.diagramAria'));

  let zoom = 1;
  let panX = 0;
  let panY = 0;
  const world = el('div', 'qi-tree-world');
  const applyTransform = () => {
    if (world.style) world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom.toFixed(2)})`;
  };
  applyTransform();

  const controls = el('div', 'qi-tree-controls');
  controls.append(
    uiButton('↶', {
      size: 'sm',
      stopPropagation: true,
      disabled: !qiUndoStack.canUndo,
      ariaLabel: tr('qiUi.undo', 'Hoàn tác'),
      title: tr('qiUi.undo', 'Hoàn tác'),
      className: 'qi-tree-ctrl',
      onClick: () => {
        const current = qiUndoStack.current();
        if (!current) return;
        qiUndoStack.undo();
        fire(triggerCommand, current.inverseCommandId, tr('qiUi.undo', 'Hoàn tác'));
      },
    }),
    uiButton('↷', {
      size: 'sm',
      stopPropagation: true,
      disabled: !qiUndoStack.canRedo,
      ariaLabel: tr('qiUi.redo', 'Làm lại'),
      title: tr('qiUi.redo', 'Làm lại'),
      className: 'qi-tree-ctrl',
      onClick: () => {
        const next = qiUndoStack.redo();
        if (!next) return;
        fire(triggerCommand, next.commandId, tr('qiUi.redo', 'Làm lại'));
      },
    }),
    uiButton('+', { size: 'sm', stopPropagation: true, ariaLabel: tr('qiUi.zoomIn', 'Phóng to'), title: tr('qiUi.zoomIn', 'Phóng to'), className: 'qi-tree-ctrl', onClick: () => { zoom = Math.min(1.45, zoom + 0.15); applyTransform(); } }),
    uiButton('−', { size: 'sm', stopPropagation: true, ariaLabel: tr('qiUi.zoomOut', 'Thu nhỏ'), title: tr('qiUi.zoomOut', 'Thu nhỏ'), className: 'qi-tree-ctrl', onClick: () => { zoom = Math.max(0.8, zoom - 0.15); applyTransform(); } }),
    uiButton('⟲', { size: 'sm', stopPropagation: true, ariaLabel: tr('qiUi.zoomReset', 'Đặt lại góc nhìn'), title: tr('qiUi.zoomReset', 'Đặt lại góc nhìn'), className: 'qi-tree-ctrl', onClick: () => { zoom = 1; panX = 0; panY = 0; applyTransform(); } })
  );

  // Pointer drag pan (skips clicks on socket buttons)
  let dragStart = null;
  figure.addEventListener('pointerdown', (event) => {
    if (event.target?.closest?.('button')) return;
    dragStart = { x: event.clientX - panX, y: event.clientY - panY };
    figure.classList.add('is-dragging');
  });
  figure.addEventListener('pointermove', (event) => {
    if (!dragStart) return;
    panX = Math.max(-140, Math.min(140, event.clientX - dragStart.x));
    panY = Math.max(-120, Math.min(120, event.clientY - dragStart.y));
    applyTransform();
  });
  const endDrag = () => { dragStart = null; figure.classList.remove('is-dragging'); };
  figure.addEventListener('pointerup', endDrag);
  figure.addEventListener('pointerleave', endDrag);

  world.append(buildConduitSvg({ ...data, lanes }, {
    smallCycleActive: evaluation.smallCycleActive,
    grandCycleActive: evaluation.resonance?.grandCycleActive,
  }));

  const pointLayer = el('div', 'qi-meridian-points');
  const orbNodes = [];
  for (const lane of lanes) {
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
      orb.addEventListener('click', () => {
        selected = [lane.key, index];
        syncSelectionHighlight();
        drawPicker();
      });
      orbNodes.push({ laneKey: lane.key, index, node: orb });
      pointLayer.append(orb);
    }
  }

  for (const stone of data.keystones || []) {
    if (!KEYSTONE_NODES[stone.id]) continue;
    const kb = buildKeystoneButton(stone, { selected: Boolean(stone.active) });
    kb.addEventListener('click', () => fire(triggerCommand, `qi_circuit:keystone:${stone.id}`, stone.nameVi));
    pointLayer.append(kb);
  }

  const originEl = evaluation.originElement || 'earth';
  const dantianBtn = el('button', `qi-meridian-dantian el-${originEl}`, `${ELEMENT_GLYPHS[originEl] || '土'} ${t('qiUi.dantian')}`);
  dantianBtn.type = 'button';
  dantianBtn.addEventListener('click', () => originButtons[0]?.focus?.());
  const crownTag = el('span', `qi-meridian-crown${evaluation.resonance?.grandCycleActive ? ' is-grand' : evaluation.smallCycleActive ? ' is-active' : ''}`, t('qiUi.skyGate'));
  world.append(pointLayer, dantianBtn, crownTag);

  const legend = el('div', 'qi-lane-legend');
  for (const lane of lanes) {
    const skill = (skills?.equipped || [])[lane.skillSlot];
    const skillName = typeof skill === 'string' ? skill : skill?.nameVi || skill?.name || '';
    const out = lane.outputElementVi || ELEMENT_NAMES[lane.outputElement] || '—';
    legend.append(uiBadge(`${lane.nameVi}${skillName ? ` · ${skillName}` : ''} · ${out}`, { className: `qi-legend-plaque qi-lane-${lane.key}` }));
  }

  figure.append(controls, world, legend);
  root.append(figure);

  function syncSelectionHighlight() {
    for (const entry of orbNodes) {
      const isSelected = Boolean(selected && selected[0] === entry.laneKey && selected[1] === entry.index);
      entry.node.classList.toggle('is-selected', isSelected);
      entry.node.setAttribute('aria-pressed', String(isSelected));
    }
  }

  // --- Right pane: Contextual Node Inspector + Keystones + V2 Teasers ---
  const side = el('div', 'qi-circuit-side');
  const picker = uiCard({ tag: 'section', className: 'qi-picker' });
  picker.setAttribute('aria-label', tr('qiUi.pickerAria', 'Bộ chọn huyệt'));
  side.append(picker);

  function drawPicker() {
    const requestId = ++previewSequence;
    picker.replaceChildren();
    if (!selected) {
      picker.append(el('p', 'qi-picker-empty', tr('qiUi.selectHint', 'Chạm vào một huyệt trên sơ đồ để khảm hoặc đổi.')));
      return;
    }
    const [laneKey, index] = selected;
    const lane = slotsByKey.get(laneKey);
    const slot = lane?.slots?.[index];
    const header = el('div', 'qi-picker-head');
    header.append(el('h3', 'qi-picker-title', `${lane?.nameVi || ''} · Huyệt ${index + 1}`));
    header.append(uiBadge(slot?.nodeId ? (slot.nameVi || '') : tr('qiUi.emptySocket', 'Trống'), {
      tone: slot?.scarred ? 'danger' : slot?.nodeId ? 'good' : 'neutral',
      size: 'xs',
    }));
    picker.append(header);

    const actions = el('div', 'qi-picker-actions');
    if (index > 0) actions.append(uiButton('Đổi trước', { size: 'sm', className: 'qi-swap', onClick: () => fire(triggerCommand, `qi_circuit:swap:${laneKey}:${index - 1}:${index}`, 'Đổi huyệt') }));
    if (index < 2) actions.append(uiButton('Đổi sau', { size: 'sm', className: 'qi-swap', onClick: () => fire(triggerCommand, `qi_circuit:swap:${laneKey}:${index}:${index + 1}`, 'Đổi huyệt') }));
    if (slot?.nodeId && Number(slot.temper || 0) < 2) actions.append(uiButton('Tôi mạch', { variant: 'secondary', size: 'sm', className: 'qi-temper', onClick: () => fire(triggerCommand, `qi_circuit:temper:${laneKey}:${index}`, `Tôi mạch ${lane.nameVi} #${index + 1}`) }));
    if (slot?.scarred) actions.append(uiButton('Chữa sẹo', { variant: 'danger', size: 'sm', className: 'qi-heal', onClick: () => fire(triggerCommand, `qi_circuit:heal_scar:${laneKey}:${index}`, 'Chữa sẹo', data.healScarCost ?? 15) }));
    if (slot?.nodeId) actions.append(uiButton('Tháo', { variant: 'ghost', size: 'sm', className: 'qi-remove', onClick: () => fire(triggerCommand, `qi_circuit:remove:${laneKey}:${index}`, 'Tháo huyệt') }));
    if (actions.childElementCount) picker.append(actions);

    const tablist = el('div', 'qi-catalog-tabs');
    tablist.setAttribute('role', 'tablist');
    picker.append(tablist);

    const catalog = el('div', 'qi-catalog');
    const activeKind = (data.catalog || []).find((node) => node.id === slot?.nodeId)?.kind || 'convert';
    catalog.dataset.kind = activeKind;
    picker.append(catalog);

    const panels = new Map();
    const tabButtons = [];
    for (const [kind, title] of GROUPS) {
      const panel = el('section', 'qi-group');
      panel.setAttribute('role', 'tabpanel');
      panel.hidden = kind !== activeKind;
      panels.set(kind, panel);
      catalog.append(panel);
      for (const node of (data.catalog || []).filter((item) => item.kind === kind)) {
        const isCurrent = slot?.nodeId === node.id;
        const card = uiButton(`${ELEMENT_GLYPHS[node.element] || (kind === 'amplify' ? '增' : '和')} ${node.nameVi}`, {
          size: 'sm',
          active: isCurrent,
          className: `qi-node el-${node.element || 'void'}`,
          title: node.summaryVi || '',
          onClick: () => {
            const cmdId = `qi_circuit:place:${laneKey}:${index}:${node.id}`;
            const inverseId = slot?.nodeId
              ? `qi_circuit:place:${laneKey}:${index}:${slot.nodeId}`
              : `qi_circuit:remove:${laneKey}:${index}`;
            recordQiUndo(cmdId, inverseId, node.nameVi);
            fire(triggerCommand, cmdId, t('qiUi.place', { name: node.nameVi }));
          },
        });
        if (node.summaryVi) card.append(el('span', 'qi-node-summary', node.summaryVi));
        panel.append(card);
        if (previewCommand) {
          Promise.resolve(previewCommand(command(`qi_circuit:place:${laneKey}:${index}:${node.id}`, t('qiUi.place', { name: node.nameVi }))))
            .then((result) => {
              if (requestId !== previewSequence || !card.isConnected) return;
              const chips = el('span', 'qi-delta-chips');
              for (const part of deltaParts(result?.deltaVi ?? result?.previewVi ?? result?.preview ?? '')) {
                chips.append(uiBadge(part.text, { tone: part.tone === 'good' ? 'good' : part.tone === 'warn' || part.tone === 'bad' ? 'danger' : 'neutral', size: 'xs', className: `qi-delta-chip is-${part.tone}` }));
              }
              card.append(chips);
            }).catch(() => {});
        }
      }
      const tab = uiButton(title, {
        size: 'sm',
        active: kind === activeKind,
        className: 'qi-tab',
        onClick: () => {
          catalog.dataset.kind = kind;
          for (const [panelKind, p] of panels) p.hidden = panelKind !== kind;
          for (const other of tabButtons) {
            other.classList.toggle('is-active', other === tab);
            other.setAttribute('aria-selected', String(other === tab));
          }
        },
      });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(kind === activeKind));
      tabButtons.push(tab);
      tablist.append(tab);
    }
  }
  drawPicker();

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !selected) return;
    event.preventDefault();
    const [laneKey, index] = selected;
    selected = null;
    syncSelectionHighlight();
    drawPicker();
    root.querySelector(`.qi-slot[aria-label="${slotsByKey.get(laneKey)?.slots[index]?.nameVi || `Huyệt ${index + 1}`}"]`)?.focus();
  });

  const keystones = uiCard({ className: 'qi-keystones' });
  keystones.setAttribute('role', 'radiogroup');
  keystones.append(el('strong', 'qi-keystones-title', tr('qiUi.keystoneTitle', 'Kỳ Huyệt')));
  const stoneRow = el('div', 'qi-keystones-row');
  for (const stone of data.keystones || []) {
    const radio = uiButton(stone.nameVi, {
      size: 'sm',
      active: Boolean(stone.active),
      title: stone.summaryVi || '',
      className: `qi-key${stone.active ? ' is-active' : ''}`,
      onClick: () => fire(triggerCommand, `qi_circuit:keystone:${stone.id}`, stone.nameVi),
    });
    radio.setAttribute('role', 'radio');
    radio.setAttribute('aria-checked', String(Boolean(stone.active)));
    stoneRow.append(radio);
  }
  keystones.append(stoneRow);
  if (evaluation.keystone === 'converge_one') {
    const focusLanes = el('div', 'qi-converge-lanes');
    for (const laneKey of LANES) {
      focusLanes.append(uiButton(LANE_NAMES[laneKey], {
        size: 'sm',
        active: evaluation.focusLane === laneKey,
        className: 'qi-converge-lane',
        onClick: () => fire(triggerCommand, `qi_circuit:keystone:converge_one:${laneKey}`, 'Hội Tụ Nhất Mạch'),
      }));
    }
    keystones.append(focusLanes);
  }
  if (evaluation.keystone === 'reverse_cycle') {
    keystones.append(uiBadge(`Tâm Ma · ${evaluation.heartDemonBand || 'Thuận Đạo'}`, { tone: 'warn', className: 'qi-band-gauge' }));
  }
  if (evaluation.keystoneEffectVi) keystones.append(el('p', 'qi-keystone-note', evaluation.keystoneEffectVi));
  side.append(keystones);

  const teaserNodes = (data.v2Teasers || []).map((item) => el('p', 'qi-teaser', `${item.labelVi} · ${item.hintVi}`));
  if (teaserNodes.length) {
    side.append(uiDisclosure(tr('qiUi.v2Title', 'Lộ trình nối tiếp (V2)'), teaserNodes, { className: 'qi-v2-teasers' }));
  }
  root.append(side);
  return root;
}
