import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRepository, defaultSettings, type Repository } from '../lib/repository';
import { analyticsSummaryCsv, filteredPurchasesCsv, summaryFilename, purchasesFilename } from '../lib/analytics/exports';
import { DEFAULT_FILTERS, PROTOCOL_VERSION, type AnalyticsResponse } from '../lib/analytics/types';
import type { PlotlyElement } from '../lib/analytics/plotly';
import type { Settings, Transaction } from '../types';
import { renderApp } from './helpers';
import { control, PYTHON, resetControl, runPython } from './pythonWorker';

vi.mock('../lib/analytics/workerFactory', async () => {
  const m = await import('./pythonWorker');
  return { createAnalyticsWorker: () => new m.CPythonWorker() };
});

// jsdom cannot lay out SVG, so Plotly is replaced by a recorder; the specs it receives are real.
interface FakePlot extends PlotlyElement {
  __spec?: { data: Record<string, unknown>[]; layout: Record<string, unknown> };
  __click?: (e: { points: { customdata: unknown }[] }) => void;
}
const purged: HTMLElement[] = [];
vi.mock('../lib/analytics/plotly', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/analytics/plotly')>();
  const fake = {
    react: async (el: FakePlot, data: Record<string, unknown>[], layout: Record<string, unknown>) => {
      el.__spec = { data, layout };
      el.on = ((_: string, h: FakePlot['__click']) => {
        el.__click = h;
      }) as FakePlot['on'];
      el.removeAllListeners = () => {
        el.__click = undefined;
      };
    },
    purge: (el: HTMLElement) => purged.push(el),
    Plots: { resize: () => {} },
  };
  return { ...real, loadPlotly: () => Promise.resolve(fake) };
});

globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;

const FIXTURE = JSON.parse(readFileSync(path.resolve(__dirname, '../../tests/fixtures/analytics-brief.json'), 'utf-8')) as {
  transactions: Transaction[];
};

function externalRepo(seed: Parameters<typeof createMemoryRepository>[0]) {
  const repo = createMemoryRepository(seed) as ReturnType<typeof createMemoryRepository> & Required<Pick<Repository, 'subscribe'>>;
  let listener: (() => void) | null = null;
  repo.subscribe = (cb) => {
    listener = cb;
    return () => {
      listener = null;
    };
  };
  /** Simulates another tab writing to storage. */
  const external = async (fn: () => Promise<void>) => {
    await fn();
    await act(async () => listener?.());
  };
  return { repo, external };
}

const stat = (id: string) => screen.getByTestId(`stat-${id}`);

async function openAnalytics(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('region', { name: /current balance/i });
  await user.click(screen.getByRole('button', { name: 'Analytics' }));
  await waitFor(() => expect(stat('spent')).toBeInTheDocument(), { timeout: 10_000 });
}

