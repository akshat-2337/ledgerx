import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { formatMoney } from '../../lib/money';
import { parseDrill } from '../../lib/analytics/drill';
import { loadPlotly, PLOT_CONFIG, readThemeTokens, themedSpec, type PlotlyElement } from '../../lib/analytics/plotly';
import type { DataTable, DrillKey, MoneyRatio, PlotSpec } from '../../lib/analytics/types';
import type { Currency, Theme } from '../../types';
import { formatPct, formatRatio } from './format';

interface PlotProps {
  spec: PlotSpec;
  theme: Theme;
  interactive: boolean;
  onDrill(drill: DrillKey): void;
}

/** Renders a Python-generated Plotly spec; owns the Plotly instance, click listener and resize observer. */
function PlotlyPlot({ spec, theme, interactive, onDrill }: PlotProps) {
  const el = useRef<PlotlyElement>(null);
  const [failed, setFailed] = useState(false);
  const drillRef = useRef(onDrill);
  drillRef.current = onDrill;
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    let disposed = false;
    let observer: ResizeObserver | null = null;
    let frame = 0;
    loadPlotly()
      .then(async (Plotly) => {
        if (disposed) return;
        const { data, layout } = themedSpec(spec, readThemeTokens());
        await Plotly.react(node, data, layout, PLOT_CONFIG);
        if (disposed) return;
        node.removeAllListeners?.('plotly_click');
        node.on?.('plotly_click', (e) => {
          if (!interactiveRef.current) return;
          const d = parseDrill(e.points?.[0]?.customdata);
          if (d) drillRef.current(d);
        });
        // Responds to the sidebar collapsing as well as to viewport changes.
        observer = new ResizeObserver(() => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => {
            if (!disposed) Plotly.Plots.resize(node);
          });
        });
        observer.observe(node);
      })
      .catch((err: unknown) => {
        console.error('LedgerX: chart renderer failed to load', err);
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      node.removeAllListeners?.('plotly_click');
      void loadPlotly()
        .then((Plotly) => Plotly.purge(node))
        .catch(() => {});
    };
  }, [spec, theme]);

  if (failed) {
    return <p className="chart-empty">The chart could not be drawn. The data table below has the same figures.</p>;
  }
  return <div ref={el} className="plot" aria-hidden="true" data-testid="plot" />;
}

function Cell({ value, kind, currency }: { value: unknown; kind: DataTable['columns'][number]['kind']; currency: Currency }) {
  if (value === null || value === undefined) return <>—</>;
  switch (kind) {
    case 'money':
      return <>{formatMoney(value as number, currency)}</>;
    case 'signedMoney':
      return <>{formatMoney(value as number, currency, { plus: true })}</>;
    case 'percent':
      return <>{formatPct(value as number)}</>;
    case 'ratio':
      return <>{formatRatio(value as MoneyRatio, currency)}</>;
    default:
      return <>{String(value)}</>;
  }
}

export function DataTableView({
  table,
  caption,
  currency,
  onDrill,
  interactive,
}: {
  table: DataTable;
  caption: string;
  currency: Currency;
  onDrill(drill: DrillKey): void;
  interactive: boolean;
}) {
  const hasActions = table.rows.some((r) => r.drill);
  return (
    <div className="table-scroll">
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={i} scope="col" className={c.kind === 'text' ? undefined : 'num'}>
                {c.swatch && <span className="cat-dot" style={{ background: c.swatch }} aria-hidden="true" />} {c.label}
              </th>
            ))}
            {hasActions && (
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, ri) => (
            <tr key={ri}>
              {r.cells.map((v, ci) => {
                const col = table.columns[ci]!;
                const content = (
                  <>
                    {ci === 0 && r.swatch && <span className="cat-dot" style={{ background: r.swatch }} aria-hidden="true" />} <Cell value={v} kind={col.kind} currency={currency} />
                  </>
                );
                return ci === 0 ? (
                  <th key={ci} scope="row" className="wrap-any">
                    {content}
                  </th>
                ) : (
                  <td key={ci} className={col.kind === 'text' ? 'wrap-any' : 'num'}>
                    {content}
                  </td>
                );
              })}
              {hasActions && (
                <td>
                  {r.drill && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={!interactive}
                      onClick={() => {
                        const d = parseDrill(r.drill);
                        if (d) onDrill(d);
                      }}
                    >
                      Inspect<span className="sr-only"> {String(r.cells[0])}</span>
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface CardProps {
  title: string;
  scope: string;
  spec: PlotSpec | undefined;
  table: DataTable;
  currency: Currency;
  theme: Theme;
  interactive: boolean;
  emptyText: string;
  onDrill(drill: DrillKey): void;
  controls?: ReactNode;
  note?: ReactNode;
  /** Rendered instead of the Plotly figure's built-in legend (e.g. the donut's accessible legend). */
  aside?: ReactNode;
  wide?: boolean;
}

export function ChartCard({ title, scope, spec, table, currency, theme, interactive, emptyText, onDrill, controls, note, aside, wide }: CardProps) {
  const headingId = useId();
  return (
    <section className="panel chart-card" data-wide={wide || undefined} aria-labelledby={headingId}>
      <div className="chart-head">
        <div>
          <h2 id={headingId} className="section-title">
            {title}
          </h2>
          <p className="help">{scope}</p>
        </div>
        {controls && <div className="chart-controls">{controls}</div>}
      </div>
      {spec ? (
        <div className="chart-body" data-has-aside={aside ? true : undefined}>
          <PlotlyPlot spec={spec} theme={theme} interactive={interactive} onDrill={onDrill} />
          {aside}
        </div>
      ) : (
        <p className="chart-empty">{emptyText}</p>
      )}
      {note && <div className="help chart-note">{note}</div>}
      {spec && table.rows.length > 0 && (
        <details className="chart-table">
          <summary>Show data table</summary>
          <DataTableView table={table} caption={`${title} — ${scope}`} currency={currency} onDrill={onDrill} interactive={interactive} />
        </details>
      )}
    </section>
  );
}
