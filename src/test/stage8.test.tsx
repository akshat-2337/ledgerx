import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createIndexedDbRepository } from '../lib/idb';
import { createMemoryRepository, defaultSettings } from '../lib/repository';
import { MAX_CATEGORIES, SCHEMA_VERSION, type CategoryDef } from '../types';
import { makeTx, renderApp } from './helpers';

const panel = () => screen.getByRole('region', { name: /current balance/i });
const ready = () => screen.findByRole('region', { name: /current balance/i });
const categoriesSection = () => screen.getByRole('region', { name: 'Categories' });

async function toSettings(user: ReturnType<typeof userEvent.setup>) {
  await ready();
  await user.click(screen.getByRole('button', { name: 'Settings' }));
}

async function addCategory(user: ReturnType<typeof userEvent.setup>, name: string) {
  const input = within(categoriesSection()).getByLabelText('New category name');
  await user.clear(input);
  await user.type(input, name);
  await user.click(within(categoriesSection()).getByRole('button', { name: /add category/i }));
}

describe('Stage 8: user-defined categories', () => {
  it('adds a category with a colour, persists it, and offers it when adding a transaction', async () => {
    const user = userEvent.setup();
    const { repo } = renderApp();
    await toSettings(user);
    await user.click(within(categoriesSection()).getByRole('radio', { name: 'Colour 4' }));
    await addCategory(user, 'Books');
    expect(await within(within(categoriesSection()).getByRole('list')).findByText('Books')).toBeInTheDocument();
    const stored = (await repo.load()).settings!;
    const books = stored.categories.find((c) => c.label === 'Books')!;
    expect(books.color).toBe('#e0446a');

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await user.click(await screen.findByRole('button', { name: /add transaction/i }));
    const select = screen.getByLabelText('Category');
    expect(within(select).getByRole('option', { name: 'Books' })).toBeInTheDocument();
  });

  it('rejects duplicate names and stops at the limit', async () => {
    const user = userEvent.setup();
    const extra: CategoryDef[] = Array.from({ length: MAX_CATEGORIES - 3 }, (_, i) => ({ id: `x${i}`, label: `Extra ${i}`, color: '#123456' }));
    renderApp(createMemoryRepository({ settings: { ...defaultSettings('light'), categories: [...defaultSettings('light').categories, ...extra.slice(0, -1)] } }));
    await toSettings(user);
    await addCategory(user, 'food');
    expect(await screen.findByText('You already have a category with that name.')).toBeInTheDocument();
    await addCategory(user, 'Last one');
    expect(await within(categoriesSection()).findByText(`${MAX_CATEGORIES} of ${MAX_CATEGORIES}`)).toBeInTheDocument();
    expect(within(categoriesSection()).getByLabelText('New category name')).toBeDisabled();
    expect(within(categoriesSection()).getByRole('button', { name: /add category/i })).toBeDisabled();
  });

  it('deleting a category keeps its transactions as Uncategorised', async () => {
    const user = userEvent.setup();
    const repo = createMemoryRepository({ transactions: [makeTx({ category: 'travel', title: 'Bus' })] });
    renderApp(repo);
    await toSettings(user);
    await user.click(within(categoriesSection()).getByRole('button', { name: 'Delete Travel' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/1 transaction uses it/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await screen.findByText('Category “Travel” deleted.');
    const s = (await repo.load()).settings!;
    expect(s.categories.map((c) => c.id)).toEqual(['food', 'miscellaneous']);
    expect(s.dashboardCategories).not.toContain('travel');
    expect((await repo.load()).transactions).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByText('Uncategorised')).toBeInTheDocument();
  });

  it('editing a category renames and recolours it everywhere, telling the user its transactions follow', async () => {
    const user = userEvent.setup();
    const repo = createMemoryRepository({ transactions: [makeTx({ category: 'travel', title: 'Bus' }), makeTx({ category: 'travel', title: 'Train' })] });
    renderApp(repo);
    await toSettings(user);
    await user.click(within(categoriesSection()).getByRole('button', { name: 'Edit Travel' }));
    const d = screen.getByRole('dialog', { name: 'Edit category' });
    expect(within(d).getByText(/update the tag on all 2 transactions/i)).toBeInTheDocument();
    const name = within(d).getByLabelText('Category name');
    await user.clear(name);
    await user.type(name, 'food');
    await user.click(within(d).getByRole('button', { name: 'Save changes' }));
    expect(await within(d).findByText('You already have a category with that name.')).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Commute');
    await user.click(within(d).getByRole('radio', { name: 'Colour 5' }));
    await user.click(within(d).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/The tag on 2 transactions was updated to match/)).toBeInTheDocument();

    const travel = (await repo.load()).settings!.categories.find((c) => c.id === 'travel')!;
    expect(travel).toMatchObject({ label: 'Commute', color: '#1f9d6b' });
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect((await screen.findAllByText(/Commute/)).length).toBeGreaterThanOrEqual(2);
  });

  it('the last category cannot be deleted', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ settings: { ...defaultSettings('light'), categories: [{ id: 'only', label: 'Only', color: '#123456' }] } }));
    await toSettings(user);
    expect(within(categoriesSection()).getByRole('button', { name: 'Delete Only' })).toBeDisabled();
  });
});

describe('Stage 8: dashboard category picker', () => {
  it('shows the chosen categories (max 3) on the balance card', async () => {
    const user = userEvent.setup();
    const base = defaultSettings('light');
    const repo = createMemoryRepository({
      settings: { ...base, categories: [...base.categories, { id: 'gym', label: 'Gym', color: '#1f9d6b' }] },
      transactions: [makeTx({ category: 'gym', amountPaise: 4500 })],
    });
    renderApp(repo);
    await ready();
    expect(within(panel()).queryByRole('heading', { name: /gym/i })).toBeNull();

    await user.click(within(panel()).getByRole('button', { name: /choose categories/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Dashboard categories' });
    const gym = within(dialog).getByRole('checkbox', { name: /gym/i });
    expect(gym).toBeDisabled(); // three already chosen
    await user.click(within(dialog).getByRole('checkbox', { name: /travel/i }));
    expect(gym).toBeEnabled();
    await user.click(gym);
    expect(within(dialog).getByRole('checkbox', { name: /travel/i })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const card = (await within(panel()).findByRole('heading', { name: /gym/i })).closest('li')!;
    expect(within(card).getByText('₹45.00')).toBeInTheDocument();
    expect(within(panel()).queryByRole('heading', { name: /travel/i })).toBeNull();
    expect((await repo.load()).settings!.dashboardCategories).toEqual(['food', 'miscellaneous', 'gym']);
  });
});

describe('Stage 8: migration', () => {
  it('v2 settings gain the three built-in categories, all on the dashboard', async () => {
    const name = `ledgerx-v2-${Math.random()}`;
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('transactions', { keyPath: 'id' });
        r.result.createObjectStore('meta');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const { categories: _c, dashboardCategories: _d, ...v2 } = { ...defaultSettings('light'), schemaVersion: 2 };
    void _c;
    void _d;
    await new Promise<void>((res) => {
      const tx = db.transaction(['meta'], 'readwrite');
      tx.objectStore('meta').put(v2, 'settings');
      tx.oncomplete = () => res();
    });
    db.close();
    const loaded = await createIndexedDbRepository({ name }).load();
    expect(loaded.settings).toMatchObject({ schemaVersion: SCHEMA_VERSION, dashboardCategories: ['food', 'travel', 'miscellaneous'] });
    expect(loaded.settings!.categories.map((c) => c.label)).toEqual(['Food', 'Travel', 'Miscellaneous']);
  });
});
