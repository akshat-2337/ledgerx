import { buildExportRows, exportHeaders } from './exportData';
import { paiseToDecimal } from './money';
import type { CategoryDef, Currency, Transaction } from '../types';

/** UTF-8 byte-order mark: makes Excel read emoji and Indian-language text correctly. */
export const UTF8_BOM = '﻿';

/**
 * Spreadsheet formula injection guard (OWASP): a text cell that starts with = + - @ (or a
 * tab/CR, or any of those after leading whitespace) could be executed as a formula by Excel,
 * Sheets or LibreOffice. Prefixing a single quote forces it to be read as text.
 */
export function neutralizeFormula(text: string): string {
  return /^[\s]*[=+\-@]|^[\t\r]/.test(text) ? `'${text}` : text;
}

/** RFC 4180 quoting: wrap in quotes when the field has a comma, quote or line break. */
export function escapeCsvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

const line = (fields: string[]) => fields.map(escapeCsvField).join(',');

export function toCsv(
  transactions: readonly Transaction[],
  currency: Currency = 'INR',
  categories?: readonly CategoryDef[],
): string {
  const rows = buildExportRows(transactions, categories).map((r) =>
    line([
      String(r.index),
      r.id,
      r.date,
      neutralizeFormula(r.title),
      paiseToDecimal(r.amountPaise), // plain numeric: no symbol, no grouping commas
      r.direction,
      neutralizeFormula(r.counterparty),
      r.category,
      paiseToDecimal(r.signedPaise), // negative numbers stay real numbers, so never neutralized
    ]),
  );
  // Header-only output is a valid file when there are no transactions.
  return UTF8_BOM + [line([...exportHeaders(currency)]), ...rows].join('\r\n') + '\r\n';
}
