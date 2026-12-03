import 'fake-indexeddb/auto';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createIndexedDbRepository } from '../lib/idb';
import { createMemoryRepository, defaultSettings } from '../lib/repository';
import { SCHEMA_VERSION } from '../types';
import { makeTx, renderApp } from './helpers';

let n = 0;
const freshName = () => `ledgerx-test-${++n}-${Math.random().toString(36).slice(2)}`;

const balance = () => screen.getByRole('region', { name: /current balance/i }).querySelector('.balance-amount')!.textContent;
async function ready() {
  await waitFor(() => expect(screen.getByRole('button', { name: /\+ add transaction/i })).toBeEnabled());
}

/** Writes raw records straight into the DB, bypassing the repository (for corruption/future-version cases). */
function rawDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('transactions', { keyPath: 'id' });
      req.result.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function rawPut(db: IDBDatabase, store: string, value: unknown, key?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

describe('Stage 3: IndexedDB repository', () => {
  it('starts empty and reports no saved settings (first visit)', async () => {
    const repo = createIndexedDbRepository({ name: freshName() });
    expect(await repo.load()).toEqual({ transactions: [], settings: null });
  });

  it('round-trips transactions and settings across new instances (a "restart")', async () => {
    const name = freshName();
    const a = createIndexedDbRepository({ name });
    const t = makeTx({ id: 'persist-1', title: 'நன்றி ☕ "quoted", comma', amountPaise: 12345 });
    await a.putTransaction(t);
    await a.putTransaction({ ...t, id: 'persist-2' });
    await a.deleteTransaction('persist-2');
    await a.putSettings({ ...defaultSettings('dark'), displayName: 'Asha', openingBalancePaise: -5000, avatarPreset: 'fox' });

    const b = createIndexedDbRepository({ name });
    const loaded = await b.load();
    expect(loaded.transactions).toEqual([t]);
    expect(loaded.settings).toMatchObject({ displayName: 'Asha', openingBalancePaise: -5000, avatarPreset: 'fox', theme: 'dark', schemaVersion: SCHEMA_VERSION });
  });

  it('put replaces by id (edit keeps one record)', async () => {
    const repo = createIndexedDbRepository({ name: freshName() });
    const t = makeTx({ id: 'same' });
    await repo.putTransaction(t);
    await repo.putTransaction({ ...t, title: 'Changed' });
    const { transactions } = await repo.load();
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.title).toBe('Changed');
  });

  it('rejects writes that cannot be stored instead of pretending they succeeded', async () => {
    const repo = createIndexedDbRepository({ name: freshName() });
    const bad = { ...makeTx(), poison: () => 1 } as never;
    await expect(repo.putTransaction(bad)).rejects.toBeDefined();
    expect((await repo.load()).transactions).toHaveLength(0);
  });

  it('ignores unreadable transaction records but keeps valid ones', async () => {
    const name = freshName();
    const db = await rawDb(name);
    await rawPut(db, 'transactions', makeTx({ id: 'good' }));
    await rawPut(db, 'transactions', { id: 'bad', title: 5 });
    db.close();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { transactions } = await createIndexedDbRepository({ name }).load();
    expect(transactions.map((t) => t.id)).toEqual(['good']);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('refuses data written by a newer schema rather than risk corrupting it', async () => {
    const name = freshName();
    const db = await rawDb(name);
    await rawPut(db, 'meta', { ...defaultSettings('light'), schemaVersion: SCHEMA_VERSION + 1 }, 'settings');
    db.close();
    await expect(createIndexedDbRepository({ name }).load()).rejects.toThrow(/newer version/i);
  });
});

describe('Stage 3: persistence through the app (PRD acceptance 11)', () => {
  it('transactions, profile, opening balance and theme survive a full restart', async () => {
    const name = freshName();
    document.documentElement.setAttribute('data-theme', 'light');
    localStorage.clear();
    const user = userEvent.setup();

    // ── session 1 ──
    const first = renderApp(createIndexedDbRepository({ name }));
    await ready();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const opening = screen.getByLabelText(/opening balance/i, { selector: 'input' });
    await user.clear(opening);
    await user.type(opening, '1000');
    await user.click(screen.getByRole('button', { name: /save opening balance/i }));
    await screen.findByText(/opening balance set/i);
    await user.click(screen.getByRole('radio', { name: /dark/i }));
    await user.click(screen.getByRole('button', { name: /student/i }));
    const profile = screen.getByRole('dialog', { name: /edit profile/i });
    const nameInput = within(profile).getByLabelText(/display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Meera');
    await user.click(within(profile).getByRole('button', { name: /save profile/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const d = screen.getByRole('dialog', { name: /add transaction/i });
    await user.type(within(d).getByLabelText(/transaction title/i), 'Persisted lunch');
    await user.type(within(d).getByLabelText(/^amount/i), '250.75');
    await user.type(within(d).getByLabelText(/counterparty/i), 'Mess');
    await user.selectOptions(within(d).getByLabelText(/category/i), 'food');
    await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(balance()).toBe('₹749.25');
    first.unmount();

    // ── "browser restart": new repository instance, theme attribute reset, localStorage hint wiped ──
    document.documentElement.setAttribute('data-theme', 'light');
    localStorage.clear();
    renderApp(createIndexedDbRepository({ name }));
    await ready();
    expect(balance()).toBe('₹749.25');
    expect(screen.getByRole('button', { name: /persisted lunch/i })).toBeInTheDocument();
    expect(screen.getByText('Meera', { selector: 'strong' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('shows a loading state, never a wrong balance, while data loads', async () => {
    const base = createMemoryRepository({ transactions: [makeTx({ direction: 'FROM', amountPaise: 777700 })] });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    renderApp({ ...base, load: async () => (await gate, base.load()) });
    expect(screen.getByRole('region', { name: /loading your balance/i })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('₹0.00')).toBeNull();
    release();
    await waitFor(() => expect(balance()).toBe('₹7,777.00'));
  });

  it('shows a clear, retryable error when storage cannot be opened', async () => {
    const base = createMemoryRepository();
    let fail = true;
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp({ ...base, load: async () => (fail ? Promise.reject(new Error('blocked')) : base.load()) });
    const alert = (await screen.findByText(/could not open its local storage/i)).closest('[role="alert"]') as HTMLElement;
    expect(alert).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ add transaction/i })).toBeDisabled();
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: /try again/i }));
    await ready();
    expect(balance()).toBe('₹0.00');
    err.mockRestore();
  });

  it('reports quota-exceeded writes with an actionable message and does not apply the change', async () => {
    const user = userEvent.setup();
    const base = createMemoryRepository();
    renderApp({
      ...base,
      putTransaction: () => Promise.reject(new DOMException('full', 'QuotaExceededError')),
    });
    await ready();
    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const d = screen.getByRole('dialog', { name: /add transaction/i });
    await user.type(within(d).getByLabelText(/transaction title/i), 'Big');
    await user.type(within(d).getByLabelText(/^amount/i), '1');
    await user.type(within(d).getByLabelText(/counterparty/i), 'X');
    await user.selectOptions(within(d).getByLabelText(/category/i), 'food');
    await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));
    expect(await within(d).findByRole('alert')).toHaveTextContent(/storage is full/i);
    expect(balance()).toBe('₹0.00');
  });

  it('a failed settings write (opening balance) shows the error and keeps the old balance', async () => {
    const user = userEvent.setup();
    const repo = createMemoryRepository();
    renderApp(repo);
    await ready();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const input = screen.getByLabelText(/opening balance/i, { selector: 'input' });
    await user.clear(input);
    await user.type(input, '500');
    repo.failNextWrite();
    await user.click(screen.getByRole('button', { name: /save opening balance/i }));
    expect(await screen.findByText(/not saved/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(balance()).toBe('₹0.00');
  });
});

describe.skipIf(typeof BroadcastChannel === 'undefined')('Stage 3: multiple tabs', () => {
  it('a change saved in another tab appears without reloading', async () => {
    const name = freshName();
    renderApp(createIndexedDbRepository({ name }));
    await ready();
    expect(balance()).toBe('₹0.00');

    const otherTab = createIndexedDbRepository({ name });
    await otherTab.putTransaction(makeTx({ id: 'from-other-tab', title: 'Added elsewhere', direction: 'FROM', amountPaise: 4200 }));

    await waitFor(() => expect(balance()).toBe('₹42.00'));
    expect(screen.getByRole('button', { name: /added elsewhere/i })).toBeInTheDocument();
  });
});
