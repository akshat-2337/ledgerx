import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../Icon';
import { DEFAULT_FILTERS, type AnalyticsFilters as Filters, type CategoryOption, type Preset } from '../../lib/analytics/types';

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'last-30', label: 'Last 30 days' },
  { value: 'last-90', label: 'Last 90 days' },
  { value: 'this-year', label: 'This year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom range' },
];

interface Props {
  filters: Filters;
  onChange(next: Filters): void;
  options: CategoryOption[] | null;
  today: string;
  /** The range currently analysed, used to prefill custom dates. */
  currentRange: { start: string; end: string } | null;
  rangeError: string | null;
}

function CategoryPicker({ filters, onChange, options }: Pick<Props, 'filters' | 'onChange' | 'options'>) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const all = options ?? [];
  const selected = new Set(filters.categories ?? all.map((o) => o.key));
  const count = all.filter((o) => selected.has(o.key)).length;
  const summary = filters.categories === null || count === all.length ? 'All categories' : count === 0 ? 'None selected' : `${count} of ${all.length} selected`;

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

  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    const keys = all.map((o) => o.key).filter((k) => next.has(k));
    onChange({ ...filters, categories: keys.length === all.length ? null : keys });
  };

  return (
    <div className="field af-categories" ref={root}>
      <span className="field-label" id={`${panelId}-label`}>
        Categories
      </span>
      <button
        ref={trigger}
        type="button"
        className="input af-trigger"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-describedby={`${panelId}-label`}
        disabled={!options}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{options ? summary : 'Loading…'}</span>
        <Icon name="chevron" size={16} className="export-chev" />
      </button>
      {open && (
        <div id={panelId} className="af-panel" role="group" aria-label="Choose categories">
          <div className="af-panel-actions">
            <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...filters, categories: null })}>
              Select all
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...filters, categories: [] })}>
              Clear
            </button>
          </div>
          <ul className="af-check-list">
            {all.map((o) => (
              <li key={o.key}>
                <label className="check-item">
                  <input type="checkbox" checked={selected.has(o.key)} onChange={() => toggle(o.key)} />
                  <span className="cat-dot cat-dot-lg" style={{ background: o.color }} aria-hidden="true" />
                  <span className="wrap-any">
                    {o.label}
                    {o.uncategorised && <small className="help"> (deleted categories)</small>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function AnalyticsFilters({ filters, onChange, options, today, currentRange, rangeError }: Props) {
  const id = useId();
  const allTime = filters.preset === 'all';
  const isDefault = JSON.stringify(filters) === JSON.stringify(DEFAULT_FILTERS);

  const setPreset = (preset: Preset) => {
    if (preset === 'custom') {
      onChange({
        ...filters,
        preset,
        customStart: filters.customStart || currentRange?.start || today,
        customEnd: filters.customEnd || currentRange?.end || today,
      });
    } else {
      onChange({ ...filters, preset });
    }
  };

  return (
    <section className="panel analytics-filters" aria-label="Analytics filters">
      <div className="af-row">
        <div className="field">
          <label className="field-label" htmlFor={`${id}-period`}>
            Period
          </label>
          <select id={`${id}-period`} className="input" value={filters.preset} onChange={(e) => setPreset(e.target.value as Preset)}>
            {PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {filters.preset === 'custom' && (
          <>
            <div className="field">
              <label className="field-label" htmlFor={`${id}-start`}>
                From
              </label>
              <input
                id={`${id}-start`}
                type="date"
                className="input"
                value={filters.customStart}
                max={today}
                aria-invalid={rangeError ? true : undefined}
                aria-describedby={rangeError ? `${id}-range-error` : undefined}
                onChange={(e) => onChange({ ...filters, customStart: e.target.value })}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor={`${id}-end`}>
                To
              </label>
              <input
                id={`${id}-end`}
                type="date"
                className="input"
                value={filters.customEnd}
                max={today}
                aria-invalid={rangeError ? true : undefined}
                aria-describedby={rangeError ? `${id}-range-error` : undefined}
                onChange={(e) => onChange({ ...filters, customEnd: e.target.value })}
              />
            </div>
          </>
        )}

        <CategoryPicker filters={filters} onChange={onChange} options={options} />

        <div className="field af-compare">
          <label className="check-item" data-disabled={allTime || undefined}>
            <input
              type="checkbox"
              checked={filters.compare && !allTime}
              disabled={allTime}
              aria-describedby={allTime ? `${id}-compare-help` : undefined}
              onChange={(e) => onChange({ ...filters, compare: e.target.checked })}
            />
            <span>Compare with previous period</span>
          </label>
          {allTime && (
            <span id={`${id}-compare-help`} className="help">
              Not available for All time: there is no earlier period to compare.
            </span>
          )}
        </div>

        <button type="button" className="btn btn-secondary af-reset" disabled={isDefault} onClick={() => onChange(DEFAULT_FILTERS)}>
          Reset filters
        </button>
      </div>
      {rangeError && (
        <p id={`${id}-range-error`} className="field-error" role="alert">
          <Icon name="alert" size={18} />
          {rangeError}
        </p>
      )}
    </section>
  );
}
