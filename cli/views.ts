/** Pure renderers: each returns lines of (coloured) text. */
import { balanceState, computeTotals, signedAmount, sortTransactions } from '../src/lib/calc.ts';
import { categoryInfo } from '../src/lib/categories.ts';
import { formatDisplayDate, formatMonthLabel, monthKey } from '../src/lib/dates.ts';
import { formatMoney } from '../src/lib/money.ts';
import type { CategoryDef, Currency, Transaction } from '../src/types.ts';
import { bar, box, color, cols, padEnd, padStart, sparkline, truncate, width } from './term.ts';
import type { Ledger } from './store.ts';

const LOGO = [
  '┬  ┌─┐┌┬┐┌─┐┌─┐┬─┐─┐ ┬',
  '│  ├┤  │││ ┬├┤ ├┬┘┌┴┬┘',
  '┴─┘└─┘─┴┘└─┘└─┘┴└─┴ └─',
];

/** The logo with a left-to-right gold → coral → violet gradient. */
export function logo(): string[] {
  const stops = [
    [255, 196, 0],
    [255, 112, 67],
    [167, 112, 255],
  ] as const;
  return LOGO.map((line) => {
    const chars = Array.from(line);
    return chars
      .map((ch, i) => {
        const t = i / (chars.length - 1);
        const seg = t < 0.5 ? 0 : 1;
        const lt = t < 0.5 ? t * 2 : (t - 0.5) * 2;
        const a = stops[seg]!;
        const b = stops[seg + 1]!;
        const mix = (k: 0 | 1 | 2) => Math.round(a[k] + (b[k] - a[k]) * lt);
        return color.rgb(mix(0), mix(1), mix(2), ch);
      })
      .join('');
  });
}

export function header(ledger: Ledger, subtitle?: string): string[] {
  const [l1, l2, l3] = logo();
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return [
    '',
    `  ${l1}   ${color.bold(`Hi, ${ledger.settings.displayName}`)}`,
    `  ${l2}   ${color.gray(today)}`,
    `  ${l3}   ${subtitle ? color.yellow(subtitle) : color.gray('your money, in your terminal')}`,
    '',
  ];
}

export const money = (paise: number, currency: Currency, plus = false) => formatMoney(paise, currency, { plus });

export function signedMoney(t: Transaction, currency: Currency): string {
  const s = signedAmount(t);
  return s < 0 ? color.red(money(s, currency)) : color.green(money(s, currency, true));
}

export const dot = (c: Pick<CategoryDef, 'color'>) => color.hex(c.color, '●');

/** One transaction as a fixed-width table row. */
export function txRow(t: Transaction, categories: readonly CategoryDef[], currency: Currency, total = cols() - 8): string {
  const cat = categoryInfo(categories, t.category);
  const amountW = 15;
  const dateW = 12;
  const catW = Math.min(16, Math.max(8, Math.floor(total / 6)));
  const rest = Math.max(20, total - amountW - dateW - catW - 6);
  const titleW = Math.ceil(rest * 0.55);
  const cpW = rest - titleW;
  const arrow = t.direction === 'TO' ? color.red('→') : color.green('←');
  return [
    color.gray(padEnd(formatDisplayDate(t.transactionDate), dateW)),
    padEnd(truncate(t.title, titleW), titleW),
    `${arrow} ${padEnd(truncate(t.counterparty, cpW - 2), cpW - 2)}`,
    `${dot(cat)} ${padEnd(truncate(cat.label, catW - 2), catW - 2)}`,
    padStart(signedMoney(t, currency), amountW),
  ].join(' ');
}

