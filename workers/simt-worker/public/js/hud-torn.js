/** Torn-inspired Hero Card HUD helpers: compact status pills, active mission pin, and vital rate/FULL tags. */
import { el } from './dom-utils.js';
import { tr } from '../engine/core/i18n.js';
import { uiBadge, uiButton } from './ui-kit.js';

const MAX_STATUS_BADGES = 6;
const SAFE_TONES = new Set(['good', 'warn', 'danger', 'neutral']);

function safeTone(raw) {
  const tone = String(raw ?? 'neutral').toLowerCase();
  return SAFE_TONES.has(tone) ? tone : 'neutral';
}

function formatRateNumber(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toFixed(value < 1 ? 2 : 1)));
}

export function renderHudStatusStrip(container, badges = []) {
  if (!container) return;
  const list = (Array.isArray(badges) ? badges : [])
    .filter((badge) => badge && typeof badge === 'object' && badge.labelVi)
    .slice(0, MAX_STATUS_BADGES);
  container.replaceChildren();
  container.classList.toggle('hidden', list.length === 0);
  for (const badge of list) {
    const label = String(badge.labelVi);
    const tip = String(badge.tipVi || label);
    const pill = uiBadge(label, {
      tone: safeTone(badge.tone),
      size: 'xs',
      title: tip,
      ariaLabel: tip,
      dataset: badge.code ? { statusCode: badge.code } : null,
      className: 'hud-status-pill',
    });
    container.appendChild(pill);
  }
}

export function renderHudMissionPin(container, mission, { onOpenScreen = () => {}, onFocusCity = () => {} } = {}) {
  if (!container) return;
  container.replaceChildren();
  if (!mission || !mission.labelVi) {
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  const row = el('div', 'hud-mission-pin-inner');
  const tag = uiBadge(tr('hudTorn.missionTag', 'Mục tiêu'), { tone: 'seal', size: 'xs', className: 'hud-mission-tag' });
  const text = el('span', 'hud-mission-text', String(mission.labelVi));
  text.title = String(mission.labelVi);
  row.append(tag, text);

  if (mission.targetScreenId || mission.cityId != null) {
    const goBtn = uiButton(tr('hudTorn.goNow', 'Đi tới'), {
      size: 'sm',
      className: 'btn btn-sm hud-mission-go',
      onClick: () => {
        if (mission.targetScreenId) onOpenScreen(mission.targetScreenId);
        else if (mission.cityId != null) onFocusCity(mission.cityId);
      },
    });
    row.appendChild(goBtn);
  }
  container.appendChild(row);
}

export function formatVitalRateTag(kind, hud, locale) {
  const dayUnit = tr('hudTorn.dayShort', 'n', {}, locale);
  const fullLabel = tr('hudTorn.full', 'ĐẦY', {}, locale);
  const rates = hud?.tornHud?.vitalRates;

  switch (kind) {
    case 'exp': {
      if (hud?.cultivation?.canBreakthrough || rates?.expFull) return fullLabel;
      const expText = formatRateNumber(rates?.expPerDay);
      return expText ? `+${expText}/${dayUnit}` : '';
    }
    case 'pool': {
      const pool = Number(hud?.cultivation?.experiencePoints ?? 0);
      return pool >= 100 || rates?.poolFull ? fullLabel : '';
    }
    case 'fatigue': {
      if (Number(hud?.fatigue ?? 0) <= 0) return '';
      const decayText = formatRateNumber(rates?.fatigueDecay ?? 1);
      return decayText ? `-${decayText}/${dayUnit}` : '';
    }
    case 'stamina': {
      const cur = Number(hud?.stamina ?? 0);
      const max = Math.max(1, Number(hud?.maxStamina ?? 1));
      if (cur >= max) return fullLabel;
      const regenText = formatRateNumber(rates?.staminaRegen ?? 3);
      return regenText ? `+${regenText}/${dayUnit}` : '';
    }
    default:
      return '';
  }
}
