/** Pure ES2022 structured multi-beat event chronicle logger for interactive sessions and stroll outcomes. */
import { pushBounded } from '../core/state-utils.js';

/** Compact reward chips for a session ending. A repeated "Thu N name" pickup line is dropped. */
export function endingRewardVi({ cash = 0, exp = 0, itemLabels = [], shareNote = '', extras = '' } = {}) {
  const parts = [];
  parts.push(`+${Math.trunc(Number(cash) || 0)} linh thạch`);
  parts.push(`+${Math.trunc(Number(exp) || 0)} Tu Vi`);
  const names = new Set();
  for (const label of itemLabels) {
    const text = String(label || '').trim();
    if (!text) continue;
    parts.push(text);
    const name = text.replace(/^\d+\s+/, '');
    if (name) names.add(name);
  }
  const share = String(shareNote || '').trim().replace(/\.$/, '').replace(/,\s+/g, ' · ');
  if (share) parts.push(share);

  const blob = String(extras || '')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/!+/g, ' · ')
    .replace(/\.\s+/g, ' · ');
  for (const raw of blob.split(/\s*·\s*/)) {
    let note = raw.replace(/\s+/g, ' ').trim().replace(/[.;]$/, '');
    if (!note) continue;
    const picked = note.match(/^Thu\s+\d+\s+(.+)$/);
    if (picked && names.has(picked[1].trim())) continue;
    note = note.replace(/,\s+/g, ' · ');
    for (const piece of note.split(/\s*·\s*/)) {
      const bit = piece.trim();
      if (bit) parts.push(bit);
    }
  }
  return parts.join(' · ');
}

const VALID_TONES = new Set(['info', 'positive', 'warn', 'danger', 'epic']);

function normalizeTone(tone) {
  const key = String(tone || 'info').trim().toLowerCase();
  return VALID_TONES.has(key) ? key : 'info';
}

export function createBeat({
  step = 1,
  phaseVi = '',
  actorVi = '',
  tone = 'info',
  textVi = '',
  deltaVi = ''
} = {}) {
  return {
    step: Math.max(1, Math.trunc(Number(step) || 1)),
    phaseVi: String(phaseVi || '').trim(),
    actorVi: String(actorVi || '').trim(),
    tone: normalizeTone(tone),
    textVi: String(textVi || '').trim(),
    deltaVi: String(deltaVi || '').trim()
  };
}

export function pushSessionBeat(session, beatInput) {
  if (!session || typeof session !== 'object') return null;
  if (!Array.isArray(session.beats)) session.beats = [];
  if (!Array.isArray(session.log)) session.log = [];

  const beat = createBeat({
    step: beatInput?.step ?? session.step ?? session.beats.length + 1,
    phaseVi: beatInput?.phaseVi || '',
    actorVi: beatInput?.actorVi || '',
    tone: beatInput?.tone || 'info',
    textVi: beatInput?.textVi || '',
    deltaVi: beatInput?.deltaVi || ''
  });

  if (beat.textVi) {
    pushBounded(session.beats, beat, 16);

    const prefix = beat.phaseVi ? `[${beat.phaseVi}] ` : '';
    const suffix = beat.deltaVi ? ` (${beat.deltaVi})` : '';
    pushBounded(session.log, `${prefix}${beat.textVi}${suffix}`, 12);
  }
  return beat;
}

export function finalizeSessionSnapshot(session, {
  verdictTitleVi = '',
  verdictVi = '',
  rewardVi = '',
  tone = 'positive'
} = {}) {
  if (!session || typeof session !== 'object') return null;
  const baseBeats = Array.isArray(session.beats) && session.beats.length > 0
    ? session.beats.map((b) => createBeat(b))
    : (Array.isArray(session.log) ? session.log : []).map((line, idx) => createBeat({
      step: idx + 1,
      phaseVi: `Hồi ${idx + 1}`,
      actorVi: '',
      tone: 'info',
      textVi: String(line),
      deltaVi: ''
    }));

  const finalText = String(verdictVi || '').trim();
  if (finalText) {
    baseBeats.push(createBeat({
      step: Math.max(1, baseBeats.length + 1),
      phaseVi: 'Hồi Kết',
      actorVi: 'Thiên Đạo Ký',
      tone: normalizeTone(tone),
      textVi: finalText,
      deltaVi: String(rewardVi || '').trim()
    }));
  }

  return {
    kind: session.kind || 'event',
    titleVi: String(verdictTitleVi || session.titleVi || 'Diễn biến đã khép lại'),
    subtitleVi: String(session.subtitleVi || 'Tổng kết diễn biến'),
    metrics: Array.isArray(session.metrics) ? session.metrics.map((m) => ({ ...m })) : [],
    beats: baseBeats.slice(-18),
    verdictVi: finalText,
    rewardVi: String(rewardVi || '').trim(),
    tone: normalizeTone(tone)
  };
}