export function dashboard(ledger: Ledger, month: string): string[] {
  const { settings, transactions } = ledger;
  const cur = settings.currency;
  const totals = computeTotals(transactions, settings.openingBalancePaise);
  const state = balanceState(totals.balance);
  const tint = state === 'positive' ? color.green : state === 'negative' ? color.red : color.yellow;
  const badge = state === 'positive' ? '▲ in credit' : state === 'negative' ? '▼ in debt' : '● even';
  const w = Math.min(cols() - 6, 74);

  const monthTx = transactions.filter((t) => monthKey(t.transactionDate) === month);
  const inMonth = monthTx.filter((t) => t.direction === 'FROM').reduce((s, t) => s + t.amountPaise, 0);
  const outMonth = monthTx.filter((t) => t.direction === 'TO').reduce((s, t) => s + t.amountPaise, 0);

  const balanceBox = box(
    [
      `${color.bold(tint(money(totals.balance, cur)))}   ${tint(badge)}`,
      color.gray(`Opening ${money(settings.openingBalancePaise, cur)} · In ${money(totals.creditTotal, cur)} · Out ${money(totals.debitTotal, cur)}`),
    ],
    { title: 'Balance', width: w, tint },
  );

  const spend = spendingByCategory(transactions, month, settings.categories);
  const max = Math.max(1, ...spend.map((s) => s.paise));
  const labelW = Math.min(16, Math.max(8, ...spend.map((s) => width(s.cat.label))));
  const barW = Math.max(10, w - labelW - 22);
  const catLines = spend.length
    ? spend.slice(0, 6).map((s) => `${dot(s.cat)} ${padEnd(truncate(s.cat.label, labelW), labelW)} ${bar(s.paise / max, barW, s.cat.color)} ${padStart(money(s.paise, cur), 16)}`)
    : [color.gray('No spending yet this month. Press A to add a transaction.')];

  const recent = sortTransactions(transactions).slice(0, 4);
  const recentLines = recent.length ? recent.map((t) => txRow(t, settings.categories, cur, w)) : [color.gray('Nothing recorded yet.')];

  return [
    ...balanceBox.map((l) => `  ${l}`),
    '',
    `  ${color.bold(formatMonthLabel(month))}  ${color.green(`+${money(inMonth, cur)}`)} ${color.gray('in')}  ${color.red(`−${money(outMonth, cur)}`)} ${color.gray('out')}`,
    ...catLines.map((l) => `  ${l}`),
    '',
    `  ${color.bold('Recent')}`,
    ...recentLines.map((l) => `  ${l}`),
    '',
  ];
}

export interface CategorySpend {
  cat: CategoryDef;
  paise: number;
  count: number;
}

