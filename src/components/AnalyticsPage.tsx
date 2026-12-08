import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { ChartCard } from './analytics/AnalyticsChart';
import { AnalyticsFilters } from './analytics/AnalyticsFilters';
import { AnalyticsInsights } from './analytics/AnalyticsInsights';
import { AnalyticsSummary } from './analytics/AnalyticsSummary';
import { AnalyticsTransactions } from './analytics/AnalyticsTransactions';
import { CategoryBreakdown } from './analytics/CategoryBreakdown';
import { formatPct, formatRange } from './analytics/format';
import { downloadBlob } from '../lib/download';
import { formatMoney } from '../lib/money';
import { AnalyticsClient } from '../lib/analytics/client';
import { analyticsSummaryCsv, categoryScopeText, filteredPurchasesCsv, purchasesFilename, summaryFilename } from '../lib/analytics/exports';
import type { AnalyticsHostSlot } from '../lib/analytics/host';
import type { AnalyticsFilters as Filters, AnalyticsResult, DrillKey, Granularity } from '../lib/analytics/types';
import { useAnalytics } from '../lib/analytics/useAnalytics';
import { useStore } from '../state/store';

interface Props {
  host: AnalyticsHostSlot;
  filters: Filters;
  onFiltersChange(next: Filters): void;
}

function ExportMenu({ result, enabled }: { result: AnalyticsResult | null; enabled: boolean }) {
  const { transactions, settings } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  // A stale result (recalculating, data or currency changed) must never be exported.
  useEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);

  const run = (kind: 'purchases' | 'summary') => {
    if (!result || !enabled) return;
    const text = kind === 'purchases' ? filteredPurchasesCsv(result, transactions, settings.currency) : analyticsSummaryCsv(result, settings.currency);
    const filename = kind === 'purchases' ? purchasesFilename(result) : summaryFilename(result);
    downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), filename);
    setOpen(false);
    trigger.current?.focus();
    toast.show(`Downloaded ${filename}.`);
  };

  return (
    <div className="export" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="btn btn-secondary btn-contrast"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={!enabled}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="download" size={18} />
        Export
        <Icon name="chevron" size={16} className="export-chev" />
      </button>
      {open && (
        <div id={panelId} className="export-panel" role="group" aria-label="Analytics export options">
          <button type="button" className="export-item" onClick={() => run('purchases')}>
            <Icon name="file" />
            <span>
              <strong>Export filtered purchases (CSV)</strong>
              <small>All money-out records in the selected dates and categories. Chart selections are ignored.</small>
            </span>
          </button>
          <button type="button" className="export-item" onClick={() => run('summary')}>
            <Icon name="table" />
            <span>
              <strong>Export analytics summary (CSV)</strong>
              <small>Scope, the six headline figures and the category breakdown</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <div className="analytics-skeleton" aria-hidden="true" data-label={label}>
      <div className="summary-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="panel stat-card skeleton-card skeleton" />
        ))}
      </div>
      <div className="chart-grid">
        <div className="panel skeleton chart-skeleton" />
        <div className="panel skeleton chart-skeleton" />
      </div>
    </div>
  );
}

