const SVG_NS = 'http://www.w3.org/2000/svg';

export const MERIDIAN_VIEWBOX = Object.freeze({ w: 480, h: 420 });
export const MERIDIAN_NODES = Object.freeze({
  nham: Object.freeze([{ x: 142, y: 294 }, { x: 92, y: 212 }, { x: 132, y: 130 }]),
  xung: Object.freeze([{ x: 240, y: 278 }, { x: 240, y: 200 }, { x: 240, y: 122 }]),
  doc: Object.freeze([{ x: 338, y: 294 }, { x: 388, y: 212 }, { x: 348, y: 130 }]),
  DANTIAN: Object.freeze({ x: 240, y: 356 }),
  CROWN: Object.freeze({ x: 240, y: 44 }),
});

export const KEYSTONE_NODES = Object.freeze({
  converge_one: Object.freeze({ x: 52, y: 134, branch: 'nham', glyph: '歸' }),
  reverse_cycle: Object.freeze({ x: 428, y: 134, branch: 'doc', glyph: '逆' }),
});

const ELEMENT_GLYPHS = Object.freeze({
  metal: '金',
  wood: '木',
  water: '水',
  fire: '火',
  earth: '土',
  thunder: '雷',
  moon: '月',
  void: '虛',
});

const curveBetween = (a, b, pull = 0.25) => {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const cx = Math.round((mx - dy * pull) * 10) / 10;
  const cy = Math.round((my + dx * pull * 0.35) * 10) / 10;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
};

export const MERIDIAN_PATHS = Object.freeze(Object.fromEntries(
  Object.entries(MERIDIAN_NODES)
    .filter(([lane]) => ['nham', 'xung', 'doc'].includes(lane))
    .map(([lane, points]) => {
      const pull = lane === 'nham' ? 0.16 : lane === 'doc' ? -0.16 : 0;
      const segments = [
        curveBetween(MERIDIAN_NODES.DANTIAN, points[0], pull * 0.8),
        curveBetween(points[0], points[1], pull),
        curveBetween(points[1], points[2], pull),
        curveBetween(points[2], MERIDIAN_NODES.CROWN, pull * 0.8),
      ];
      return [lane, Object.freeze(segments)];
    }),
));

export function meridianLayout(widthPx) {
  const scale = Number(widthPx) / MERIDIAN_VIEWBOX.w;
  const positions = Object.fromEntries(Object.entries(MERIDIAN_NODES)
    .filter(([, points]) => Array.isArray(points))
    .map(([lane, points]) => [lane, points.map((point) => ({ x: point.x * scale, y: point.y * scale }))]));
  return { scale, positions, minNodeGap: 78 * scale, nodeGap: 78 * scale };
}