describe.skipIf(!PYTHON)('Analytics page (real Python engine via CPython)', () => {
  beforeEach(() => {
    resetControl();
    purged.length = 0;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 8, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens from the sidebar right after Dashboard and shows the brief fixture figures', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: FIXTURE.transactions, settings: { ...defaultSettings('light'), openingBalancePaise: 123456 } }));
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const labels = within(nav).getAllByRole('button').map((b) => b.textContent);
    expect(labels.indexOf('Analytics')).toBe(labels.indexOf('Dashboard') + 1);

    await openAnalytics(user);
    expect(screen.getByRole('button', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1, name: 'Analytics' })).toHaveFocus();
    expect(stat('spent')).toHaveTextContent('₹1,000.00');
    expect(stat('received')).toHaveTextContent('₹10,000.00');
    expect(stat('net')).toHaveTextContent('+₹9,000.00'); // opening balance ignored
    expect(stat('count')).toHaveTextContent('4');
    expect(stat('avg-purchase')).toHaveTextContent('₹250.00');
    expect(stat('avg-daily')).toHaveTextContent('₹125.00');
    expect(screen.getByText(/1 future-dated record is not included/)).toBeInTheDocument();

    const breakdown = screen.getByRole('region', { name: 'Category breakdown' });
    const rowOf = (name: string) => within(breakdown).getByRole('row', { name: new RegExp(name) });
    expect(rowOf('Uncategorised')).toHaveTextContent('₹400.00');
    expect(rowOf('Uncategorised')).toHaveTextContent('40%');
    expect(rowOf('Miscellaneous')).toHaveTextContent('₹0.00');
    expect(within(breakdown).getByText('₹250.00', { selector: 'dd' })).toBeInTheDocument(); // median
    expect(screen.getByText('4 of 8 days had no recorded purchases.')).toBeInTheDocument();

    // Dashboard and its data are untouched; navigating back keeps Analytics filters.
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByRole('region', { name: /current balance/i })).toBeInTheDocument();
  });

  it('filters by category without moving dates and keeps filters across navigation', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: FIXTURE.transactions }));
    await openAnalytics(user);
    await user.click(screen.getByRole('button', { name: /all categories/i }));
    const panel = screen.getByRole('group', { name: 'Choose categories' });
    await user.click(within(panel).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(stat('spent')).toHaveTextContent('₹0.00'));
    expect(screen.getByText('No categories are selected, so nothing matches.')).toBeInTheDocument();
    await user.click(within(panel).getByRole('checkbox', { name: /Food/ }));
    await waitFor(() => expect(stat('spent')).toHaveTextContent('₹500.00'));
    expect(stat('received')).toHaveTextContent('₹0.00');
    expect(stat('received')).toHaveTextContent('Selected categories');
    expect(stat('net')).toHaveTextContent('−₹500.00');
    expect(stat('avg-daily')).toHaveTextContent('₹62.50');
    expect(stat('avg-daily')).toHaveTextContent('8 days');

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Analytics' }));
    await waitFor(() => expect(stat('spent')).toHaveTextContent('₹500.00'));
    expect(screen.getByRole('button', { name: /1 of 4 selected/ })).toBeInTheDocument();
  });

  it('compares with the preceding equal-length interval and disables comparison for All time', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: FIXTURE.transactions }));
    await openAnalytics(user);
    await user.click(screen.getByRole('checkbox', { name: 'Compare with previous period' }));
    await waitFor(() => expect(stat('spent')).toHaveTextContent('Spending increased 400%'));
    expect(stat('spent')).toHaveTextContent('23 Nov 2026 – 30 Nov 2026');
    expect(screen.getByText(/Spending increased 400% compared with/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Period'), 'all');
    expect(screen.getByRole('checkbox', { name: 'Compare with previous period' })).toBeDisabled();
    expect(screen.getByText(/no earlier period to compare/)).toBeInTheDocument();
  });

  it('validates custom ranges', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: FIXTURE.transactions }));
    await openAnalytics(user);
    await user.selectOptions(screen.getByLabelText('Period'), 'custom');
    const from = screen.getByLabelText('From');
    await user.clear(from);
    await user.type(from, '2026-12-07');
    const to = screen.getByLabelText('To');
    await user.clear(to);
    await user.type(to, '2026-12-02');
    const message = await screen.findByText(/start date must be on or before the end date/);
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(to).toHaveAttribute('aria-invalid', 'true');
  });

  it('drills down from a chart click and from the equivalent button, without changing headline metrics', async () => {
    const user = userEvent.setup();
    const { container } = renderApp(createMemoryRepository({ transactions: FIXTURE.transactions }));
    await openAnalytics(user);
    const plots = () => [...container.querySelectorAll<FakePlot>('[data-testid="plot"]')];
    await waitFor(() => expect(plots().length).toBe(6));
    const donut = plots()[0]!;
    expect(donut.__spec!.data[0]!.type).toBe('pie');
    expect((donut.__spec!.data[0]!.marker as { colors: string[] }).colors).toEqual(['#d9a400', '#8a8f98', '#f07a1a']);

    act(() => donut.__click!({ points: [{ customdata: ['{"cat":"uncat"}'] }] }));
    const drill = screen.getByRole('region', { name: 'Purchases' });
    expect(within(drill).getByTestId('drill-description')).toHaveTextContent('Purchases: Uncategorised');
    expect(within(drill).getByText(/1/, { selector: 'strong' })).toBeInTheDocument();
    expect(within(drill).getByRole('rowheader', { name: 'Textbook' })).toBeInTheDocument();
    expect(stat('spent')).toHaveTextContent('₹1,000.00');

    await user.click(within(drill).getByRole('button', { name: 'Clear selection' }));
    expect(within(drill).getByTestId('drill-description')).toHaveTextContent('All purchases in the selected scope');

    // Keyboard-accessible equivalent: the donut legend button.
    await user.click(screen.getByRole('button', { name: /Travel.*show purchases/ }));
    expect(within(drill).getByTestId('drill-description')).toHaveTextContent('Purchases: Travel');
    expect(drill).toHaveTextContent('Metro card');
  });

  it('reflects category renames/recolours and adds from another tab immediately', async () => {
    const user = userEvent.setup();
    const { repo, external } = externalRepo({ transactions: FIXTURE.transactions, settings: defaultSettings('light') });
    renderApp(repo);
    await openAnalytics(user);
    const s = defaultSettings('light');
    const renamed: Settings = { ...s, categories: s.categories.map((c) => (c.id === 'food' ? { ...c, label: 'Meals', color: '#8b5cf6' } : c)) };
    await external(() => repo.putSettings(renamed));
    expect(await screen.findByRole('button', { name: /Meals.*show purchases/ })).toBeInTheDocument();
    const breakdown = screen.getByRole('region', { name: 'Category breakdown' });
    expect(within(breakdown).getByRole('row', { name: /Meals/ })).toBeInTheDocument();
    expect(control.requests.at(-1)!.categories[0]).toEqual({ id: 'food', label: 'Meals', color: '#8b5cf6', emoji: '🍔' });

    await external(() =>
      repo.putTransaction({ ...FIXTURE.transactions[2]!, id: 'new-1', amountPaise: 5000, transactionDate: '2026-12-08' }),
    );
    await waitFor(() => expect(stat('spent')).toHaveTextContent('₹1,050.00'));
  });

  it('never shows the old currency after a reset, even with a calculation pending', async () => {
    const user = userEvent.setup();
    const { repo, external } = externalRepo({ transactions: FIXTURE.transactions, settings: defaultSettings('light') });
    renderApp(repo);
    await openAnalytics(user);
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
    control.hold = true;
    await external(() => repo.replaceAll({ ...defaultSettings('light'), currency: 'USD' }));
    expect(screen.queryByText('₹1,000.00')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stat-spent')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
    await act(async () => control.release());
    expect(await screen.findByText(/No transactions yet/)).toBeInTheDocument();
    expect(control.requests.at(-1)!.currency).toBe('USD');
  });

  it('marks stale results as updating and non-interactive while recalculating', async () => {
    const user = userEvent.setup();
    const { container } = renderApp(createMemoryRepository({ transactions: FIXTURE.transactions }));
    await openAnalytics(user);
    control.hold = true;
    await user.click(screen.getByRole('checkbox', { name: 'Compare with previous period' }));
    expect(screen.getByRole('status')).toHaveTextContent('Updating…');
    expect(container.querySelector('.analytics-content')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
    await act(async () => control.release());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled());
  });

  it('shows a retryable failure when Python cannot start, and Dashboard keeps working', async () => {
    const user = userEvent.setup();
    control.failInit = 'WebAssembly is disabled';
    renderApp(createMemoryRepository({ transactions: FIXTURE.transactions }));
    await screen.findByRole('region', { name: /current balance/i });
    await user.click(screen.getByRole('button', { name: 'Analytics' }));
    const alert = (await screen.findByText('Analytics could not start.')).closest<HTMLElement>('[role="alert"]')!;
    expect(alert).toHaveTextContent('WebAssembly is disabled');

    control.failInit = null;
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(stat('spent')).toHaveTextContent('₹1,000.00'));
    expect(control.terminated).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByRole('region', { name: /current balance/i })).toBeInTheDocument();
  });

  it('refreshes at a date rollover (focus after local midnight)', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: FIXTURE.transactions }));
    await openAnalytics(user);
    expect(stat('avg-daily')).toHaveTextContent('8 days');
    vi.setSystemTime(new Date(2026, 11, 9, 0, 5, 0));
    await act(async () => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(stat('avg-daily')).toHaveTextContent('9 days'));
    expect(control.requests.at(-1)!.today).toBe('2026-12-09');
  });

  it('shows an empty state for an account with no transactions', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository());
    await screen.findByRole('region', { name: /current balance/i });
    await user.click(screen.getByRole('button', { name: 'Analytics' }));
    expect(await screen.findByText(/No transactions yet/)).toBeInTheDocument();
  });

  it('sends only the fields Python needs', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: FIXTURE.transactions, settings: { ...defaultSettings('light'), displayName: 'Private Name', avatarPreset: 'orange' } }));
    await openAnalytics(user);
    const sent = JSON.stringify(control.requests[0]);
    expect(sent).not.toContain('Private Name');
    expect(sent).not.toContain('openingBalance');
    expect(sent).not.toContain('updatedAt');
    expect(Object.keys(control.requests[0]!.transactions[0]!).sort()).toEqual(
      ['amountPaise', 'category', 'counterparty', 'createdAt', 'direction', 'id', 'title', 'transactionDate'].sort(),
    );
  });
});

