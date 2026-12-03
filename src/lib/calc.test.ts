import { describe, expect, it } from 'vitest';
import { balanceState, computeTotals, monthlyCategorySpending, sortTransactions, TotalsOverflowError } from './calc';
import { formatInr, parseRupees, paiseToDecimal } from './money';
import { isValidCalendarDate, monthKey, todayLocal } from './dates';
import type { Transaction } from '../types';

let n = 0;
const tx = (p: Partial<Transaction>): Transaction => ({
  id: `t${++n}`,
  title: 'x',
  amountPaise: 100,
  direction: 'TO',
  counterparty: 'y',
  category: 'food',
  transactionDate: '2026-12-01',
  createdAt: `2026-12-01T00:00:${String(n).padStart(2, '0')}.000Z`,
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...p,
});

describe('balance (PRD §15 scenarios)', () => {
  it('starts at zero with neutral state', () => {
    const t = computeTotals([], 0);
    expect(t.balance).toBe(0);
    expect(balanceState(t.balance)).toBe('zero');
  });

  it('credit, debit, then negative', () => {
    const credit = tx({ direction: 'FROM', amountPaise: 500000 });
    expect(computeTotals([credit], 0).balance).toBe(500000);
    const food = tx({ amountPaise: 20000 });
    expect(computeTotals([credit, food], 0).balance).toBe(480000);
    const big = tx({ amountPaise: 500000, category: 'travel' });
    const all = [credit, food, big];
    const totals = computeTotals(all, 0);
    expect(totals.balance).toBe(-20000);
    expect(balanceState(totals.balance)).toBe('negative');
    expect(formatInr(totals.balance)).toBe('−₹200.00');
  });

  it('opening balance shifts balance but not spending', () => {
    const list = [tx({ amountPaise: 1000 })];
    expect(computeTotals(list, 50000).balance).toBe(49000);
    expect(computeTotals(list, -50000).balance).toBe(-51000);
    expect(monthlyCategorySpending(list, '2026-12').food).toBe(1000);
  });

  it('ignores previous-month debits and FROM transactions in monthly spending', () => {
    const list = [
      tx({ amountPaise: 700, transactionDate: '2026-11-30' }),
      tx({ amountPaise: 900, direction: 'FROM', category: 'food' }),
      tx({ amountPaise: 300, category: 'travel' }),
    ];
    const spend = monthlyCategorySpending(list, '2026-12');
    expect(spend).toEqual({ food: 0, travel: 300, miscellaneous: 0 });
    expect(computeTotals(list, 0).balance).toBe(-700 + 900 - 300);
  });

  it('is exact for classic float traps', () => {
    const list = Array.from({ length: 10 }, () => tx({ amountPaise: 10 })); // 10 x ₹0.10
    expect(computeTotals(list, 0).debitTotal).toBe(100);
  });

  it('rejects totals beyond the safe integer range', () => {
    const list = [tx({ amountPaise: Number.MAX_SAFE_INTEGER }), tx({ amountPaise: 5 })];
    expect(() => computeTotals(list, 0)).toThrow(TotalsOverflowError);
  });
});

describe('sorting', () => {
  it('orders by date then creation time, newest first', () => {
    const a = tx({ transactionDate: '2026-12-02', createdAt: '2026-12-02T01:00:00.000Z' });
    const b = tx({ transactionDate: '2026-12-02', createdAt: '2026-12-02T02:00:00.000Z' });
    const c = tx({ transactionDate: '2026-12-03', createdAt: '2026-12-01T00:00:00.000Z' });
    expect(sortTransactions([a, b, c]).map((t) => t.id)).toEqual([c.id, b.id, a.id]);
  });
});

describe('money', () => {
  it('formats with Indian grouping and true minus', () => {
    expect(formatInr(1250000)).toBe('₹12,500.00');
    expect(formatInr(12345678900)).toBe('₹12,34,56,789.00');
    expect(formatInr(-125000)).toBe('−₹1,250.00');
    expect(formatInr(500000, { plus: true })).toBe('+₹5,000.00');
    expect(formatInr(5)).toBe('₹0.05');
    expect(formatInr(0, { plus: true })).toBe('₹0.00');
  });

  it('parses user input to paise', () => {
    expect(parseRupees('250')).toEqual({ ok: true, paise: 25000 });
    expect(parseRupees('₹1,250.5')).toEqual({ ok: true, paise: 125050 });
    expect(parseRupees('0.07')).toEqual({ ok: true, paise: 7 });
    expect(parseRupees('.5')).toEqual({ ok: true, paise: 50 });
    expect(parseRupees('1.005').ok).toBe(false);
    expect(parseRupees('abc').ok).toBe(false);
    expect(parseRupees('').ok).toBe(false);
    expect(parseRupees('0').ok).toBe(false);
    expect(parseRupees('-5').ok).toBe(false);
    expect(parseRupees('99999999999999999999').ok).toBe(false);
    expect(parseRupees('1e5').ok).toBe(false);
  });

  it('allows signed and zero values for the opening balance', () => {
    const o = { allowNegative: true, allowZero: true };
    expect(parseRupees('-1,250.25', o)).toEqual({ ok: true, paise: -125025 });
    expect(parseRupees('−100', o)).toEqual({ ok: true, paise: -10000 });
    expect(parseRupees('0', o)).toEqual({ ok: true, paise: 0 });
  });

  it('writes plain decimals for exports', () => {
    expect(paiseToDecimal(1250050)).toBe('12500.50');
    expect(paiseToDecimal(-5)).toBe('-0.05');
  });
});

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isValidCalendarDate('2026-02-28')).toBe(true);
    expect(isValidCalendarDate('2026-02-30')).toBe(false);
    expect(isValidCalendarDate('2026-2-3')).toBe(false);
  });
  it('uses local calendar fields', () => {
    expect(todayLocal(new Date(2026, 11, 4, 23, 59))).toBe('2026-12-04');
    expect(monthKey('2026-12-04')).toBe('2026-12');
  });
});