function svgNode(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

function nodeGlyph(slot) {
  if (!slot?.nodeId) return '+';
  if (slot.kind === 'amplify') return '增';
  if (slot.kind === 'harmony') return '和';
  return ELEMENT_GLYPHS[slot.elementOut || slot.element] || '氣';
}

function compactNodeLabel(slot, index) {
  if (!slot?.nodeId) return `#${index + 1}`;
  return String(slot.nameVi || `Huyệt ${index + 1}`).replace(/^Huyệt\s+/i, '').trim() || `#${index + 1}`;
}

export function buildConduitSvg(data = {}, state = {}) {
  const svg = svgNode('svg', {
    class: 'qi-conduit-svg',
    viewBox: `0 0 ${MERIDIAN_VIEWBOX.w} ${MERIDIAN_VIEWBOX.h}`,
    'aria-hidden': 'true',
    focusable: 'false',
  });

  // Concentric constellation rings (PoE passive tree atmosphere)
  svg.append(svgNode('ellipse', { cx: 240, cy: 204, rx: 196, ry: 174, class: 'qi-body-aura' }));
  for (const radius of [74, 134, 188]) {
    svg.append(svgNode('circle', { cx: 240, cy: 204, r: radius, class: 'qi-constellation-ring' }));
  }

  // Meridian branch edges with allocation & qi-flow overlays
  const lanesByKey = new Map((data?.lanes || []).map((lane) => [lane.key, lane]));
  for (const laneKey of ['nham', 'xung', 'doc']) {
    const lane = lanesByKey.get(laneKey);
    const slots = lane?.slots || [];
    const segments = MERIDIAN_PATHS[laneKey] || [];
    for (let i = 0; i < segments.length; i += 1) {
      const d = segments[i];
      const dstFilled = i < 3 ? Boolean(slots[i]?.nodeId) : Boolean(slots[2]?.nodeId && state.smallCycleActive);
      const cls = `qi-conduit qi-${laneKey}${dstFilled ? ' is-allocated' : ''}${lane?.lockedByKeystone ? ' is-locked' : ''}`;
      svg.append(svgNode('path', { d, class: cls }));
      if (state.smallCycleActive || dstFilled) {
        svg.append(svgNode('path', { d, class: 'qi-flow-ink' }));
      }
    }
  }

  // Outer keystone wing tethers
  for (const stone of data?.keystones || []) {
    const kp = KEYSTONE_NODES[stone.id];
    if (!kp) continue;
    const arm = MERIDIAN_NODES[kp.branch];
    const activeClass = stone.active ? ' is-allocated' : '';
    svg.append(svgNode('path', { d: curveBetween(kp, arm[1], kp.branch === 'nham' ? 0.14 : -0.14), class: `qi-keystone-link${activeClass}` }));
    svg.append(svgNode('path', { d: curveBetween(kp, arm[2], kp.branch === 'nham' ? -0.14 : 0.14), class: `qi-keystone-link${activeClass}` }));
  }

  // Elemental resonance bridge across left & right arms
  const relation = data?.evaluation?.resonance?.relation || data?.relation || 'neutral';
  const relationKind = ['generate', 'clash'].includes(relation) ? relation : 'neutral';
  svg.append(svgNode('path', {
    d: 'M 142 294 Q 240 326 338 294',
    class: `qi-relation is-${relationKind}`,
  }));

  // Dantian core & Heaven Gate crown markers
  svg.append(svgNode('circle', { cx: 240, cy: 356, r: 22, class: 'qi-dantian' }));
  svg.append(svgNode('circle', { cx: 240, cy: 356, r: 29, class: 'qi-dantian-outer' }));
  svg.append(svgNode('circle', { cx: 240, cy: 44, r: 16, class: 'qi-crown' }));
  if (state.grandCycleActive) {
    svg.append(svgNode('circle', { cx: 240, cy: 44, r: 23, class: 'qi-crown qi-crown-outer' }));
  }

  // Meridian scar cracks overlaid on affected acupoint coordinates
  for (const lane of data?.lanes || []) {
    for (const [index, slot] of (lane.slots || []).entries()) {
      const point = MERIDIAN_NODES[lane.key]?.[index];
      if (slot.scarred && point) {
        svg.append(svgNode('path', {
          d: `M ${point.x - 10} ${point.y - 8} l 8 7 -6 7 12 6`,
          class: 'qi-crack',
        }));
      }
    }
  }
  return svg;
}

export function buildAcupointButton(slot = {}, lane = 'nham', index = 0, flags = {}) {
  const button = document.createElement('button');
  const point = MERIDIAN_NODES[lane]?.[index] || { x: 0, y: 0 };
  const elementClass = slot.nodeId ? (slot.elementOut || slot.element || 'void') : 'empty';
  button.type = 'button';
  button.style.setProperty('--x', `${(point.x / MERIDIAN_VIEWBOX.w) * 100}%`);
  button.style.setProperty('--y', `${(point.y / MERIDIAN_VIEWBOX.h) * 100}%`);
  button.className = `qi-slot${slot.nodeId ? ' is-filled' : ' is-empty'}${slot.scarred ? ' is-scarred' : ''}${flags.selected ? ' is-selected' : ''} el-${elementClass}${flags.locked ? ' is-locked' : ''}${flags.fresh ? ' is-fresh' : ''}`;
  button.setAttribute('aria-label', slot.nameVi || `Huyệt ${index + 1}`);
  button.setAttribute('aria-pressed', String(Boolean(flags.selected)));
  button.disabled = Boolean(flags.locked);

  const glyph = document.createElement('span');
  glyph.className = 'qi-node-glyph';
  glyph.setAttribute('aria-hidden', 'true');
  glyph.textContent = nodeGlyph(slot);

  const label = document.createElement('span');
  label.className = 'qi-node-label';
  label.textContent = compactNodeLabel(slot, index);

  button.append(glyph, label);

  if (Number(slot.temper) > 0) {
    const badge = document.createElement('span');
    badge.className = 'qi-temper-badge';
    badge.textContent = `Tôi ×${slot.temper}`;
    button.append(badge);
  }
  if (slot.scarred) {
    const scar = document.createElement('span');
    scar.className = 'qi-scar-mark';
    scar.textContent = 'Sẹo';
    button.append(scar);
  }
  return button;
}

export function buildKeystoneButton(stone = {}, flags = {}) {
  const pos = KEYSTONE_NODES[stone.id] || { x: 240, y: 200, glyph: '奇' };
  const button = document.createElement('button');
  button.type = 'button';
  button.style.setProperty('--x', `${(pos.x / MERIDIAN_VIEWBOX.w) * 100}%`);
  button.style.setProperty('--y', `${(pos.y / MERIDIAN_VIEWBOX.h) * 100}%`);
  button.className = `qi-keystone-node${stone.active ? ' is-active' : ''}${flags.selected ? ' is-selected' : ''}`;
  button.setAttribute('aria-label', stone.nameVi || stone.id || 'Kỳ Huyệt');
  button.setAttribute('aria-pressed', String(Boolean(stone.active)));
  if (stone.summaryVi) button.title = stone.summaryVi;

  const diamond = document.createElement('span');
  diamond.className = 'qi-keystone-diamond';
  diamond.setAttribute('aria-hidden', 'true');
  const glyph = document.createElement('span');
  glyph.className = 'qi-keystone-glyph';
  glyph.textContent = pos.glyph || '奇';
  diamond.append(glyph);

  const label = document.createElement('span');
  label.className = 'qi-keystone-label';
  label.textContent = stone.nameVi || '';

  button.append(diamond, label);
  return button;
}
