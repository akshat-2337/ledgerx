import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryRepository, type Repository } from '../lib/repository';
import { todayLocal } from '../lib/dates';
import { renderApp, makeTx } from './helpers';

type User = ReturnType<typeof userEvent.setup>;

const panel = () => screen.getByRole('region', { name: /current balance/i });
const balance = () => panel().querySelector('.balance-amount')!.textContent;
const spend = (name: RegExp) =>
  (within(panel()).getByRole('heading', { name }).closest('li') as HTMLElement).querySelector('.cat-amount')!.textContent;
const dialog = (name: RegExp) => screen.getByRole('dialog', { name });
const confirmDialog = () => screen.getByRole('alertdialog', { name: /delete transaction/i });

async function ready() {
  await screen.findByRole('button', { name: /\+ add transaction/i });
  await waitFor(() => expect(screen.getByRole('button', { name: /\+ add transaction/i })).toBeEnabled());
}

interface Fill {
  title?: string;
  amount?: string;
  direction?: 'TO' | 'FROM';
  counterparty?: string;
  category?: 'food' | 'travel' | 'miscellaneous' | '';
  date?: string;
}

async function fill(user: User, d: ReturnType<typeof dialog>, f: Fill) {
  const q = within(d);
  const setText = async (label: RegExp, value: string) => {
    const el = q.getByLabelText(label);
    await user.clear(el);
    if (value) await user.type(el, value);
  };
  if (f.title !== undefined) await setText(/transaction title/i, f.title);
  if (f.amount !== undefined) await setText(/^amount/i, f.amount);
  if (f.direction) await user.click(q.getByRole('radio', { name: f.direction === 'TO' ? /^TO/ : /^FROM/ }));
  if (f.counterparty !== undefined) await setText(/counterparty/i, f.counterparty);
  if (f.category !== undefined) await user.selectOptions(q.getByLabelText(/category/i), f.category);
  if (f.date) fireEvent.change(q.getByLabelText(/transaction date/i), { target: { value: f.date } });
}

async function addTx(user: User, f: Required<Pick<Fill, 'title' | 'amount' | 'direction' | 'counterparty' | 'category'>> & Fill) {
  await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
  const d = dialog(/add transaction/i);
  await fill(user, d, f);
  await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('Stage 2: acceptance scenarios through the UI', () => {
  it('credit → debit → negative, with correct category totals', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();

    await addTx(user, { title: 'Monthly allowance', amount: '5000', direction: 'FROM', counterparty: 'Parent', category: 'miscellaneous' });
    expect(balance()).toBe('₹5,000.00');
    expect(await screen.findByText('The transaction was added.')).toBeInTheDocument();

    await addTx(user, { title: 'Lunch', amount: '200', direction: 'TO', counterparty: 'Canteen', category: 'food' });
    expect(balance()).toBe('₹4,800.00');
    expect(spend(/food/i)).toBe('₹200.00');
    expect(spend(/miscellaneous/i)).toBe('₹0.00'); // FROM credit never counts as spending

    await addTx(user, { title: 'Phone', amount: '5000', direction: 'TO', counterparty: 'Shop', category: 'travel' });
    expect(balance()).toBe('−₹200.00');
    expect(panel()).toHaveAttribute('data-state', 'negative');
    expect(spend(/travel/i)).toBe('₹5,000.00');
  });

  it('a past-month debit changes the balance but not monthly spending', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();
    await addTx(user, { title: 'Old', amount: '300', direction: 'TO', counterparty: 'X', category: 'food', date: '2020-02-10' });
    expect(balance()).toBe('−₹300.00');
    expect(spend(/food/i)).toBe('₹0.00');
  });
});