describe.skipIf(!PYTHON)('Analytics CSV exports (Python results)', () => {
  const compute = (filters = {}) => {
    const response = JSON.parse(
      runPython({
        protocolVersion: PROTOCOL_VERSION,
        requestId: 1,
        dataRevision: 1,
        today: '2026-12-08',
        currency: 'INR',
        categories: defaultSettings('light').categories,
        transactions: FIXTURE.transactions,
        filters: { ...DEFAULT_FILTERS, preset: 'custom', customStart: '2026-12-01', customEnd: '2026-12-08', ...filters },
      }),
    ) as AnalyticsResponse;
    if (!response.ok) throw new Error(response.error.message);
    return response.result;
  };

  it('exports only outgoing records in the global scope, newest first, with current labels', () => {
    const result = compute();
    const text = filteredPurchasesCsv(result, FIXTURE.transactions, 'INR');
    expect(text.startsWith('﻿')).toBe(true);
    const lines = text.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('Transaction Date,Transaction Title,Counterparty,Category,Amount (INR),Transaction ID');
    expect(lines.slice(1)).toEqual([
      '2026-12-04,Textbook,Bookshop,Uncategorised,400.00,fx-6',
      '2026-12-03,Dinner,Canteen,Food,200.00,fx-5',
      '2026-12-02,Metro card,Metro,Travel,100.00,fx-4',
      '2026-12-01,Lunch,Canteen,Food,300.00,fx-3',
    ]);
    expect(purchasesFilename(result)).toBe('ledgerx-analytics-purchases-2026-12-01-to-2026-12-08.csv');
  });

  it('escapes formulas, commas and newlines', () => {
    const evil: Transaction = { ...FIXTURE.transactions[3]!, id: 'evil', title: '=HYPERLINK("x")', counterparty: 'Smith, "Jo"\nLtd' };
    const result = JSON.parse(
      runPython({
        protocolVersion: PROTOCOL_VERSION,
        requestId: 1,
        dataRevision: 1,
        today: '2026-12-08',
        currency: 'USD',
        categories: defaultSettings('light').categories,
        transactions: [evil],
        filters: { ...DEFAULT_FILTERS, preset: 'custom', customStart: '2026-12-01', customEnd: '2026-12-08' },
      }),
    ).result;
    const text = filteredPurchasesCsv(result, [evil], 'USD');
    expect(text).toContain(`"'=HYPERLINK(""x"")"`);
    expect(text).toContain('"Smith, ""Jo""\nLtd"');
    expect(text).toContain('Amount (USD)');
  });

  it('summarises scope, metrics and the category breakdown', () => {
    const result = compute({ compare: true });
    const text = analyticsSummaryCsv(result, 'INR');
    expect(summaryFilename(result)).toBe('ledgerx-analytics-summary-2026-12-01-to-2026-12-08.csv');
    for (const row of [
      'Date range,2026-12-01 to 2026-12-08',
      'Categories,All categories',
      'Comparison range,2026-11-23 to 2026-11-30',
      'Total spent (INR),1000.00',
      'Money received (INR),10000.00',
      'Net cash flow (INR),9000.00',
      'Purchases,4',
      'Average purchase (INR),250.00',
      'Average daily spend (INR),125.00',
      'Spending change,+400%',
      'Food,500.00,50,2,250.00,200.00,+150%',
      'Uncategorised,400.00,40,1,400.00,0.00,No previous records',
      'Miscellaneous,0.00,0,0,,0.00,No previous records',
      'Total,1000.00,100,4,250.00',
    ]) {
      expect(text).toContain(row);
    }
    const foodOnly = analyticsSummaryCsv(compute({ categories: ['cat:food'] }), 'INR');
    expect(foodOnly).toContain('Categories,Food');
    expect(foodOnly).toContain('Net cash flow (INR),-500.00');
  });
});
