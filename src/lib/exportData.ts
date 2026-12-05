import { sortTransactions, signedAmount } from './calc';
import { paiseToDecimal } from './money';
import { categoryInfo, categoryText, defaultCategories } from './categories';
import type { CategoryDef, Currency, Transaction } from '../types';

export function exportHeaders(currency: Currency = 'INR') {
  return [
    'Index No.',
    'Transaction ID',
    'Transaction Date',
    'Transaction Title',
    `Amount (${currency})`,
    'Direction',
    'Counterparty',
    'Category',
    `Signed Amount (${currency})`,
  ] as const;
}

export const EXPORT_HEADERS = [
  'Index No.',
  'Transaction ID',
  'Transaction Date',
  'Transaction Title',
  'Amount (INR)',
  'Direction',
  'Counterparty',
  'Category',
  'Signed Amount (INR)',
] as const;

export interface ExportRow {
  index: number;
  id: string;
  date: string;
  title: string;
  amountPaise: number;
  direction: 'TO' | 'FROM';
  counterparty: string;
  category: string;
  signedPaise: number;
}

/** Every transaction (never just the visible ones), in the same newest-first order as the table. */
export function buildExportRows(
  transactions: readonly Transaction[],
  categories: readonly CategoryDef[] = defaultCategories(),
): ExportRow[] {
  return sortTransactions(transactions).map((t, i) => ({
    index: i + 1,
    id: t.id,
    date: t.transactionDate,
    title: t.title,
    amountPaise: t.amountPaise,
    direction: t.direction,
    counterparty: t.counterparty,
    category: categoryText(categoryInfo(categories, t.category)),
    signedPaise: signedAmount(t),
  }));
}

export function exportFilename(extension: 'csv' | 'xlsx', today: string): string {
  return `ledgerx-transactions-${today}.${extension}`;
}

export { paiseToDecimal };
