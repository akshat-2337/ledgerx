import { formatMoney } from '../../lib/money';
import type { Insight } from '../../lib/analytics/types';
import type { Currency } from '../../types';
import { formatPct, formatRange } from './format';

function insightText(i: Insight, currency: Currency): string {
  switch (i.id) {
    case 'top-category':
      return `${i.label} was your largest spending category: ${formatMoney(i.amount, currency)}, ${formatPct(i.sharePct)} of recorded spending.`;
    case 'spending-change':
      return `Spending ${i.direction === 'increase' ? 'increased' : 'decreased'} ${formatPct(i.changePct)} compared with ${formatRange(i.previousStart, i.previousEnd)} (${formatMoney(i.previous, currency)} → ${formatMoney(i.current, currency)}).`;
    case 'top-counterparty':
      return `You spent the most with ${i.label}: ${formatMoney(i.amount, currency)} across ${i.count} purchase${i.count === 1 ? '' : 's'}.`;
    case 'spend-free-days':
      return `${i.count} of ${i.days} day${i.days === 1 ? '' : 's'} had no recorded purchases.`;
  }
}

export function AnalyticsInsights({ insights, currency, scope }: { insights: Insight[]; currency: Currency; scope: string }) {
  return (
    <section className="panel" aria-labelledby="insights-heading">
      <h2 id="insights-heading" className="section-title">
        Spending insights
      </h2>
      <p className="help">{scope}</p>
      {insights.length === 0 ? (
        <p className="chart-empty">Not enough recorded purchases in this scope for insights.</p>
      ) : (
        <ul className="insight-list">
          {insights.map((i) => (
            <li key={i.id} data-insight={i.id}>
              {insightText(i, currency)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
