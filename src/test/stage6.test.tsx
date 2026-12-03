import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { toCsv } from '../lib/csv';
import { createIndexedDbRepository } from '../lib/idb';
import { formatMoney, parseRupees } from '../lib/money';
import { createMemoryRepository, defaultSettings } from '../lib/repository';
import { buildWorkbook } from '../lib/xlsx';
import { SCHEMA_VERSION } from '../types';
import { makeTx, renderApp } from './helpers';

const balance = () => screen.getByRole('region', { name: /current balance/i }).querySelector('.balance-amount')!.textContent;
const ready = () => waitFor(() => expect(screen.getByRole('button', { name: /\+ add transaction/i })).toBeEnabled());

describe('currency formatting & parsing', () => {
  it('formats INR with lakh grouping and USD with thousands grouping', () => {
    expect(formatMoney(1234567800, 'INR')).toBe('₹1,23,45,678.00');
    expect(formatMoney(1234567800, 'USD')).toBe('$12,345,678.00');
    expect(formatMoney(-125000, 'USD')).toBe('−$1,250.00');
    expect(formatMoney(500000, 'USD', { plus: true })).toBe('+$5,000.00');
  });
  it('accepts a $ or ₹ symbol when typing amounts', () => {
    expect(parseRupees('$1,250.50')).toEqual({ ok: true, paise: 125050 });
    expect(parseRupees('₹99')).toEqual({ ok: true, paise: 9900 });
  });
});

describe('currency setting UI', () => {
  const seed = () =>
    createMemoryRepository({
      transactions: [makeTx({ title: 'Lunch', amountPaise: 12000 }), makeTx({ title: 'Pay', amountPaise: 500000, direction: 'FROM' })],
      settings: { ...defaultSettings('light'), openingBalancePaise: 100000 },
    });

  async function toSettings(user: ReturnType<typeof userEvent.setup>) {
    await ready();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
  }

  it('offers exactly two options: rupees (default) and dollars', async () => {
    const user = userEvent.setup();
    renderApp();
    await toSettings(user);
    const group = screen.getByRole('group', { name: /^currency$/i });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('value'))).toEqual(['INR', 'USD']);
    expect(within(group).getByRole('radio', { name: /indian rupees/i })).toBeChecked();
    expect(within(group).getByRole('radio', { name: /us dollars/i })).not.toBeChecked();
  });

  it('shows a warning first; cancelling changes nothing', async () => {
    const user = userEvent.setup();
    renderApp(seed());
    await toSettings(user);
    await user.click(screen.getByRole('radio', { name: /us dollars/i }));
    const d = screen.getByRole('alertdialog', { name: /switch to us dollars/i });
    expect(d).toHaveTextContent(/cannot be undone/i);
    expect(d).toHaveTextContent('2 transactions');
    expect(d).toHaveTextContent(/opening balance/i);
    expect(within(d).getByRole('button', { name: /cancel/i })).toHaveFocus();
    await user.click(within(d).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('radio', { name: /indian rupees/i })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(balance()).toBe('₹5,880.00');
  });

  it('confirming resets transactions + opening balance and switches formatting to $', async () => {
    const user = userEvent.setup();
    const repo = seed();
    renderApp(repo);
    await toSettings(user);
    await user.click(screen.getByRole('radio', { name: /us dollars/i }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /erase data and switch/i }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await screen.findByText(/currency changed to us dollars/i)).toBeInTheDocument();

    const stored = await repo.load();
    expect(stored.transactions).toHaveLength(0);
    expect(stored.settings).toMatchObject({ currency: 'USD', openingBalancePaise: 0, displayName: 'Student' });
    expect(screen.getByLabelText(/opening balance \(\$\)/i, { selector: 'input' })).toHaveValue('0.00');

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(balance()).toBe('$0.00');
    expect(screen.getByText(/no transactions yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /\+ add transaction/i }));
    const form = screen.getByRole('dialog', { name: /add transaction/i });
    expect(form).toHaveTextContent('$');
    await user.type(within(form).getByLabelText(/transaction title/i), 'Coffee');
    await user.type(within(form).getByLabelText(/^amount/i), '1234.5');
    await user.type(within(form).getByLabelText(/counterparty/i), 'Cafe');
    await user.selectOptions(within(form).getByLabelText(/category/i), 'food');
    await user.click(within(form).getByRole('button', { name: /^add transaction$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(balance()).toBe('−$1,234.50');
  });

  it('a failed reset keeps all data and the old currency, and reports the error', async () => {
    const user = userEvent.setup();
    const repo = seed();
    renderApp(repo);
    await toSettings(user);
    await user.click(screen.getByRole('radio', { name: /us dollars/i }));
    repo.failNextWrite();
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /erase data and switch/i }));
    expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toHaveTextContent(/not saved/i);
    expect((await repo.load()).transactions).toHaveLength(2);
    expect((await repo.load()).settings?.currency).toBe('INR');
  });
});

