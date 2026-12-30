export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

export function leaderRow(label, value) {
  const row = el('div', 'leader-row');
  row.append(
    el('span', 'leader-label', label),
    el('span', 'leader-dots'),
    el('span', 'leader-value', value)
  );
  return row;
}