/** TO-transactions in `month`, grouped by category, biggest first; categories with nothing are left out. */
export function spendingByCategory(transactions: readonly Transaction[], month: string, categories: readonly CategoryDef[]): CategorySpend[] {
  const map = new Map<string, CategorySpend>();
  for (const t of transactions) {
    if (t.direction !== 'TO' || monthKey(t.transactionDate) !== month) continue;
    const e = map.get(t.category) ?? { cat: categoryInfo(categories, t.category), paise: 0, count: 0 };
    e.paise += t.amountPaise;
    e.count++;
    map.set(t.category, e);
  }
  return [...map.values()].sort((a, b) => b.paise - a.paise);
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const pct = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n))}%`;

export function analytics(ledger: Ledger, month: string): string[] {
  const { settings, transactions } = ledger;
  const cur = settings.currency;
  const w = Math.min(cols() - 6, 90);
  const inMonth = transactions.filter((t) => monthKey(t.transactionDate) === month);
  const spentTx = inMonth.filter((t) => t.direction === 'TO');
  const income = inMonth.filter((t) => t.direction === 'FROM').reduce((s, t) => s + t.amountPaise, 0);
  const spent = spentTx.reduce((s, t) => s + t.amountPaise, 0);
  const net = income - spent;

  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(y, m, 0).getDate();
  const daily = Array.from({ length: days }, () => 0);
  for (const t of spentTx) daily[Number(t.transactionDate.slice(8, 10)) - 1]! += t.amountPaise;

  const prevSpent = transactions
    .filter((t) => t.direction === 'TO' && monthKey(t.transactionDate) === shiftMonth(month, -1))
    .reduce((s, t) => s + t.amountPaise, 0);

  const lines: string[] = [];
  const kpi = (label: string, value: string) => `${color.gray(label)} ${value}`;
  lines.push(
    `  ${kpi('Income', color.green(money(income, cur)))}   ${kpi('Spent', color.red(money(spent, cur)))}   ${kpi('Net', net < 0 ? color.red(money(net, cur)) : color.green(money(net, cur, true)))}   ${kpi('Txns', String(inMonth.length))}`,
  );
  lines.push('');

  // Daily spending sparkline.
  lines.push(`  ${color.bold('Daily spending')}  ${color.gray(`peak ${money(Math.max(0, ...daily), cur)}`)}`);
  lines.push(`  ${sparkline(daily)}`);
  lines.push(`  ${color.gray(padEnd('1', Math.floor(days / 2)) + padEnd(String(Math.ceil(days / 2)), days - Math.floor(days / 2) - 2) + days)}`);
  lines.push('');

  // Category breakdown.
  const spend = spendingByCategory(transactions, month, settings.categories);
  lines.push(`  ${color.bold('Where it went')}`);
  if (spend.length === 0) lines.push(color.gray('  No spending this month.'));
  const labelW = Math.min(16, Math.max(8, ...spend.map((s) => width(s.cat.label))));
  const barW = Math.max(10, w - labelW - 32);
  for (const s of spend) {
    const share = spent ? (s.paise / spent) * 100 : 0;
    lines.push(`  ${dot(s.cat)} ${padEnd(truncate(s.cat.label, labelW), labelW)} ${bar(s.paise / (spend[0]?.paise || 1), barW, s.cat.color)} ${padStart(`${share.toFixed(0)}%`, 4)} ${padStart(money(s.paise, cur), 15)}`);
  }
  lines.push('');

  // Six-month trend.
  lines.push(`  ${color.bold('Last 6 months')}  ${color.green('■')} ${color.gray('in')}  ${color.red('■')} ${color.gray('out')}`);
  const trend = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((mk) => {
    const txs = transactions.filter((t) => monthKey(t.transactionDate) === mk);
    return {
      mk,
      inn: txs.filter((t) => t.direction === 'FROM').reduce((s, t) => s + t.amountPaise, 0),
      out: txs.filter((t) => t.direction === 'TO').reduce((s, t) => s + t.amountPaise, 0),
    };
  });
  const tmax = Math.max(1, ...trend.flatMap((t) => [t.inn, t.out]));
  const tW = Math.max(6, Math.floor((w - 44) / 2));
  for (const t of trend) {
    const label = new Date(Number(t.mk.slice(0, 4)), Number(t.mk.slice(5)) - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const mark = t.mk === month ? color.cyan('›') : ' ';
    lines.push(
      `  ${mark}${padEnd(label, 7)} ${bar(t.inn / tmax, tW, '#1f9d6b')} ${padStart(color.green(money(t.inn, cur)), 14)}  ${bar(t.out / tmax, tW, '#e0446a')} ${padStart(color.red(money(t.out, cur)), 14)}`,
    );
  }
  lines.push('');

  // Insights.
  lines.push(`  ${color.bold('Insights')}`);
  const insights: string[] = [];
  if (spentTx.length) {
    const biggest = spentTx.reduce((a, b) => (b.amountPaise > a.amountPaise ? b : a));
    insights.push(`Biggest purchase: ${color.bold(biggest.title)} ${color.gray('to')} ${biggest.counterparty} ${color.red(money(biggest.amountPaise, cur))}`);
    const who = new Map<string, number>();
    for (const t of spentTx) who.set(t.counterparty, (who.get(t.counterparty) ?? 0) + t.amountPaise);
    const top = [...who.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    insights.push(`You paid most to: ${top.map(([n, p]) => `${color.bold(n)} ${color.gray(money(p, cur))}`).join(', ')}`);
    const today = new Date();
    const isCurrent = month === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const elapsed = isCurrent ? today.getDate() : days;
    insights.push(`Average daily spend: ${color.bold(money(Math.round(spent / elapsed), cur))}${isCurrent ? color.gray(` · on pace for ${money(Math.round((spent / elapsed) * days), cur)} this month`) : ''}`);
  }
  if (prevSpent > 0) {
    const change = ((spent - prevSpent) / prevSpent) * 100;
    const txt = `${pct(change)} vs ${formatMonthLabel(shiftMonth(month, -1))} (${money(prevSpent, cur)})`;
    insights.push(`Spending ${change > 0 ? color.red(txt) : color.green(txt)}`);
  }
  if (insights.length === 0) insights.push(color.gray('Add a few transactions to see insights here.'));
  lines.push(...insights.map((s) => `  ${color.yellow('✦')} ${s}`));
  return lines;
}
