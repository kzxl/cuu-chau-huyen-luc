import { el } from './dom-utils.js';

const ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth', 'void'];
const ELEMENT_NAMES = { metal: 'Kim', wood: 'Mộc', water: 'Thủy', fire: 'Hỏa', earth: 'Thổ', void: 'Hư' };
const GROUPS = [['convert', 'Chuyển Hệ'], ['amplify', 'Khuếch Đại'], ['harmony', 'Dưỡng Mạch']];

function command(id, label, cost) { return { id, label, requiresQuantity: false, hasPreview: true, ...(cost === undefined ? {} : { cost }) }; }
function button(label, cls, onClick, title = '') {
  const b = el('button', cls, label); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', onClick); return b;
}
function fire(trigger, id, label, cost) { trigger(command(id, label, cost)); }

export function renderQiCircuitPanel(dto, skills = {}, triggerCommand = () => {}) {
  const data = dto || { configured: false, lanes: [], catalog: [], keystones: [], evaluation: {}, v2Teasers: [] };
  const root = el('section', 'qi-circuit');
  root.setAttribute('aria-label', 'Chu Thiên Khí Đồ');
  let selected = null;
  const equipped = skills?.equipped || [];
  const names = new Map((skills?.catalog || skills?.skills || []).map((s) => [s.id, s.nameVi || s.name]));
  if (!data.configured) {
    root.append(el('h3', 'qi-circuit-title', 'Chu Thiên Khí Đồ'));
    root.append(el('p', 'qi-circuit-intro', 'Ba mạch liên kết với ba ô kỹ năng đã trang bị.'));
    root.append(button('Khai mở khí đồ', 'qi-circuit-action', () => {
      const drawer = root.querySelector('.qi-empty-picker');
      if (drawer) { drawer.remove(); return; }
      const picker = el('div', 'qi-picker qi-empty-picker');
      picker.append(el('strong', 'qi-picker-title', 'Nhâm Mạch · Huyệt 1'));
      for (const [kind, title] of GROUPS) {
        const group = el('div', 'qi-group'); group.append(el('strong', '', title));
        for (const node of (data.catalog || [])) if (node.kind === kind) group.append(button(`${node.nameVi} · ${node.summaryVi}`, 'qi-node', () => fire(triggerCommand, `qi_circuit:place:nham:0:${node.id}`, `Đặt ${node.nameVi}`)));
        picker.append(group);
      }
      root.append(picker);
    }));
  } else {
    const ev = data.evaluation || {};
    const head = el('div', 'qi-circuit-head');
    const origin = el('label', 'qi-origin-label', 'Đan Điền');
    const select = el('select', 'qi-origin');
    for (const e of ELEMENTS) { const o = el('option', '', ELEMENT_NAMES[e]); o.value = e; o.selected = e === ev.originElement; select.append(o); }
    select.addEventListener('change', () => fire(triggerCommand, `qi_circuit:origin:${select.value}`, `Đan Điền: ${ELEMENT_NAMES[select.value]}`));
    origin.append(select); head.append(origin);
    if (ev.smallCycleActive) head.append(el('span', 'qi-pill qi-active', 'Tiểu Chu Thiên'));
    if (ev.resonance?.grandCycleActive) head.append(el('span', 'qi-pill qi-grand', 'Đại Chu Thiên'));
    if (ev.keystone === 'reverse_cycle') head.append(el('span', 'qi-pill', ev.heartDemonBand === 'sweet_spot' ? 'Ma Mạch 30–60' : ev.heartDemonBand === 'backlash' ? 'Loạn Khí >60' : 'Thuận Đạo'));
    const kpis = el('div', 'qi-kpis');
    [['+Lực', ev.bonuses?.combatBonus], ['+Tu vi%', ev.bonuses?.expBonusPct], ['+Đột phá%', ev.bonuses?.breakthroughPct], ['Xung khắc', ev.clashCount], ['Sẹo', ev.scarredCount]].forEach(([k, v]) => kpis.append(el('span', 'qi-kpi tabular', `${k} ${v ?? 0}`)));
    head.append(kpis);
    root.append(head);
    if (ev.resonance?.summaryVi) root.append(el('p', 'qi-resonance-line', ev.resonance.summaryVi));
    const rows = el('div', 'qi-lanes');
    const activeLaneKeys = new Set(ev.resonance?.activeLaneKeys || []);
    for (const lane of data.lanes || []) {
      const row = el('div', `qi-lane${lane.lockedByKeystone ? ' is-locked' : ''}${activeLaneKeys.has(lane.key) ? ' is-resonant' : ''}`);
      const skill = equipped[lane.skillSlot];
      const skillName = typeof skill === 'string' ? names.get(skill) : skill?.nameVi || skill?.name || names.get(skill?.id);
      row.append(el('div', 'qi-lane-name', lane.nameVi), el('div', 'qi-lane-skill', skillName || `Ô kỹ năng #${Number(lane.skillSlot) + 1}`));
      lane.slots.forEach((slot, i) => {
        if (i) row.append(el('span', 'qi-flow', '→'));
        const elCls = slot.element ? ` el-${slot.element}` : '';
        const chip = button(slot.nameVi || `Huyệt ${i + 1}`, `qi-slot${slot.nodeId ? ' is-filled' : ''}${slot.scarred ? ' is-scarred' : ''}${elCls}`, () => { selected = [lane.key, i]; drawPicker(); }, slot.summaryVi || 'Chọn huyệt');
        if (Number(slot.temper) > 0) chip.append(el('span', 'qi-temper-badge', `Tôi ×${slot.temper}`));
        row.append(chip);
        if (i < 2 && lane.slots[i]?.nodeId && lane.slots[i + 1]?.nodeId) {
          const swapBtn = button('⇄', 'qi-swap', () => fire(triggerCommand, `qi_circuit:swap:${lane.key}:${i}:${i + 1}`, `Đổi chỗ huyệt ${i + 1} ⇄ ${i + 2}`), `Đổi vị trí huyệt ${i + 1} và ${i + 2}`);
          swapBtn.setAttribute('aria-label', `Đổi vị trí huyệt ${i + 1} và ${i + 2}`);
          row.append(swapBtn);
        }
      });
      const outElCls = lane.outputElement ? ` el-${lane.outputElement}` : '';
      row.append(el('span', `qi-output${outElCls}`, `Hệ ra · ${lane.outputElementVi || ELEMENT_NAMES[lane.outputElement] || '—'}`));
      rows.append(row);
    }
    root.append(rows);
    const picker = el('div', 'qi-picker'); root.append(picker);
    function drawPicker() {
      picker.replaceChildren(); if (!selected) return;
      const [laneKey, idx] = selected; const lane = data.lanes.find((x) => x.key === laneKey); const slot = lane?.slots[idx];
      picker.append(el('div', 'qi-picker-title', `${lane?.nameVi || ''} · Huyệt ${idx + 1}`));
      for (const [kind, title] of GROUPS) {
        const group = el('div', 'qi-group'); group.append(el('strong', '', title));
        for (const node of (data.catalog || []).filter((n) => n.kind === kind)) group.append(button(`${node.nameVi} · ${node.summaryVi}`, 'qi-node', () => fire(triggerCommand, `qi_circuit:place:${laneKey}:${idx}:${node.id}`, `Đặt ${node.nameVi}`)));
        picker.append(group);
      }
      if (slot?.nodeId) picker.append(button('Tháo huyệt', 'qi-remove', () => fire(triggerCommand, `qi_circuit:remove:${laneKey}:${idx}`, 'Tháo huyệt')));
      if (slot?.nodeId && Number(slot.temper || 0) < 2) picker.append(button('Tôi mạch (Dị Hỏa)', 'qi-temper', () => fire(triggerCommand, `qi_circuit:temper:${laneKey}:${idx}`, `Tôi mạch ${lane.nameVi} #${idx + 1}`)));
      if (slot?.scarred) picker.append(button('Chữa sẹo (15 linh khí)', 'qi-heal', () => fire(triggerCommand, `qi_circuit:heal_scar:${laneKey}:${idx}`, 'Chữa sẹo', data.healScarCost ?? 15)));
    }
    const keyrow = el('div', 'qi-keystones'); keyrow.append(el('strong', '', 'Kỳ Huyệt'));
    for (const k of data.keystones || []) {
      const b = button(k.nameVi, `qi-key${k.active ? ' is-active' : ''}`, () => fire(triggerCommand, `qi_circuit:keystone:${k.id}${k.id === 'converge_one' ? `:${ev.focusLane || 'nham'}` : ''}`, k.nameVi), k.summaryVi);
      keyrow.append(b);
    }
    const focus = el('select', 'qi-focus'); for (const lane of data.lanes || []) { const o = el('option', '', lane.nameVi); o.value = lane.key; focus.append(o); }
    focus.setAttribute('aria-label', 'Mạch hội tụ');
    focus.value = ev.focusLane || 'nham';
    focus.disabled = ev.keystone !== 'converge_one';
    focus.addEventListener('change', () => fire(triggerCommand, `qi_circuit:keystone:converge_one:${focus.value}`, 'Hội Tụ Nhất Mạch'));
    if (ev.keystone === 'converge_one') keyrow.append(focus);
    root.append(keyrow);
    if (ev.keystoneEffectVi) root.append(el('p', 'qi-keystone-note', ev.keystoneEffectVi));
  }
  const details = el('details', 'qi-v2-teasers'); details.append(el('summary', '', 'Lộ trình nối tiếp (V2)'));
  for (const item of data.v2Teasers || []) { const line = el('p', 'qi-teaser'); line.append(el('strong', '', item.labelVi), el('span', '', ` · ${item.hintVi}`)); details.append(line); }
  root.append(details);
  return root;
}
