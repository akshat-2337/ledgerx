import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryRepository, defaultSettings } from '../lib/repository';
import { renderApp, makeTx } from './helpers';

const panel = () => screen.getByRole('region', { name: /current balance/i });
const loaded = () => screen.findByRole('region', { name: /current balance/i });
const card = (name: RegExp) => within(panel()).getByRole('heading', { name }).closest('li') as HTMLElement;

describe('Stage 1: dashboard', () => {
  it('first launch: no login, ₹0.00 everywhere, neutral treatment, empty-state copy', async () => {
    renderApp();
    expect(await screen.findByText('No transactions yet. Add your first one to get started.')).toBeInTheDocument();
    expect(panel()).toHaveAttribute('data-state', 'zero');
    expect(within(panel()).getByText('₹0.00', { selector: '.balance-amount' })).toBeInTheDocument();
    for (const name of [/food/i, /travel/i, /miscellaneous/i]) {
      expect(within(card(name)).getByText('₹0.00')).toBeInTheDocument();
    }
    expect(screen.queryByText(/log ?in|sign ?up|password/i)).toBeNull();
  });

  it('shows month label for the current month', async () => {
    renderApp();
    await screen.findByText(/no transactions yet/i);
    const label = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    expect(within(panel()).getByText(label)).toBeInTheDocument();
  });

  it('positive balance: green state, correct totals (credit 5,000, food debit 200)', async () => {
    const repo = createMemoryRepository({
      transactions: [makeTx({ direction: 'FROM', amountPaise: 500000, category: 'miscellaneous' }), makeTx({ amountPaise: 20000 })],
    });
    renderApp(repo);
    await loaded();
    expect(await within(panel()).findByText('₹4,800.00', { selector: '.balance-amount' })).toBeInTheDocument();
    expect(panel()).toHaveAttribute('data-state', 'positive');
    expect(within(panel()).getByText('In credit')).toBeInTheDocument();
    expect(within(card(/food/i)).getByText('₹200.00')).toBeInTheDocument();
    expect(within(card(/miscellaneous/i)).getByText('₹0.00')).toBeInTheDocument();
  });

  it('negative balance: red state with explicit minus sign and text label', async () => {
    const repo = createMemoryRepository({
      transactions: [
        makeTx({ direction: 'FROM', amountPaise: 500000 }),
        makeTx({ amountPaise: 20000 }),
        makeTx({ amountPaise: 500000, category: 'travel' }),
      ],
    });
    renderApp(repo);
    await loaded();
    expect(await within(panel()).findByText('−₹200.00', { selector: '.balance-amount' })).toBeInTheDocument();
    expect(panel()).toHaveAttribute('data-state', 'negative');
    expect(within(panel()).getByText('Below zero')).toBeInTheDocument();
  });

  it('exactly zero balance uses the neutral state', async () => {
    const repo = createMemoryRepository({
      transactions: [makeTx({ direction: 'FROM', amountPaise: 700 }), makeTx({ amountPaise: 700 })],
    });
    renderApp(repo);
    await screen.findByText('No transactions yet. Add your first one to get started.').catch(() => undefined);
    expect(await within(panel()).findByText('Balanced')).toBeInTheDocument();
    expect(panel()).toHaveAttribute('data-state', 'zero');
  });

  it('previous-month debits move the balance but not monthly spending', async () => {
    const repo = createMemoryRepository({
      transactions: [makeTx({ amountPaise: 30000, transactionDate: '2020-01-15' })],
    });
    renderApp(repo);
    await loaded();
    expect(await within(panel()).findByText('−₹300.00', { selector: '.balance-amount' })).toBeInTheDocument();
    expect(within(card(/food/i)).getByText('₹0.00')).toBeInTheDocument();
  });

  it('FROM transactions never change category spending', async () => {
    const repo = createMemoryRepository({ transactions: [makeTx({ direction: 'FROM', amountPaise: 9900, category: 'food' })] });
    renderApp(repo);
    await loaded();
    expect(await within(panel()).findByText('₹99.00', { selector: '.balance-amount' })).toBeInTheDocument();
    expect(within(card(/food/i)).getByText('₹0.00')).toBeInTheDocument();
  });
});