export default function AnalyticsPage({ host, filters, onFiltersChange }: Props) {
  const { transactions, settings } = useStore();
  const client = useMemo(() => (host.client ??= new AnalyticsClient()), [host]);
  const view = useAnalytics(client, filters);
  const { result, fresh } = view;
  const currency = settings.currency;
  const [drill, setDrill] = useState<DrillKey | null>(null);
  const [weekdayMode, setWeekdayMode] = useState<'total' | 'average'>('total');
  const heading = useRef<HTMLHeadingElement>(null);
  const drillPanel = useRef<HTMLElement>(null);
  const modeName = useId();

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  // Drill-down is a separate, narrower view: any change to the global scope clears it.
  useEffect(() => {
    setDrill(null);
  }, [filters, view.today, currency]);

  const onDrill = useCallback((d: DrillKey) => {
    setDrill(d);
    requestAnimationFrame(() => drillPanel.current?.focus());
  }, []);

  const a = result?.analysis ?? null;
  const rangeError = view.error?.code === 'invalid-range' ? view.error.message : null;
  const scope = result?.range ? `${formatRange(result.range.start, result.range.end)} · ${categoryScopeText(result)}` : '';
  const interactive = fresh;
  const setGranularity = (g: Granularity) => onFiltersChange({ ...filters, granularity: g });

  let status: string | null = null;
  if (view.storeLoading) status = 'Loading your data…';
  else if (!result && view.runtime === 'starting') status = 'Preparing analytics…';
  else if (view.calculating && result) status = 'Updating…';
  else if (view.calculating) status = 'Calculating…';

  const runtimeFailed = view.runtime === 'failed' || (view.error && view.error.code !== 'invalid-range' && view.error.code !== 'overflow');

  let body: ReactNode;
  if (view.storeLoading) {
    body = <Skeleton label="Loading" />;
  } else if (runtimeFailed) {
    body = (
      <div className="panel warning-banner" role="alert">
        <Icon name="alert" />
        <div>
          <p>
            <strong>Analytics could not start.</strong> {view.error?.message ?? client.failureMessage ?? 'The Python runtime failed to load.'}
          </p>
          <p className="help">Your data is safe and the Dashboard still works.</p>
          <button type="button" className="btn btn-secondary btn-small" onClick={view.retry}>
            Retry
          </button>
        </div>
      </div>
    );
  } else if (view.error?.code === 'overflow') {
    body = (
      <div className="panel warning-banner" role="alert">
        <Icon name="alert" />
        <p>{view.error.message} Try a shorter date range or fewer categories.</p>
      </div>
    );
  } else if (rangeError) {
    body = <p className="panel chart-empty">Fix the date range above to see analytics.</p>;
  } else if (!result) {
    body = <Skeleton label="Preparing" />;
  } else if (result.transactionCount === 0) {
    body = <p className="panel empty">No transactions yet. Add some on the Dashboard and they will appear here.</p>;
  } else if (!a || !result.range) {
    body = <p className="panel empty">No transactions dated on or before today yet.</p>;
  } else {
    const charts = a.charts;
    const noPurchases = 'No purchases in this scope.';
    const legendRows = [...a.categories].filter((c) => c.spent > 0).sort((x, y) => y.spent - x.spent);
    body = (
      <div className="analytics-content" data-stale={!fresh || undefined} aria-busy={!fresh} inert={!fresh}>
        <AnalyticsSummary analysis={a} currency={currency} filtered={result.filtered} />

        {a.summary.recordCount === 0 && (
          <p className="panel chart-empty">
            {result.filtered && result.selectedKeys.length === 0 ? 'No categories are selected, so nothing matches.' : 'No records in this date range and category selection.'}
          </p>
        )}

        <div className="chart-grid">
          <ChartCard
            title="Spending by category"
            scope={scope}
            spec={charts.categoryDonut}
            table={a.tables.categoryDonut}
            currency={currency}
            theme={settings.theme}
            interactive={interactive}
            emptyText={noPurchases}
            onDrill={onDrill}
            aside={
              <ul className="donut-legend" aria-label="Category legend">
                {legendRows.map((c) => (
                  <li key={c.key}>
                    <button type="button" className="legend-btn" disabled={!interactive} onClick={() => onDrill({ cat: c.key })}>
                      <span className="cat-dot cat-dot-lg" style={{ background: c.color }} aria-hidden="true" />
                      <span className="legend-label wrap-any">{c.label}</span>
                      <span className="legend-amount">
                        {formatMoney(c.spent, currency)} · {c.sharePct === null ? '—' : formatPct(c.sharePct)}
                      </span>
                      <span className="sr-only">, show purchases</span>
                    </button>
                  </li>
                ))}
              </ul>
            }
          />
          <ChartCard
            title="Spending over time"
            scope={scope}
            spec={charts.trend}
            table={a.tables.trend}
            currency={currency}
            theme={settings.theme}
            interactive={interactive}
            emptyText={noPurchases}
            onDrill={onDrill}
            controls={
              <label className="inline-field">
                <span>Group by</span>
                <select className="input input-compact" value={filters.granularity} onChange={(e) => setGranularity(e.target.value as Granularity)}>
                  <option value="auto">Auto ({a.autoGranularity === 'day' ? 'daily' : a.autoGranularity === 'week' ? 'weekly' : 'monthly'})</option>
                  <option value="day" disabled={result.range.days > 366}>
                    Daily
                  </option>
                  <option value="week">Weekly (Mon–Sun)</option>
                  <option value="month">Monthly</option>
                </select>
              </label>
            }
            note={
              <>
                {a.granularityNote && <p>{a.granularityNote}</p>}
                {a.comparison.enabled && <p>Dashed line: {formatRange(a.comparison.start, a.comparison.end)}, aligned day by day.</p>}
                {a.buckets.some((b) => b.partial) && <p>First or last periods may be partial; tooltips show their exact dates.</p>}
              </>
            }
          />
          <ChartCard
            title="Category spending over time"
            scope={scope}
            spec={charts.categoryStack}
            table={a.tables.categoryStack}
            currency={currency}
            theme={settings.theme}
            interactive={interactive}
            emptyText={noPurchases}
            onDrill={onDrill}
          />
          <ChartCard
            title="Top counterparties"
            scope={scope}
            spec={charts.counterparties}
            table={a.tables.counterparties}
            currency={currency}
            theme={settings.theme}
            interactive={interactive}
            emptyText={noPurchases}
            onDrill={onDrill}
            note={
              a.counterpartyCount > a.counterparties.length ? (
                <p>
                  Showing the top {a.counterparties.length} of {a.counterpartyCount} counterparties by amount spent.
                </p>
              ) : null
            }
          />
          <ChartCard
            title="Weekday spending pattern"
            scope={scope}
            spec={weekdayMode === 'total' ? charts.weekdayTotal : charts.weekdayAverage}
            table={a.tables.weekday}
            currency={currency}
            theme={settings.theme}
            interactive={interactive}
            emptyText={noPurchases}
            onDrill={onDrill}
            controls={
              <fieldset className="segmented segmented-sm">
                <legend>Weekday values</legend>
                {(['total', 'average'] as const).map((m) => (
                  <label key={m} className="segment">
                    <input type="radio" name={modeName} checked={weekdayMode === m} onChange={() => setWeekdayMode(m)} />
                    <span className="segment-face">{m === 'total' ? 'Total' : 'Average per day'}</span>
                  </label>
                ))}
              </fieldset>
            }
            note={weekdayMode === 'average' ? <p>Average = that weekday’s total ÷ how many times it occurs in the range, including days with no purchases.</p> : null}
          />
          <ChartCard
            title="Money received vs spent"
            scope={result.filtered ? `${scope} · Selected categories only` : scope}
            spec={charts.cashFlow}
            table={a.tables.cashFlow}
            currency={currency}
            theme={settings.theme}
            interactive={interactive}
            emptyText="No money in or out in this scope."
            onDrill={onDrill}
            note={<p>Green is money received and red is money spent (directions, not categories). Excludes the opening balance.</p>}
          />
        </div>

        <AnalyticsInsights insights={a.insights} currency={currency} scope={scope} />
        <CategoryBreakdown analysis={a} currency={currency} interactive={interactive} onDrill={onDrill} scope={scope} />
        <AnalyticsTransactions ref={drillPanel} result={result} transactions={transactions} currency={currency} drill={drill} onClear={() => setDrill(null)} />
      </div>
    );
  }

  return (
    <div className="page analytics-page">
      <header className="analytics-head">
        <div>
          <h1 ref={heading} tabIndex={-1} className="page-title">
            Analytics
          </h1>
          <p className="help">Understand where your money goes</p>
        </div>
        <ExportMenu result={result} enabled={fresh && !!result?.analysis} />
      </header>

      <AnalyticsFilters
        filters={filters}
        onChange={onFiltersChange}
        options={result?.categoryOptions ?? null}
        today={view.today}
        currentRange={result?.range ?? null}
        rangeError={rangeError}
      />

      <p className="analytics-status help" role="status" aria-live="polite">
        {status}
      </p>
      {result && result.futureExcludedCount > 0 && (
        <p className="help">
          {result.futureExcludedCount} future-dated {result.futureExcludedCount === 1 ? 'record is' : 'records are'} not included in analytics until
          {result.futureExcludedCount === 1 ? ' its' : ' their'} date arrives. {result.futureExcludedCount === 1 ? 'It stays' : 'They stay'} saved on the Dashboard.
        </p>
      )}
      {body}
    </div>
  );
}
