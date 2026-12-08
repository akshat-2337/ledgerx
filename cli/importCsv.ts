/**
 * Reads the CSV that LedgerX (web or CLI) exports, so data can move from the browser to the terminal.
 * Header: Index No., Transaction ID, Transaction Date, Transaction Title, Amount (XXX), Direction,
 * Counterparty, Category, Signed Amount (XXX).
 */
import { isValidCalendarDate } from '../src/lib/dates.ts';
import { parseRupees } from '../src/lib/money.ts';
import { CATEGORY_COLORS, MAX_CATEGORIES, type CategoryDef, type Currency, type Transaction } from '../src/types.ts';
import { newCategoryId } from './store.ts';

/** RFC 4180 parser: quoted fields, doubled quotes, CRLF or LF line ends. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const rowsOut: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rowsOut.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rowsOut.push(row);
  }
  return rowsOut.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Undo the export's formula guard: a leading ' was added to text starting with = + - @. */
const unguard = (s: string) => (/^'[\s]*[=+\-@\t\r]/.test(s) ? s.slice(1) : s);
/** "🍔 Food" → "Food". */
const stripEmoji = (s: string) => s.replace(/^[\p{Extended_Pictographic}️‍\s]+/u, '').trim();

export interface ImportResult {
  transactions: Transaction[];
  categories: CategoryDef[];
  added: number;
  skippedDuplicates: number;
  errors: string[];
  fileCurrency: Currency | null;
}

export function importCsv(
  text: string,
  existing: readonly Transaction[],
  categories: readonly CategoryDef[],
  now = new Date(),
): ImportResult {
  const table = parseCsv(text);
  const header = table[0]?.map((h) => h.trim()) ?? [];
  const col = (name: string) => header.findIndex((h) => h.toLowerCase().startsWith(name.toLowerCase()));
  const idx = {
    id: col('Transaction ID'),
    date: col('Transaction Date'),
    title: col('Transaction Title'),
    amount: col('Amount ('),
    direction: col('Direction'),
    counterparty: col('Counterparty'),
    category: col('Category'),
  };
  const result: ImportResult = { transactions: [...existing], categories: [...categories], added: 0, skippedDuplicates: 0, errors: [], fileCurrency: null };
  const missing = Object.entries(idx).filter(([k, v]) => v < 0 && k !== 'id');
  if (missing.length > 0) {
    result.errors.push(`This is not a LedgerX CSV export (missing ${missing.map(([k]) => k).join(', ')}).`);
    return result;
  }
  const cur = /\((INR|USD)\)/.exec(header[idx.amount] ?? '');
  result.fileCurrency = (cur?.[1] as Currency | undefined) ?? null;

  const ids = new Set(existing.map((t) => t.id));
  const stamp = now.toISOString();

  const categoryFor = (raw: string): string => {
    const label = stripEmoji(raw) || 'Miscellaneous';
    const found = result.categories.find((c) => c.label.toLowerCase() === label.toLowerCase());
    if (found) return found.id;
    if (label.toLowerCase() === 'uncategorised') return 'uncategorised';
    if (result.categories.length >= MAX_CATEGORIES) return 'uncategorised';
    const made: CategoryDef = { id: newCategoryId(), label: label.slice(0, 24), color: CATEGORY_COLORS[result.categories.length % CATEGORY_COLORS.length]! };
    result.categories.push(made);
    return made.id;
  };

  table.slice(1).forEach((r, n) => {
    const line = n + 2;
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const id = get(idx.id);
    if (id && ids.has(id)) {
      result.skippedDuplicates++;
      return;
    }
    const date = get(idx.date);
    const amount = parseRupees(get(idx.amount));
    const direction = get(idx.direction).toUpperCase();
    const title = unguard(get(idx.title));
    const counterparty = unguard(get(idx.counterparty));
    if (!isValidCalendarDate(date)) return void result.errors.push(`Line ${line}: invalid date "${date}".`);
    if (!amount.ok) return void result.errors.push(`Line ${line}: ${amount.error}`);
    if (direction !== 'TO' && direction !== 'FROM') return void result.errors.push(`Line ${line}: direction must be TO or FROM.`);
    if (!title) return void result.errors.push(`Line ${line}: missing title.`);
    const tx: Transaction = {
      id: id || `imp-${stamp}-${line}`,
      title: title.slice(0, 100),
      amountPaise: amount.paise,
      direction,
      counterparty: (counterparty || '—').slice(0, 100),
      category: categoryFor(get(idx.category)),
      transactionDate: date,
      createdAt: stamp,
      updatedAt: stamp,
    };
    ids.add(tx.id);
    result.transactions.push(tx);
    result.added++;
  });
  return result;
}