describe('Stage 1: settings', () => {
  it('opening balance changes the balance, accepts negatives, validates input', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByText(/no transactions yet/i);
    await user.click(screen.getByRole('button', { name: 'Settings' }));

    const input = screen.getByLabelText(/opening balance/i, { selector: 'input' });
    await user.clear(input);
    await user.type(input, '1.234');
    await user.click(screen.getByRole('button', { name: /save opening balance/i }));
    expect(await screen.findByText(/at most two decimal places/i)).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');

    await user.clear(input);
    await user.type(input, '2500.50');
    await user.click(screen.getByRole('button', { name: /save opening balance/i }));
    expect(await screen.findByText(/opening balance set to ₹2,500\.50/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(within(panel()).getByText('₹2,500.50', { selector: '.balance-amount' })).toBeInTheDocument();
    expect(within(card(/food/i)).getByText('₹0.00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const again = screen.getByLabelText(/opening balance/i, { selector: 'input' });
    await user.clear(again);
    await user.type(again, '-100');
    await user.click(screen.getByRole('button', { name: /save opening balance/i }));
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(within(panel()).getByText('−₹100.00', { selector: '.balance-amount' })).toBeInTheDocument();
  });

  it('theme selector applies immediately to the document', async () => {
    const user = userEvent.setup();
    document.documentElement.setAttribute('data-theme', 'light');
    renderApp();
    await screen.findByText(/no transactions yet/i);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('radio', { name: /dark/i }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(screen.getByRole('radio', { name: /light/i }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });

  it('a saved theme wins on load', async () => {
    document.documentElement.setAttribute('data-theme', 'light');
    renderApp(createMemoryRepository({ settings: { ...defaultSettings('dark') } }));
    await screen.findByText(/no transactions yet/i);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});

describe('Stage 1: navigation & chrome', () => {
  it('orders nav: profile, Dashboard, AI Insights, Settings; AI is disabled and inert', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByText(/no transactions yet/i);
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    // Match each item by accessible name, in DOM order (the avatar initial is aria-hidden).
    const buttons = within(nav).getAllByRole('button');
    const expected = [/^Student\s*Edit profile$/, /^Dashboard$/, /^AI Insights\s*Coming soon$/, /^Settings$/];
    expect(buttons).toHaveLength(expected.length);
    expected.forEach((name, i) => {
      expect(within(nav).getByRole('button', { name })).toBe(buttons[i]);
    });

    const ai = within(nav).getByRole('button', { name: /ai insights/i });
    expect(ai).toHaveAttribute('aria-disabled', 'true');
    await user.click(ai);
    expect(screen.getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('heading', { name: /insights/i })).toBeNull();
  });

  it('menu button toggles the rail and reports aria-expanded', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByText(/no transactions yet/i);
    const menu = screen.getByRole('button', { name: /collapse navigation/i });
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    await user.click(menu);
    expect(screen.getByRole('button', { name: /expand navigation/i })).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('.sidebar')).toHaveAttribute('data-collapsed', 'true');
    // labels remain in the accessibility tree while collapsed
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
  });

  it('footer attribution links to the maintainer', async () => {
    renderApp();
    await screen.findByText(/no transactions yet/i);
    const link = screen.getByRole('link', { name: /akshat/i });
    expect(link).toHaveAttribute('href', 'https://github.com/akshat-2337');
    expect(link.closest('footer')).toHaveTextContent(/built and maintained by akshat/i);
  });

  it('logo returns to the Dashboard', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByText(/no transactions yet/i);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ledgerx, go to dashboard/i }));
    expect(screen.getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  });
});
