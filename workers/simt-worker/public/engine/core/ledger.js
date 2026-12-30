import { formatInt } from '@kzxl/zerojs/text';
import { formatDateShort, fromDayIndex, toDayIndex } from './clock.js';

export function postEntry(state, { direction, amount, journalCode, moduleId = 'core', description = '' }) {
  if (!['In', 'Out'].includes(direction) || !Number.isFinite(amount) || amount < 0) {
    throw new Error('Invalid ledger entry');
  }
  const rounded = Math.round(amount);
  const ledger = state.ledger;
  if (direction === 'Out' && ledger.liquid < rounded) {
    const error = new Error(`Không đủ ngân lượng trong túi (cần ${formatInt(rounded)} quan, hiện có ${formatInt(ledger.liquid)} quan).`);
    error.code = 'ledger.insufficient';
    throw error;
  }
  ledger.liquid += direction === 'In' ? rounded : -rounded;
  const date = state.clock;
  const dayIndex = date.dayIndex ?? toDayIndex(date);
  const entry = {
    id: ledger.nextId++,
    dayIndex,
    dateShort: formatDateShort(date),
    direction,
    amount: rounded,
    journalCode,
    moduleId,
    description,
    balanceAfter: ledger.liquid + ledger.safe
  };
  ledger.entries.push(entry);
  if (ledger.entries.length > 300) {
    ledger.entries.splice(0, ledger.entries.length - 300);
  }
  return entry;
}

export function chargeLiquid(state, amount, journalCode, description, moduleId = 'core') {
  return postEntry(state, { direction: 'Out', amount, journalCode, description, moduleId });
}

export function payLiquid(state, amount, journalCode, description, moduleId = 'core') {
  return postEntry(state, { direction: 'In', amount, journalCode, description, moduleId });
}

export function transferToSafe(state, amount) {
  const entry = chargeLiquid(state, amount, 'SAFE.DEPOSIT', 'Gửi ngân lượng vào mật khố', 'bank');
  state.ledger.safe += Math.round(amount);
  entry.balanceAfter = state.ledger.liquid + state.ledger.safe;
  return entry;
}

export function withdrawFromSafe(state, amount) {
  const rounded = Math.round(amount);
  if (state.ledger.safe < rounded) {
    const error = new Error('Mật khố không đủ ngân lượng.');
    error.code = 'ledger.insufficient';
    throw error;
  }
  state.ledger.safe -= rounded;
  return payLiquid(state, rounded, 'SAFE.WITHDRAW', 'Rút ngân lượng khỏi mật khố', 'bank');
}

export function buildFinancialReport(state, fromIdx, toIdx) {
  const entries = state.ledger.entries.filter((e) => e.dayIndex >= fromIdx && e.dayIndex <= toIdx);
  const income = entries.filter((e) => e.direction === 'In').reduce((sum, e) => sum + e.amount, 0);
  const spend = entries.filter((e) => e.direction === 'Out').reduce((sum, e) => sum + e.amount, 0);
  const totals = new Map();
  for (const e of entries) {
    if (e.direction !== 'Out') continue;
    totals.set(e.journalCode, (totals.get(e.journalCode) ?? 0) + e.amount);
  }
  const topExpenses = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([code, sum]) => `${code} ${formatInt(sum)} quan`);

  return {
    fromDate: formatDateShort(fromDayIndex(fromIdx)),
    toDate: formatDateShort(fromDayIndex(toIdx)),
    days: Math.max(0, toIdx - fromIdx + 1),
    income,
    spend,
    net: income - spend,
    topExpenses
  };
}

export function recentEntries(state, limit = 80) {
  return state.ledger.entries.slice(-Math.max(0, limit)).reverse();
}
