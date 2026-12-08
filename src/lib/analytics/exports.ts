import { sortTransactions } from '../calc';
import { escapeCsvField, neutralizeFormula, UTF8_BOM } from '../csv';
import { paiseToDecimal } from '../money';
import type { Currency, Transaction } from '../../types';
import type { AnalyticsResult, ChangeInfo, MoneyRatio } from './types';

const line = (fields: string[]) => fields.map(escapeCsvField).join(',');
const text = (s: string) => neutralizeFormula(s);
const csv = (rows: string[][]) => UTF8_BOM + rows.map(line).join('\r\n') + '\r\n';

function rangePart(result: AnalyticsResult): string {
  return result.range ? `${result.range.start}-to-${result.range.end}` : 'no-range';
}

export function purchasesFilename(result: AnalyticsResult): string {
  return `ledgerx-analytics-purchases-${rangePart(result)}.csv`;
}

export function summaryFilename(result: AnalyticsResult): string {
  return `ledgerx-analytics-summary-${rangePart(result)}.csv`;
}

/** Labels of the selected categories, in the app's order; "All categories" when unfiltered. */
export function categoryScopeText(result: AnalyticsResult): string {
  if (!result.filtered) return 'All categories';
  if (result.selectedKeys.length === 0) return 'No categories selected';
  const labels = new Map(result.categoryOptions.map((o) => [o.key, o.label]));
  return result.selectedKeys.map((k) => labels.get(k) ?? k).join('; ');
}

/**
 * Every outgoing record in the global date/category scope (drill-down is ignored), newest first,
 * with current category labels. Amounts are plain decimal strings in the account currency.
 */
export function filteredPurchasesCsv(result: AnalyticsResult, transactions: readonly Transaction[], currency: Currency): string {
  const header = ['Transaction Date', 'Transaction Title', 'Counterparty', 'Category', `Amount (${currency})`, 'Transaction ID'];
  const a = result.analysis;
  if (!a) return csv([header]);
  const keyOf = new Map<string, string>();
  a.scope.ids.forEach((id, i) => {
    if (a.scope.direction[i] === 'TO') keyOf.set(id, a.scope.category[i]!);
  });
  const labels = new Map(result.categoryOptions.map((o) => [o.key, o.label]));
  const rows = sortTransactions(transactions.filter((t) => keyOf.has(t.id))).map((t) => [
    t.transactionDate,
    text(t.title),
    text(t.counterparty),
    text(labels.get(keyOf.get(t.id)!) ?? 'Uncategorised'),
    paiseToDecimal(t.amountPaise),
    t.id,
  ]);
  return csv([header, ...rows]);
}

const ratioText = (r: MoneyRatio | null) => (r ? paiseToDecimal(r.rounded) : '');
const pctText = (p: number | null | undefined) => (p === null || p === undefined ? '' : String(p));

function changeText(c: ChangeInfo | undefined): string {
  if (!c) return '';
  switch (c.status) {
    case 'no-previous-records':
      return 'No previous records';
    case 'no-previous-spending':
      return 'No previous spending';
    case 'no-change':
      return 'No change';
    default:
      return `${c.status === 'increase' ? '+' : '-'}${Math.abs(c.changePct ?? 0)}%`;
  }
}

/** Scope, the six headline metrics and the category breakdown, exactly as shown on the page. */
export function analyticsSummaryCsv(result: AnalyticsResult, currency: Currency): string {
  const a = result.analysis;
  const rows: string[][] = [['Field', 'Value']];
  rows.push(['Date range', result.range ? `${result.range.start} to ${result.range.end}` : 'No records']);
  rows.push(['Days', result.range ? String(result.range.days) : '']);
  rows.push(['Categories', text(categoryScopeText(result))]);
  const cmp = a?.comparison;
  rows.push(['Comparison range', cmp?.enabled ? `${cmp.start} to ${cmp.end}` : 'Off']);
  rows.push(['Currency', currency]);
  if (a) {
    const s = a.summary;
    rows.push([`Total spent (${currency})`, paiseToDecimal(s.spent)]);
    rows.push([`Money received (${currency})`, paiseToDecimal(s.received)]);
    rows.push([`Net cash flow (${currency})`, paiseToDecimal(s.net)]);
    rows.push(['Purchases', String(s.purchaseCount)]);
    rows.push([`Average purchase (${currency})`, ratioText(s.averagePurchase)]);
    rows.push([`Average daily spend (${currency})`, ratioText(s.averageDaily)]);
    if (cmp?.enabled) {
      rows.push([`Previous period spent (${currency})`, paiseToDecimal(cmp.previousSpent)]);
      rows.push(['Spending change', changeText(cmp)]);
    }
    rows.push([]);
    const head = ['Category', `Spent (${currency})`, 'Share (%)', 'Purchases', `Average purchase (${currency})`];
    if (cmp?.enabled) head.push(`Previous spent (${currency})`, 'Change');
    rows.push(head);
    for (const c of a.categories) {
      const r = [text(c.label), paiseToDecimal(c.spent), pctText(c.sharePct), String(c.count), ratioText(c.averagePurchase)];
      if (cmp?.enabled) r.push(paiseToDecimal(c.previousSpent ?? 0), changeText(c.change));
      rows.push(r);
    }
    rows.push(['Total', paiseToDecimal(s.spent), s.spent > 0 ? '100' : '', String(s.purchaseCount), ratioText(s.averagePurchase)]);
  }
  return csv(rows);
}
