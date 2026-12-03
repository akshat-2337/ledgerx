import { CURRENCY_META, type Currency } from '../types';

export const MINUS = '−'; // true minus sign, clearer than a hyphen next to ₹

const WHOLE: Record<Currency, Intl.NumberFormat> = {
  INR: new Intl.NumberFormat(CURRENCY_META.INR.locale, { maximumFractionDigits: 0 }), // 12,34,567
  USD: new Intl.NumberFormat(CURRENCY_META.USD.locale, { maximumFractionDigits: 0 }), // 1,234,567
};

/** Format integer minor units, e.g. 1250000 -> ₹12,500.00 (INR) or $12,500.00 (USD). */
export function formatMoney(paise: number, currency: Currency, opts: { plus?: boolean } = {}): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  const body = `${CURRENCY_META[currency].symbol}${WHOLE[currency].format(rupees)}.${String(rest).padStart(2, '0')}`;
  if (negative) return MINUS + body;
  if (opts.plus && paise > 0) return `+${body}`;
  return body;
}

/** Plain decimal string for exports/inputs: 1250050 -> "12500.50". No symbols or grouping. */
export const formatInr = (paise: number, opts: { plus?: boolean } = {}) => formatMoney(paise, 'INR', opts);

export function paiseToDecimal(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const text = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return negative ? `-${text}` : text;
}

export type ParseResult = { ok: true; paise: number } | { ok: false; error: string };

/**
 * Parse user-typed rupees into integer paise without floating-point arithmetic on the fraction.
 * Accepts an optional ₹ or $, thousands commas and (when allowed) a leading sign.
 */
export function parseRupees(raw: string, opts: { allowNegative?: boolean; allowZero?: boolean } = {}): ParseResult {
  let text = raw.trim().replace(/[₹$,\s]/g, '');
  if (text === '') return { ok: false, error: 'Enter an amount.' };

  let negative = false;
  if (text.startsWith('-') || text.startsWith(MINUS)) {
    if (!opts.allowNegative) return { ok: false, error: 'Amount cannot be negative.' };
    negative = true;
    text = text.slice(1);
  } else if (text.startsWith('+')) {
    text = text.slice(1);
  }

  const match = /^(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[1] === '' && (match[2] ?? '') === '')) {
    return { ok: false, error: 'Enter a valid amount, like 250 or 250.50.' };
  }
  const whole = match[1] || '0';
  const fraction = match[2] ?? '';
  if (fraction.length > 2) return { ok: false, error: 'Amount can have at most two decimal places.' };
  if (whole.replace(/^0+/, '').length > 15) return { ok: false, error: 'Amount is too large.' };

  const magnitude = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(magnitude)) return { ok: false, error: 'Amount is too large.' };
  if (magnitude === 0 && !opts.allowZero) return { ok: false, error: 'Amount must be greater than zero.' };

  return { ok: true, paise: negative && magnitude !== 0 ? -magnitude : magnitude };
}
