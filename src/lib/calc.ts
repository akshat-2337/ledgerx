import type { Category, Transaction } from '../types';
import { monthKey } from './dates';

export type BalanceState = 'positive' | 'zero' | 'negative';

export class TotalsOverflowError extends RangeError {
  constructor() {
    super('Totals exceed the largest amount LedgerX can track safely.');
    this.name = 'TotalsOverflowError';
  }
}

function safe(n: number): number {
  if (!Number.isSafeInteger(n)) throw new TotalsOverflowError();
  return n;
}

export interface Totals {
  creditTotal: number;
  debitTotal: number;
  balance: number;
}

/** Derived from the records every time; there is no stored balance to drift. */
export function computeTotals(transactions: readonly Transaction[], openingBalancePaise: number): Totals {
  let creditTotal = 0;
  let debitTotal = 0;
  for (const t of transactions) {
    if (t.direction === 'FROM') creditTotal = safe(creditTotal + t.amountPaise);
    else debitTotal = safe(debitTotal + t.amountPaise);
  }
  const balance = safe(safe(openingBalancePaise + creditTotal) - debitTotal);
  return { creditTotal, debitTotal, balance };
}

/**
 * Only TO (outgoing) transactions in the given YYYY-MM month count as spending.
 * Every id in `categoryIds` is present (0 when unused); other ids appear only if spent on.
 */
export function monthlyCategorySpending(
  transactions: readonly Transaction[],
  month: string,
  categoryIds: readonly Category[] = ['food', 'travel', 'miscellaneous'],
): Record<Category, number> {
  const out: Record<Category, number> = Object.fromEntries(categoryIds.map((c) => [c, 0]));
  for (const t of transactions) {
    if (t.direction === 'TO' && monthKey(t.transactionDate) === month) {
      out[t.category] = safe((out[t.category] ?? 0) + t.amountPaise);
    }
  }
  return out;
}

export function balanceState(balancePaise: number): BalanceState {
  if (balancePaise > 0) return 'positive';
  if (balancePaise < 0) return 'negative';
  return 'zero';
}

export function signedAmount(t: Pick<Transaction, 'amountPaise' | 'direction'>): number {
  return t.direction === 'TO' ? -t.amountPaise : t.amountPaise;
}

/** Newest first: transaction date, then creation time, then id for a stable order. */
export function sortTransactions(transactions: readonly Transaction[]): Transaction[] {
  return [...transactions].sort(
    (a, b) =>
      b.transactionDate.localeCompare(a.transactionDate) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
}