describe('Stage 2: table', () => {
  const seed = () =>
    createMemoryRepository({
      transactions: [
        makeTx({ id: 'a', title: 'Lunch at canteen', amountPaise: 12000, direction: 'TO', counterparty: 'Campus Canteen', category: 'food', transactionDate: '2026-12-02' }),
        makeTx({ id: 'b', title: 'Monthly allowance', amountPaise: 500000, direction: 'FROM', counterparty: 'Parent', category: 'miscellaneous', transactionDate: '2026-12-03' }),
        makeTx({ id: 'c', title: 'Bus pass', amountPaise: 90050, direction: 'TO', counterparty: 'City Transit', category: 'travel', transactionDate: '2026-11-20' }),
      ],
    });

  it('uses the exact columns, newest first, signed Indian-formatted amounts', async () => {
    renderApp(seed());
    await ready();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Index No.', 'Transaction Title', 'Transaction Amount', 'TO/FROM', 'Category']);

    const rows = screen.getAllByRole('row').slice(1);
    const text = rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent?.replace(/\s+/g, ' ').trim()));
    expect(text[0]).toEqual(['1', expect.stringContaining('Monthly allowance'), '+₹5,000.00', 'FROM Parent', '🎒 Miscellaneous']);
    expect(text[1]).toEqual(['2', expect.stringContaining('Lunch at canteen'), '−₹120.00', 'TO Campus Canteen', '🍔 Food']);
    expect(text[2]).toEqual(['3', expect.stringContaining('Bus pass'), '−₹900.50', 'TO City Transit', '🚌 Travel']);
  });

  it('opening a row reveals details with edit/delete without adding a column', async () => {
    const user = userEvent.setup();
    renderApp(seed());
    await ready();
    const toggle = screen.getByRole('button', { name: /lunch at canteen/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const details = screen.getByRole('group', { name: /details for lunch at canteen/i });
    expect(within(details).getByRole('button', { name: /edit/i })).toBeInTheDocument();
    expect(within(details).getByRole('button', { name: /delete/i })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(5);
    await user.click(toggle);
    expect(screen.queryByRole('group', { name: /details for/i })).toBeNull();
  });

  it('long titles and counterparties are kept inside their cells', async () => {
    const long = 'x'.repeat(100);
    renderApp(createMemoryRepository({ transactions: [makeTx({ title: long, counterparty: long })] }));
    await ready();
    const row = screen.getAllByRole('row')[1]!;
    expect(row.querySelectorAll('.wrap-any').length).toBeGreaterThanOrEqual(2);
  });
});

describe('Stage 2: add form validation & persistence behaviour', () => {
  it('shows field-specific errors, focuses the first, keeps what was typed', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const d = dialog(/add transaction/i);
    await fill(user, d, { amount: '12.345', counterparty: '   ' });
    await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));

    expect(within(d).getByText('Enter a transaction title.')).toBeInTheDocument();
    expect(within(d).getByText(/at most two decimal places/i)).toBeInTheDocument();
    expect(within(d).getByText(/enter who the money went to/i)).toBeInTheDocument();
    expect(within(d).getByText('Choose a category.')).toBeInTheDocument();
    const title = within(d).getByLabelText(/transaction title/i);
    expect(title).toHaveFocus();
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(title.getAttribute('aria-describedby')).toBeTruthy();
    expect(within(d).getByLabelText(/^amount/i)).toHaveValue('12.345');
  });

  it('rejects future dates, zero amounts and over-long text', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const d = dialog(/add transaction/i);
    await fill(user, d, { title: 'y'.repeat(101), amount: '0', counterparty: 'ok', category: 'food', date: '2999-01-01' });
    await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));
    expect(within(d).getByText(/title must be 100 characters or fewer/i)).toBeInTheDocument();
    expect(within(d).getByText(/greater than zero/i)).toBeInTheDocument();
    expect(within(d).getByText(/date cannot be in the future/i)).toBeInTheDocument();
  });

  it('defaults the date to today and trims text', async () => {
    const user = userEvent.setup();
    const repo = createMemoryRepository();
    renderApp(repo);
    await ready();
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    expect(within(dialog(/add transaction/i)).getByLabelText(/transaction date/i)).toHaveValue(todayLocal());
    await user.click(within(dialog(/add transaction/i)).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await addTx(user, { title: '  Tea  ', amount: '₹1,250.5', direction: 'TO', counterparty: ' Stall ', category: 'food' });
    const saved = (await repo.load()).transactions[0]!;
    expect(saved).toMatchObject({ title: 'Tea', counterparty: 'Stall', amountPaise: 125050, transactionDate: todayLocal() });
  });

  it('a failed save keeps the form open with all values, then a retry succeeds', async () => {
    const user = userEvent.setup();
    const repo = createMemoryRepository();
    renderApp(repo);
    await ready();
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const d = dialog(/add transaction/i);
    await fill(user, d, { title: 'Snack', amount: '40', counterparty: 'Cafe', category: 'food' });
    repo.failNextWrite();
    await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));

    expect(await within(d).findByRole('alert')).toHaveTextContent(/not saved/i);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(d).getByLabelText(/transaction title/i)).toHaveValue('Snack');
    expect(within(d).getByLabelText(/^amount/i)).toHaveValue('40');
    expect(balance()).toBe('₹0.00'); // no success reported, nothing applied
    expect(screen.queryByText('The transaction was added.')).toBeNull();

    await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(balance()).toBe('−₹40.00');
  });

  it('repeated clicks on submit create exactly one transaction', async () => {
    const user = userEvent.setup();
    const base = createMemoryRepository();
    const slow: Repository & { failNextWrite(): void } = {
      ...base,
      putTransaction: async (t) => {
        await new Promise((r) => setTimeout(r, 60));
        return base.putTransaction(t);
      },
    };
    renderApp(slow);
    await ready();
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const d = dialog(/add transaction/i);
    await fill(user, d, { title: 'Once', amount: '10', counterparty: 'Me', category: 'food' });
    const submit = within(d).getByRole('button', { name: /^add transaction$/i });
    await user.dblClick(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await base.load()).transactions).toHaveLength(1);
  });

  it('cancel closes without saving and returns focus to the opener', async () => {
    const user = userEvent.setup();
    const repo = createMemoryRepository();
    renderApp(repo);
    await ready();
    const opener = screen.getByRole('button', { name: /\+ add transaction/i });
    await user.click(opener);
    await fill(user, dialog(/add transaction/i), { title: 'Discard me' });
    await user.click(within(dialog(/add transaction/i)).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await repo.load()).transactions).toHaveLength(0);
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('Escape dismisses the dialog', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const d = dialog(/add transaction/i);
    fireEvent(d, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('Stage 2: edit', () => {
  it('updates every affected total, re-sorts, and preserves id and creation time', async () => {
    const user = userEvent.setup();
    const original = makeTx({ id: 'keep-me', title: 'Dinner', amountPaise: 30000, direction: 'TO', category: 'food', counterparty: 'Mess' });
    const other = makeTx({ id: 'other', title: 'Newer', amountPaise: 100, direction: 'TO', category: 'travel', transactionDate: todayLocal() });
    const repo = createMemoryRepository({ transactions: [original, other] });
    renderApp(repo);
    await ready();
    expect(balance()).toBe('−₹301.00');

    await user.click(screen.getByRole('button', { name: /dinner/i }));
    await user.click(within(screen.getByRole('group', { name: /details for dinner/i })).getByRole('button', { name: /edit/i }));
    const d = dialog(/edit transaction/i);
    expect(within(d).getByLabelText(/^amount/i)).toHaveValue('300.00');
    await fill(user, d, { amount: '500', direction: 'FROM', category: 'miscellaneous', date: '2020-05-05' });
    await user.click(within(d).getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(balance()).toBe('₹499.00'); // +500 credit, −1 debit
    expect(spend(/food/i)).toBe('₹0.00'); // old food debit gone from this month
    expect(spend(/travel/i)).toBe('₹1.00');
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[1]!).getByText(/dinner/i)).toBeInTheDocument(); // moved below the newer item

    const saved = (await repo.load()).transactions.find((t) => t.id === 'keep-me')!;
    expect(saved.createdAt).toBe(original.createdAt);
    expect(saved.updatedAt).not.toBe(original.updatedAt);
    expect(saved).toMatchObject({ direction: 'FROM', amountPaise: 50000, category: 'miscellaneous', transactionDate: '2020-05-05' });
  });
});

describe('Stage 2: delete', () => {
  const seeded = () =>
    createMemoryRepository({
      transactions: [
        makeTx({ id: 'one', title: 'Credit', amountPaise: 100000, direction: 'FROM', transactionDate: todayLocal(), createdAt: '2026-12-02T10:00:00.000Z' }),
        makeTx({ id: 'two', title: 'Coffee beans', amountPaise: 25000, direction: 'TO', category: 'food', transactionDate: todayLocal(), createdAt: '2026-12-02T11:00:00.000Z' }),
      ],
    });

  it('names the transaction, can be cancelled, and cancelling changes nothing', async () => {
    const user = userEvent.setup();
    renderApp(seeded());
    await ready();
    await user.click(screen.getByRole('button', { name: /coffee beans/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    const d = confirmDialog();
    expect(d).toHaveTextContent('Coffee beans');
    expect(d).toHaveTextContent('−₹250.00');
    expect(within(d).getByRole('button', { name: /cancel/i })).toHaveFocus();
    await user.click(within(d).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(balance()).toBe('₹750.00');
  });

  it('removes its effect from balance and category totals and renumbers rows', async () => {
    const user = userEvent.setup();
    const repo = seeded();
    renderApp(repo);
    await ready();
    expect(spend(/food/i)).toBe('₹250.00');
    await user.click(screen.getByRole('button', { name: /coffee beans/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(within(confirmDialog()).getByRole('button', { name: /^delete$/i }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    expect(balance()).toBe('₹1,000.00');
    expect(spend(/food/i)).toBe('₹0.00');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]!).getAllByRole('cell')[0]).toHaveTextContent('1');
    expect((await repo.load()).transactions.map((t) => t.id)).toEqual(['one']);
    expect(await screen.findByText('The transaction was deleted.')).toBeInTheDocument();
  });

  it('deleting the last transaction shows the empty state again', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: [makeTx({ title: 'Solo' })] }));
    await ready();
    await user.click(screen.getByRole('button', { name: /solo/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(within(confirmDialog()).getByRole('button', { name: /^delete$/i }));
    expect(await screen.findByText('No transactions yet. Add your first one to get started.')).toBeInTheDocument();
  });

  it('a failed delete keeps the dialog and the transaction', async () => {
    const user = userEvent.setup();
    const repo = seeded();
    renderApp(repo);
    await ready();
    await user.click(screen.getByRole('button', { name: /coffee beans/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    repo.failNextWrite();
    await user.click(within(confirmDialog()).getByRole('button', { name: /^delete$/i }));
    expect(await within(confirmDialog()).findByRole('alert')).toBeInTheDocument();
    expect(balance()).toBe('₹750.00');
  });
});

describe('Stage 2: profile', () => {
  it('edits display name and avatar, defaulting to "Student" with initials', async () => {
    const user = userEvent.setup();
    renderApp();
    await ready();
    expect(screen.getByText('Student', { selector: 'strong' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /student/i }));
    const d = dialog(/edit profile/i);

    const name = within(d).getByLabelText(/display name/i);
    await user.clear(name);
    await user.click(within(d).getByRole('button', { name: /save profile/i }));
    expect(within(d).getByText('Enter a display name.')).toBeInTheDocument();

    await user.type(name, 'Asha');
    await user.click(within(d).getByRole('radio', { name: /fox/i }));
    await user.click(within(d).getByRole('button', { name: /save profile/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(screen.getByText('Asha', { selector: 'strong' })).toBeInTheDocument();
    expect(document.querySelector('.nav-profile .avatar')).toHaveTextContent('🦊');
    expect(await screen.findByText('Your profile was updated.')).toBeInTheDocument();
  });
});
