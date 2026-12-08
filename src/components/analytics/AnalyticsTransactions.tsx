import { forwardRef, useMemo, useState } from 'react';
import { sortTransactions } from '../../lib/calc';
import { formatDisplayDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { describeDrill, drillIds } from '../../lib/analytics/drill';
import type { AnalyticsResult, DrillKey } from '../../lib/analytics/types';
import type { Currency, Transaction } from '../../types';

const PAGE = 25;

interface Props {
  result: AnalyticsResult;
  transactions: readonly Transaction[];
  currency: Currency;
  drill: DrillKey | null;
  onClear(): void;
}

/** Read-only purchase list for the current scope, narrowed by a chart or table drill-down. */
export const AnalyticsTransactions = forwardRef<HTMLElement, Props>(function AnalyticsTransactions(
  { result, transactions, currency, drill, onClear },
  ref,
) {
  const [shown, setShown] = useState(PAGE);
  const [lastDrill, setLastDrill] = useState(drill);
  if (lastDrill !== drill) {
    setLastDrill(drill);
    setShown(PAGE);
  }
  const a = result.analysis!;
  const labels = useMemo(() => new Map(result.categoryOptions.map((o) => [o.key, o])), [result]);
  const keyOf = useMemo(() => new Map(a.scope.ids.map((id, i) => [id, a.scope.category[i]!])), [a]);
  const rows = useMemo(() => {
    const ids = drillIds(a, drill);
    return sortTransactions(transactions.filter((t) => ids.has(t.id)));
  }, [a, drill, transactions]);

  const flow = !!drill?.flow;
  let spent = 0;
  let received = 0;
  for (const t of rows) {
    if (t.direction === 'TO') spent += t.amountPaise;
    else received += t.amountPaise;
  }

  return (
    <section ref={ref} tabIndex={-1} className="panel drill-panel" aria-labelledby="drill-heading">
      <div className="section-head">
        <div>
          <h2 id="drill-heading" className="section-title">
            {flow ? 'Transactions' : 'Purchases'}
          </h2>
          <p className="help" data-testid="drill-description">
            {describeDrill(result, drill)}
          </p>
        </div>
        {drill && (
          <button type="button" className="btn btn-secondary btn-small" onClick={onClear}>
            Clear selection
          </button>
        )}
      </div>
      <p className="drill-totals" aria-live="polite">
        <strong>{rows.length}</strong> matching {rows.length === 1 ? 'record' : 'records'} ·{' '}
        {flow ? (
          <>
            received <strong>{formatMoney(received, currency)}</strong>, spent <strong>{formatMoney(spent, currency)}</strong>
          </>
        ) : (
          <>
            total <strong>{formatMoney(spent, currency)}</strong>
          </>
        )}
      </p>
      {rows.length === 0 ? (
        <p className="chart-empty">No purchases match this selection.</p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="data-table drill-table">
              <caption className="sr-only">{describeDrill(result, drill)}</caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Title</th>
                  <th scope="col">Counterparty</th>
                  <th scope="col">Category</th>
                  <th scope="col" className="num">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, shown).map((t) => {
                  const cat = labels.get(keyOf.get(t.id) ?? '');
                  return (
                    <tr key={t.id}>
                      <td>{formatDisplayDate(t.transactionDate)}</td>
                      <th scope="row" className="wrap-any">
                        {t.title}
                      </th>
                      <td className="wrap-any">{t.counterparty.trim() || 'Unknown counterparty'}</td>
                      <td className="wrap-any">
                        <span className="cat-dot" style={{ background: cat?.color }} aria-hidden="true" /> {cat?.label ?? 'Uncategorised'}
                      </td>
                      <td className={`num amount${t.direction === 'FROM' ? ' credit' : ''}`}>
                        {formatMoney(t.direction === 'FROM' ? t.amountPaise : -t.amountPaise, currency, { plus: true })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length > shown && (
            <button type="button" className="btn btn-secondary drill-more" onClick={() => setShown((n) => n + PAGE)}>
              Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown} remaining
            </button>
          )}
        </>
      )}
    </section>
  );
});