describe('currency persistence & migration', () => {
  it('IndexedDB replaceAll clears every transaction and stores the new settings atomically', async () => {
    const repo = createIndexedDbRepository({ name: `cur-${Math.random()}` });
    await repo.putTransaction(makeTx({ id: 'a' }));
    await repo.putTransaction(makeTx({ id: 'b' }));
    await repo.replaceAll({ ...defaultSettings('dark'), currency: 'USD' });
    const loaded = await repo.load();
    expect(loaded.transactions).toEqual([]);
    expect(loaded.settings).toMatchObject({ currency: 'USD', theme: 'dark', schemaVersion: SCHEMA_VERSION });
  });

  it('migrates schema v1 data (no currency) to v2 as rupees without touching amounts', async () => {
    const name = `mig-${Math.random()}`;
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('transactions', { keyPath: 'id' });
        r.result.createObjectStore('meta');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const { currency: _drop, ...v1 } = { ...defaultSettings('light'), schemaVersion: 1, openingBalancePaise: 4200 };
    void _drop;
    await new Promise<void>((res) => {
      const tx = db.transaction(['meta', 'transactions'], 'readwrite');
      tx.objectStore('meta').put(v1, 'settings');
      tx.objectStore('transactions').put(makeTx({ id: 'old', amountPaise: 777 }));
      tx.oncomplete = () => res();
    });
    db.close();
    const loaded = await createIndexedDbRepository({ name }).load();
    expect(loaded.settings).toMatchObject({ currency: 'INR', schemaVersion: SCHEMA_VERSION, openingBalancePaise: 4200 });
    expect(loaded.transactions[0]!.amountPaise).toBe(777);
  });
});

describe('currency in exports', () => {
  const tx = [makeTx({ id: 'x', amountPaise: 12345, direction: 'TO' })];
  it('CSV headers name the active currency; amounts stay plain numbers', () => {
    const usd = toCsv(tx, 'USD').split('\r\n');
    expect(usd[0]).toContain('Amount (USD)');
    expect(usd[0]).toContain('Signed Amount (USD)');
    expect(usd[1]).toContain(',123.45,');
    expect(toCsv(tx).split('\r\n')[0]).toContain('Amount (INR)');
  });
  it('Excel uses a $ number format and USD headers', async () => {
    const buf = await buildWorkbook(tx, { openingBalancePaise: 0, currency: 'USD' }, '2026-12');
    const zip = await JSZip.loadAsync(buf);
    const styles = await zip.file('xl/styles.xml')!.async('string');
    expect(styles).toContain('&quot;$&quot;#,##0.00');
    expect(styles).not.toContain('₹');
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.getWorksheet('Transactions')!.getCell('E1').value).toBe('Amount (USD)');
    expect(wb.getWorksheet('Summary')!.getCell('B1').value).toBe('Amount (USD)');
  });
});
