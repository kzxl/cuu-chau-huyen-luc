const NS = 'http://www.w3.org/2000/svg';
const shapes = {
  cauldron: [['path', 'M4 10h16l-2 9H6z'], ['path', 'M7 7c1-2 3-3 5-3s4 1 5 3M8 13v3m4-3v3m4-3v3M3 10h18']],
  anvil: [['path', 'M3 9h18l-2 4h-4l-2 6H8l1-6H5z'], ['path', 'M6 6h12v3H6z']],
  'talisman-brush': [['path', 'M5 19l9-9m-7 7 2 2m4-12 3-3 3 3-3 3m-2-2 3 3'], ['path', 'M4 20l2-1']],
  wok: [['path', 'M3 10h18c-1 6-4 9-9 9s-8-3-9-9zM2 10h20M7 7c0-2 2-3 2-5m5 5c0-2 2-3 2-5']],
  scroll: [['path', 'M7 5h11a2 2 0 0 1 0 4H8v9a2 2 0 0 0 2 2h8V9'], ['path', 'M7 5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11M11 12h4m-4 3h4']],
  herb: [['path', 'M12 21V9m0 5c-5 0-8-3-8-8 5 0 8 3 8 8zm0-4c0-5 3-8 8-8 0 5-3 8-8 8z']],
  'guild-banner': [['path', 'M6 21V3m0 2h12l-3 4 3 4H6'], ['path', 'M9 7h5m-5 4h4']],
  flame: [['path', 'M12 22c5 0 8-3 8-7 0-3-2-5-5-8 0 3-1 4-2 5-1-4-3-7-5-9 0 5-4 8-4 12 0 4 3 7 8 7z'], ['path', 'M12 19c2 0 3-1 3-3 0-1-1-2-2-3 0 2-1 2-2 3 0-1-1-2-1-2-1 3 0 5 2 5z']],
  relic: [['path', 'M12 3l7 4v10l-7 4-7-4V7z'], ['path', 'M12 7l4 5-4 5-4-5z']],
};

export function createCraftStationGlyph(name, className = 'cr-glyph') {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', String(name || 'relic'));
  for (const [tag, d] of shapes[name] || shapes.relic) {
    const node = document.createElementNS(NS, tag);
    node.setAttribute('d', d);
    node.setAttribute('fill', 'none');
    node.setAttribute('stroke', 'currentColor');
    node.setAttribute('stroke-width', '1.5');
    node.setAttribute('stroke-linecap', 'round');
    node.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(node);
  }
  return svg;
}
