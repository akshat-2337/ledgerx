import { formatDisplayDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import type { ChangeInfo, MoneyRatio } from '../../lib/analytics/types';
import type { Currency } from '../../types';

export const EM_DASH = '—';

/** 50 -> "50%", 33.3 -> "33.3%" (Python already rounded half-up to one decimal). */
export function formatPct(p: number): string {
  const abs = Math.abs(p);
  const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  return `${p < 0 ? '−' : ''}${body}%`;
}

export function formatRatio(r: MoneyRatio | null, currency: Currency): string {
  return r ? formatMoney(r.rounded, currency) : EM_DASH;
}

export function formatRange(start: string, end: string): string {
  return start === end ? formatDisplayDate(start) : `${formatDisplayDate(start)} – ${formatDisplayDate(end)}`;
}

/** Wording for a spending comparison; never a percentage when the base is missing or zero. */
export function changeText(c: ChangeInfo): string {
  switch (c.status) {
    case 'no-previous-records':
      return 'No previous records';
    case 'no-previous-spending':
      return 'No previous spending';
    case 'no-change':
      return 'No change';
    case 'increase':
      return `Spending increased ${formatPct(Math.abs(c.changePct ?? 0))}`;
    case 'decrease':
      return `Spending decreased ${formatPct(Math.abs(c.changePct ?? 0))}`;
  }
}

export function changeShort(c: ChangeInfo): string {
  if (c.status === 'increase') return `+${formatPct(Math.abs(c.changePct ?? 0))}`;
  if (c.status === 'decrease') return `−${formatPct(Math.abs(c.changePct ?? 0))}`;
  return changeText(c);
}
