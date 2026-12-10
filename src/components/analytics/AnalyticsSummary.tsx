import { formatMoney } from '../../lib/money';
import type { Analysis } from '../../lib/analytics/types';
import type { Currency } from '../../types';
import { changeText, formatRange, formatRatio } from './format';

interface Props {
  analysis: Analysis;
  currency: Currency;
  filtered: boolean;
}

export function AnalyticsSummary({ analysis, currency, filtered }: Props) {
  const s = analysis.summary;
  const cmp = analysis.comparison;
  const scope = filtered ? 'Selected categories' : null;
  const cards: { label: string; value: string; sub?: string | null; tone?: string; testId: string }[] = [
    {
      label: 'Total spent',
      value: formatMoney(s.spent, currency),
      sub: cmp.enabled ? `${changeText(cmp)} vs ${formatRange(cmp.start, cmp.end)} (${formatMoney(cmp.previousSpent, currency)})` : scope,
      tone: cmp.enabled ? (cmp.status === 'increase' ? 'up' : cmp.status === 'decrease' ? 'down' : undefined) : undefined,
      testId: 'spent',
    },
    { label: 'Money received', value: formatMoney(s.received, currency), sub: scope ?? 'All money in, in this period', testId: 'received' },
    {
      label: 'Net cash flow',
      value: formatMoney(s.net, currency, { plus: true }),
      sub: `Received − spent${scope ? ' in selected categories' : ''}; excludes opening balance`,
      testId: 'net',
    },
    { label: 'Purchases', value: String(s.purchaseCount), sub: scope, testId: 'count' },
    { label: 'Average purchase', value: formatRatio(s.averagePurchase, currency), sub: scope, testId: 'avg-purchase' },
    {
      label: 'Average daily spend',
      value: formatRatio(s.averageDaily, currency),
      sub: `Recorded spending over ${s.days} day${s.days === 1 ? '' : 's'}`,
      testId: 'avg-daily',
    },
  ];
  return (
    <section aria-label="Summary" className="summary-grid">
      {cards.map((c) => (
        <div key={c.label} className="panel stat-card" data-tone={c.tone} data-testid={`stat-${c.testId}`}>
          <h2 className="stat-label">{c.label}</h2>
          <p className="stat-value">{c.value}</p>
          {c.sub && <p className="stat-sub">{c.sub}</p>}
        </div>
      ))}
    </section>
  );
}
