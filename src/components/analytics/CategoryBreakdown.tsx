import { useState } from 'react';
import { formatDisplayDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import type { Analysis, CategoryRow, DrillKey } from '../../lib/analytics/types';
import type { Currency } from '../../types';
import { changeShort, EM_DASH, formatPct, formatRatio } from './format';

type SortKey = 'label' | 'spent' | 'share' | 'count' | 'average' | 'change';

const value = (r: CategoryRow, k: SortKey): number | string => {
  switch (k) {
    case 'label':
      return r.label.toLocaleLowerCase();
    case 'spent':
    case 'share':
      return r.spent;
    case 'count':
      return r.count;
    case 'average':
      return r.averagePurchase ? r.averagePurchase.num / r.averagePurchase.den : -1;
    case 'change':
      return r.change?.changePct ?? Number.NEGATIVE_INFINITY;
  }
};

interface Props {
  analysis: Analysis;
  currency: Currency;
  interactive: boolean;
  onDrill(d: DrillKey): void;
  scope: string;
}

export function CategoryBreakdown({ analysis, currency, interactive, onDrill, scope }: Props) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'spent', dir: 'desc' });
  const order = analysis.categories.map((c) => c.key);
  const rows = [...analysis.categories].sort((a, b) => {
    const va = value(a, sort.key);
    const vb = value(b, sort.key);
    const cmp = va < vb ? -1 : va > vb ? 1 : 0;
    // Ties keep the user's category order, so the table never reshuffles unpredictably.
    return (sort.dir === 'asc' ? cmp : -cmp) || order.indexOf(a.key) - order.indexOf(b.key);
  });
  const s = analysis.summary;
  const cmp = analysis.comparison.enabled;

  const header = (key: SortKey, label: string, num = true) => {
    const active = sort.key === key;
    return (
      <th scope="col" className={num ? 'num' : undefined} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          className="sort-btn"
          onClick={() => setSort({ key, dir: active && sort.dir === 'desc' ? 'asc' : active ? 'desc' : key === 'label' ? 'asc' : 'desc' })}
        >
          {label}
          <span aria-hidden="true">{active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
        </button>
      </th>
    );
  };

  return (
    <section className="panel" aria-labelledby="breakdown-heading">
      <h2 id="breakdown-heading" className="section-title">
        Category breakdown
      </h2>
      <p className="help">{scope}</p>
      {rows.length === 0 ? (
        <p className="chart-empty">No categories selected.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <caption className="sr-only">Spending by category, sortable</caption>
            <thead>
              <tr>
                {header('label', 'Category', false)}
                {header('spent', 'Spent')}
                {header('share', 'Share')}
                {header('count', 'Purchases')}
                {header('average', 'Average')}
                {cmp && header('change', 'vs previous')}
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row" className="wrap-any">
                    <span className="cat-dot" style={{ background: r.color }} aria-hidden="true" /> {r.label}
                  </th>
                  <td className="num">{formatMoney(r.spent, currency)}</td>
                  <td className="num">{r.sharePct === null ? EM_DASH : formatPct(r.sharePct)}</td>
                  <td className="num">{r.count}</td>
                  <td className="num">{formatRatio(r.averagePurchase, currency)}</td>
                  {cmp && <td className="num">{r.change ? `${changeShort(r.change)} (${formatMoney(r.previousSpent ?? 0, currency)})` : EM_DASH}</td>}
                  <td>
                    {r.count > 0 && (
                      <button type="button" className="btn btn-secondary btn-small" disabled={!interactive} onClick={() => onDrill({ cat: r.key })}>
                        Inspect<span className="sr-only"> {r.label}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="num">{formatMoney(s.spent, currency)}</td>
                <td className="num">{s.spent > 0 ? '100%' : EM_DASH}</td>
                <td className="num">{s.purchaseCount}</td>
                <td className="num">{formatRatio(s.averagePurchase, currency)}</td>
                {cmp && analysis.comparison.enabled && <td className="num">{changeShort(analysis.comparison)}</td>}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <dl className="detail-stats">
        <div>
          <dt>Median purchase</dt>
          <dd>{formatRatio(s.medianPurchase, currency)}</dd>
        </div>
        <div>
          <dt>Largest purchase</dt>
          <dd className="wrap-any">
            {s.largestPurchase
              ? `${formatMoney(s.largestPurchase.amount, currency)} for ${s.largestPurchase.title}, to ${s.largestPurchase.counterparty} on ${formatDisplayDate(s.largestPurchase.date)}`
              : EM_DASH}
          </dd>
        </div>
        <div>
          <dt>Days with no recorded purchases</dt>
          <dd>
            {s.spendFreeDays} of {s.days}
          </dd>
        </div>
      </dl>
    </section>
  );
}
