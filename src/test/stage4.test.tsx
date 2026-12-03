import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { escapeCsvField, neutralizeFormula, toCsv, UTF8_BOM } from '../lib/csv';
import { todayLocal } from '../lib/dates';
import { buildExportRows, exportFilename } from '../lib/exportData';
import { createMemoryRepository } from '../lib/repository';
import { buildWorkbook, INR_FORMAT, INR_NEGATIVE_FORMAT } from '../lib/xlsx';
import { makeTx, renderApp } from './helpers';

const parseCsv = (text: string): string[][] => {
  // minimal RFC 4180 parser used only to prove round-tripping
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && src[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else field += ch;
  }
  return rows;
};

const sample = () => [
  makeTx({ id: 'id-1', title: 'Lunch, "special" thali', counterparty: 'Canteen\nBlock B', amountPaise: 12050, direction: 'TO', category: 'food', transactionDate: '2026-12-02' }),
  makeTx({ id: 'id-2', title: 'Allowance', counterparty: 'Parent', amountPaise: 500000, direction: 'FROM', category: 'miscellaneous', transactionDate: '2026-12-03' }),
  makeTx({ id: 'id-3', title: '=HYPERLINK("http://evil.example","click")', counterparty: '@SUM(1+1)', amountPaise: 100, direction: 'TO', category: 'travel', transactionDate: '2026-11-30' }),
  makeTx({ id: 'id-4', title: 'चाय ☕', counterparty: 'दुकान', amountPaise: 1000000000, direction: 'FROM', category: 'food', transactionDate: '2026-11-01' }),
];

describe('Stage 4: CSV', () => {
  it('has the exact header, one row per transaction, newest first, and a UTF-8 BOM', () => {
    const csv = toCsv(sample());
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const rows = parseCsv(csv);
    expect(rows[0]).toEqual(['Index No.', 'Transaction ID', 'Transaction Date', 'Transaction Title', 'Amount (INR)', 'Direction', 'Counterparty', 'Category', 'Signed Amount (INR)']);
    expect(rows.slice(1).map((r) => r[1])).toEqual(['id-2', 'id-1', 'id-3', 'id-4']);
    expect(rows.slice(1).map((r) => r[0])).toEqual(['1', '2', '3', '4']);
  });

  it('writes plain numeric amounts, positive magnitude and signed value', () => {
    const rows = parseCsv(toCsv(sample())).slice(1);
    const byId = Object.fromEntries(rows.map((r) => [r[1], r]));
    expect(byId['id-1']!.slice(4, 6)).toEqual(['120.50', 'TO']);
    expect(byId['id-1']![8]).toBe('-120.50');
    expect(byId['id-2']![8]).toBe('5000.00');
    expect(byId['id-4']![4]).toBe('10000000.00'); // no grouping commas
    for (const r of rows) {
      expect(r[4]).toMatch(/^\d+\.\d{2}$/);
      expect(r[8]).toMatch(/^-?\d+\.\d{2}$/);
    }
  });

  it('escapes commas, quotes and line breaks so fields round-trip exactly', () => {
    const rows = parseCsv(toCsv(sample())).slice(1);
    const lunch = rows.find((r) => r[1] === 'id-1')!;
    expect(lunch[3]).toBe('Lunch, "special" thali');
    expect(lunch[6]).toBe('Canteen\nBlock B');
    expect(rows.every((r) => r.length === 9)).toBe(true);
    expect(escapeCsvField('plain')).toBe('plain');
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
  });

  it('keeps emoji and Indian-language text intact', () => {
    const rows = parseCsv(toCsv(sample())).slice(1);
    const tea = rows.find((r) => r[1] === 'id-4')!;
    expect(tea[3]).toBe('चाय ☕');
    expect(tea[6]).toBe('दुकान');
    expect(rows.find((r) => r[1] === 'id-2')![7]).toBe('🎒 Miscellaneous');
  });

  it('neutralises spreadsheet formula injection in user-entered text only', () => {
    const rows = parseCsv(toCsv(sample())).slice(1);
    const evil = rows.find((r) => r[1] === 'id-3')!;
    expect(evil[3]).toBe(`'=HYPERLINK("http://evil.example","click")`);
    expect(evil[6]).toBe("'@SUM(1+1)");
    expect(evil[8]).toBe('-1.00'); // genuine negative number is untouched
    for (const bad of ['=1+1', '+1', '-1', '@x', '\t=1', ' =1', '\r=1', '  +cmd']) {
      expect(neutralizeFormula(bad)).toBe(`'${bad}`);
    }
    for (const fine of ['Lunch', '1 plate', 'a=b', '', 'x-y']) expect(neutralizeFormula(fine)).toBe(fine);
  });

  it('produces a valid header-only file with no transactions', () => {
    const csv = toCsv([]);
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveLength(9);
  });

  it('includes ALL transactions regardless of the current month', () => {
    expect(buildExportRows(sample())).toHaveLength(4);
  });

  it('names files ledgerx-transactions-YYYY-MM-DD.ext', () => {
    expect(exportFilename('csv', '2026-12-04')).toBe('ledgerx-transactions-2026-12-04.csv');
    expect(exportFilename('xlsx', '2026-12-04')).toBe('ledgerx-transactions-2026-12-04.xlsx');
  });
});

