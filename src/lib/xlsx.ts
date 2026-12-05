import { computeTotals, monthlyCategorySpending } from './calc';
import { formatMonthLabel } from './dates';
import { buildExportRows, exportHeaders } from './exportData';
import { categoryText, defaultCategories } from './categories';
import type { Currency, Settings, Transaction } from '../types';

/** Non-negative INR with lakh/crore grouping (a well-known Excel conditional format). */
export const INR_FORMAT = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';
/** Negative INR, shown in red with an explicit minus sign. */
export const INR_NEGATIVE_FORMAT = '-"₹"#,##0.00;[Red]-"₹"#,##0.00';

const USD_FORMAT = '"$"#,##0.00';
const USD_NEGATIVE_FORMAT = '-"$"#,##0.00;[Red]-"$"#,##0.00';

function moneyFormat(currency: Currency, paise: number): string {
  if (currency === 'USD') return paise < 0 ? USD_NEGATIVE_FORMAT : USD_FORMAT;
  return paise < 0 ? INR_NEGATIVE_FORMAT : INR_FORMAT;
}
const rupees = (paise: number) => paise / 100;

/**
 * Builds a genuine .xlsx workbook. exceljs is loaded on demand so it never weighs on first paint.
 * Strings are written as plain string cells, so user text such as "=1+1" can never run as a formula.
 */
export async function buildWorkbook(
  transactions: readonly Transaction[],
  settings: Pick<Settings, 'openingBalancePaise'> & Partial<Pick<Settings, 'currency' | 'categories'>>,
  month: string,
  now: Date = new Date(),
): Promise<ArrayBuffer> {
  const currency: Currency = settings.currency ?? 'INR';
  const inrFormat = (paise: number) => moneyFormat(currency, paise);
  const EXPORT_HEADERS = exportHeaders(currency);
  const { default: ExcelJS } = await import('exceljs');
  const totals = computeTotals(transactions, settings.openingBalancePaise); // throws on overflow
  const categories = settings.categories ?? defaultCategories();
  const spending = monthlyCategorySpending(transactions, month, categories.map((c) => c.id));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'LedgerX';
  wb.created = now;

  // ── Transactions ──
  const ws = wb.addWorksheet('Transactions', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: EXPORT_HEADERS[0], key: 'index', width: 11 },
    { header: EXPORT_HEADERS[1], key: 'id', width: 38 },
    { header: EXPORT_HEADERS[2], key: 'date', width: 17 },
    { header: EXPORT_HEADERS[3], key: 'title', width: 36 },
    { header: EXPORT_HEADERS[4], key: 'amount', width: 18 },
    { header: EXPORT_HEADERS[5], key: 'direction', width: 12 },
    { header: EXPORT_HEADERS[6], key: 'counterparty', width: 28 },
    { header: EXPORT_HEADERS[7], key: 'category', width: 20 },
    { header: EXPORT_HEADERS[8], key: 'signed', width: 22 },
  ];
  styleHeader(ws.getRow(1));

  const rows = buildExportRows(transactions, categories);
  rows.forEach((r, i) => {
    const row = ws.getRow(i + 2);
    row.getCell('index').value = r.index;
    row.getCell('id').value = r.id;
    row.getCell('date').value = r.date; // calendar date kept as text: no timezone can shift it
    row.getCell('title').value = r.title;
    row.getCell('amount').value = rupees(r.amountPaise);
    row.getCell('amount').numFmt = inrFormat(r.amountPaise);
    row.getCell('direction').value = r.direction;
    row.getCell('counterparty').value = r.counterparty;
    row.getCell('category').value = r.category;
    row.getCell('signed').value = rupees(r.signedPaise);
    row.getCell('signed').numFmt = inrFormat(r.signedPaise);
    for (const key of ['id', 'date', 'title', 'counterparty', 'category'] as const) {
      const cell = row.getCell(key);
      cell.numFmt = '@'; // text
      cell.alignment = { vertical: 'top', wrapText: key === 'title' || key === 'counterparty' };
    }
    row.getCell('index').alignment = { vertical: 'top', horizontal: 'center' };
    row.getCell('direction').alignment = { vertical: 'top', horizontal: 'center' };
    row.getCell('amount').alignment = { vertical: 'top' };
    row.getCell('signed').alignment = { vertical: 'top' };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: EXPORT_HEADERS.length } };

  // ── Summary ──
  const sum = wb.addWorksheet('Summary');
  sum.columns = [
    { header: 'Item', key: 'label', width: 34 },
    { header: `Amount (${currency})`, key: 'value', width: 22 },
  ];
  styleHeader(sum.getRow(1));
  const addLine = (label: string, paise: number, bold = false) => {
    const row = sum.addRow({ label, value: rupees(paise) });
    row.getCell('value').numFmt = inrFormat(paise);
    row.getCell('label').font = { bold };
    row.getCell('value').font = { bold };
  };
  addLine('Opening balance', settings.openingBalancePaise);
  addLine('Total credits (FROM)', totals.creditTotal);
  addLine('Total debits (TO)', totals.debitTotal);
  addLine('Current balance', totals.balance, true);
  sum.addRow([]);
  const heading = sum.addRow([`Spending in ${formatMonthLabel(month)}`]);
  heading.getCell(1).font = { bold: true };
  for (const c of categories) addLine(categoryText(c), spending[c.id] ?? 0);

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

function styleHeader(row: import('exceljs').Row) {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B1B1F' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  });
}
