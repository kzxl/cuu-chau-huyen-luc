/** Split a reward or beat delta line into short chips, costs, and leftover notes. */

const STATUS_LINE = /^(Chờ\s|Không mất thêm gì\.?$|Hoàn tất\.?$|Bỏ qua\.?$)/i;

function toneOf(text) {
  if (text.length > 46) return 'note';
  if (/mệt\s*\+/i.test(text) || /^-\d/.test(text) || /\+\d+\s*(nghiệp|oán hận|tâm ma)/i.test(text)) return 'cost';
  if (/^\+/.test(text) || /:\s*\+/.test(text) || /tâm\s*-/i.test(text) || /-\d+\s*tâm ma/i.test(text)) return 'gain';
  return 'neutral';
}

export function deltaParts(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  if (STATUS_LINE.test(text)) return [{ text, tone: 'status' }];
  if (/[\[\]|]| vs |->/.test(text)) return [{ text, tone: 'neutral' }];
  return text
    .split(/\s*(?:,|·)\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => ({ text: part, tone: toneOf(part) }));
}

/** Parts of a stroll reward that the beat feed has not already shown. */
export function uncoveredDeltaParts(summary, beats) {
  const shown = new Set();
  for (const beat of Array.isArray(beats) ? beats : []) {
    for (const part of deltaParts(beat?.deltaVi)) shown.add(part.text);
  }
  return deltaParts(summary).filter((part) => !shown.has(part.text));
}