describe('Stage 4: Excel', () => {
  async function load(buffer: ArrayBuffer) {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    return wb;
  }
  const month = todayLocal().slice(0, 7);

  it('is a genuine OOXML workbook with Transactions and Summary sheets', async () => {
    const buffer = await buildWorkbook(sample(), { openingBalancePaise: 0 }, month);
    const zip = await JSZip.loadAsync(buffer);
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']));
    const wb = await load(buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Transactions', 'Summary']);
  });

  it('keeps amounts numeric and user text as text (never as formulas)', async () => {
    const wb = await load(await buildWorkbook(sample(), { openingBalancePaise: 0 }, month));
    const ws = wb.getWorksheet('Transactions')!;
    expect(ws.getRow(1).values).toEqual([undefined, 'Index No.', 'Transaction ID', 'Transaction Date', 'Transaction Title', 'Amount (INR)', 'Direction', 'Counterparty', 'Category', 'Signed Amount (INR)']);
    expect(ws.rowCount).toBe(5);

    const row = (id: string) => {
      for (let r = 2; r <= ws.rowCount; r++) if (ws.getRow(r).getCell(2).value === id) return ws.getRow(r);
      throw new Error(`row ${id} missing`);
    };
    const lunch = row('id-1');
    expect(lunch.getCell(5).value).toBe(120.5);
    expect(typeof lunch.getCell(5).value).toBe('number');
    expect(lunch.getCell(9).value).toBe(-120.5);
    expect(lunch.getCell(4).value).toBe('Lunch, "special" thali');
    expect(lunch.getCell(7).value).toBe('Canteen\nBlock B');
    expect(lunch.getCell(3).value).toBe('2026-12-02');
    expect(row('id-4').getCell(5).value).toBe(10000000);
    expect(row('id-4').getCell(4).value).toBe('चाय ☕');

    const evil = row('id-3');
    expect(evil.getCell(4).value).toBe('=HYPERLINK("http://evil.example","click")'); // plain string...
    expect(typeof evil.getCell(4).value).toBe('string'); // ...not { formula }
    expect(evil.getCell(7).value).toBe('@SUM(1+1)');
  });

  it('applies INR number formats, header styling, widths and a frozen header', async () => {
    const buffer = await buildWorkbook(sample(), { openingBalancePaise: 0 }, month);
    // Check the bytes Excel will actually read: exceljs's own reader unescapes the backslashes on load.
    const styles = await (await JSZip.loadAsync(buffer)).file('xl/styles.xml')!.async('string');
    const xmlEscape = (f: string) => f.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    expect(styles).toContain(`formatCode="${xmlEscape(INR_FORMAT)}"`);
    expect(styles).toContain(`formatCode="${xmlEscape(INR_NEGATIVE_FORMAT)}"`);
    expect(INR_FORMAT).toContain('\,'); // lakh/crore separators are escaped literals

    const wb = await load(buffer);
    const ws = wb.getWorksheet('Transactions')!;
    expect(ws.getCell('A1').font?.bold).toBe(true);
    expect(ws.getColumn(2).width).toBeGreaterThan(30);
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    const positive = ws.getRow(2).getCell(5);
    expect(positive.numFmt).toContain('₹');
    expect(positive.numFmt).not.toBe(INR_NEGATIVE_FORMAT);
    const negativeSigned = ws.getRow(3).getCell(9);
    expect(negativeSigned.value).toBeLessThan(0);
    expect(negativeSigned.numFmt).toBe(INR_NEGATIVE_FORMAT);
  });

  it('Summary holds opening balance, credits, debits, balance and this month’s category spending', async () => {
    const now = todayLocal();
    const txs = [
      makeTx({ direction: 'FROM', amountPaise: 500000, transactionDate: now }),
      makeTx({ direction: 'TO', amountPaise: 20000, category: 'food', transactionDate: now }),
      makeTx({ direction: 'TO', amountPaise: 30000, category: 'travel', transactionDate: now }),
      makeTx({ direction: 'TO', amountPaise: 99900, category: 'food', transactionDate: '2020-01-01' }),
    ];
    const wb = await load(await buildWorkbook(txs, { openingBalancePaise: 100000 }, month));
    const sum = wb.getWorksheet('Summary')!;
    const table = new Map<string, unknown>();
    sum.eachRow((r) => table.set(String(r.getCell(1).value), r.getCell(2).value));
    expect(table.get('Opening balance')).toBe(1000);
    expect(table.get('Total credits (FROM)')).toBe(5000);
    expect(table.get('Total debits (TO)')).toBe(1499); // 200 + 300 + 999
    expect(table.get('Current balance')).toBe(1000 + 5000 - 1499);
    expect(table.get('🍔 Food')).toBe(200); // previous-month food debit excluded
    expect(table.get('🚌 Travel')).toBe(300);
    expect(table.get('🎒 Miscellaneous')).toBe(0);
    expect([...table.keys()].some((k) => k.startsWith('Spending in '))).toBe(true);
  });

  it('exports an empty workbook cleanly', async () => {
    const wb = await load(await buildWorkbook([], { openingBalancePaise: 0 }, month));
    expect(wb.getWorksheet('Transactions')!.rowCount).toBe(1);
    expect(wb.getWorksheet('Summary')).toBeDefined();
  });
});

describe('Stage 4: Export button in the app', () => {
  let saved: { blob: Blob; name: string }[];
  beforeEach(() => {
    saved = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      saved.push({ blob: b, name: '' });
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved[saved.length - 1]!.name = this.download;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const readBlob = (b: Blob) =>
    new Promise<string>((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.readAsText(b);
    });

  async function ready() {
    await waitFor(() => expect(screen.getByRole('button', { name: /export/i })).toBeEnabled());
  }

  it('offers Download CSV and Download Excel (.xlsx) and closes with Escape, returning focus', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();
    const trigger = screen.getByRole('button', { name: /export/i });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const panel = screen.getByRole('group', { name: /export options/i });
    expect(within(panel).getByRole('button', { name: /download csv/i })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: /download excel \(\.xlsx\)/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: /export options/i })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('downloads a CSV with every saved transaction and the dated file name', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: sample() }));
    await ready();
    await user.click(screen.getByRole('button', { name: /export/i }));
    await user.click(screen.getByRole('button', { name: /download csv/i }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe(`ledgerx-transactions-${todayLocal()}.csv`);
    expect(saved[0]!.blob.type).toContain('text/csv');
    const rows = parseCsv(await readBlob(saved[0]!.blob));
    expect(rows).toHaveLength(5);
    expect(await screen.findByText(/downloaded ledgerx-transactions-/i)).toBeInTheDocument();
  });

  it('downloads an .xlsx file', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: sample() }));
    await ready();
    await user.click(screen.getByRole('button', { name: /export/i }));
    await user.click(screen.getByRole('button', { name: /download excel/i }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 5000 });
    expect(saved[0]!.name).toBe(`ledgerx-transactions-${todayLocal()}.xlsx`);
    expect(saved[0]!.blob.type).toContain('spreadsheetml.sheet');
    expect(saved[0]!.blob.size).toBeGreaterThan(1000);
  });

  it('works with no transactions (header-only CSV)', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByRole('button', { name: /export/i }));
    await user.click(screen.getByRole('button', { name: /download csv/i }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(parseCsv(await readBlob(saved[0]!.blob))).toHaveLength(1);
  });

  it('shows a retryable error if generation fails, then succeeds on retry', async () => {
    const user = userEvent.setup();
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp(createMemoryRepository({ transactions: sample() }));
    await ready();
    let fail = true;
    URL.createObjectURL = vi.fn((b: Blob) => {
      if (fail) throw new Error('disk full');
      saved.push({ blob: b, name: '' });
      return 'blob:test';
    });
    await user.click(screen.getByRole('button', { name: /export/i }));
    await user.click(screen.getByRole('button', { name: /download csv/i }));
    const alert = (await screen.findByText(/csv export failed/i)).closest('[role="alert"]') as HTMLElement;
    expect(alert).toBeInTheDocument();
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText(/csv export failed/i)).toBeNull());
    consoleErr.mockRestore();
  });
});
