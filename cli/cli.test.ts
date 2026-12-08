import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { toCsv } from '../src/lib/csv.ts';
import { defaultCategories } from '../src/lib/categories.ts';
import type { Transaction } from '../src/types.ts';
import { importCsv, parseCsv } from './importCsv.ts';
import { parseArgs, parseDateInput, cleanPath } from './parse.ts';
import { loadLedger, saveLedger, emptyLedger, LedgerFileError } from './store.ts';
import { stripAnsi, width, truncate } from './term.ts';

const now = new Date(2026, 11, 8, 12);

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: 'a1',
  title: 'Masala chai',
  amountPaise: 12000,
  direction: 'TO',
  counterparty: 'Chai Point',
  category: 'food',
  transactionDate: '2026-12-08',
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
  ...over,
});

describe('parseArgs', () => {
  it('splits command, positionals and flags', () => {
    expect(parseArgs(['add', '120', 'Masala', 'chai', '--to', 'Chai Point', '--cat=food'])).toEqual({
      command: 'add',
      positional: ['120', 'Masala', 'chai'],
      flags: { to: 'Chai Point', cat: 'food' },
    });
  });
  it('treats a flag followed by another flag as boolean', () => {
    expect(parseArgs(['list', '--all', '--limit', '5']).flags).toEqual({ all: true, limit: '5' });
  });
});

describe('parseDateInput', () => {
  it.each([
    ['today', '2026-12-08'],
    ['', '2026-12-08'],
    ['yesterday', '2026-12-07'],
    ['-8', '2026-11-30'],
    ['25/11/2026', '2026-11-25'],
    ['1/12', '2026-12-01'],
    ['2026-02-28', '2026-02-28'],
  ])('%s → %s', (raw, want) => {
    expect(parseDateInput(raw, now)).toEqual({ ok: true, date: want });
  });
  it('refuses future and impossible dates', () => {
    expect(parseDateInput('2026-12-09', now).ok).toBe(false);
    expect(parseDateInput('31/02/2026', now).ok).toBe(false);
    expect(parseDateInput('soon', now).ok).toBe(false);
  });
  it('strips drag-and-drop quotes from paths', () => {
    expect(cleanPath('  "C:\\My Files\\a.csv" ')).toBe('C:\\My Files\\a.csv');
  });
});

describe('CSV import', () => {
  it('parses quoted fields with commas, quotes and newlines', () => {
    expect(parseCsv('a,"b, c","say ""hi""","x\r\ny"\r\n1,2,3,4\r\n')).toEqual([
      ['a', 'b, c', 'say "hi"', 'x\r\ny'],
      ['1', '2', '3', '4'],
    ]);
  });

  it('round-trips a LedgerX export and skips duplicates', () => {
    const cats = defaultCategories();
    const txs = [tx(), tx({ id: 'b2', title: '=SUM(A1)', direction: 'FROM', amountPaise: 500000, counterparty: 'Mom', category: 'miscellaneous' })];
    const csv = toCsv(txs, 'INR', cats);

    const fresh = importCsv(csv, [], cats, now);
    expect(fresh.added).toBe(2);
    expect(fresh.fileCurrency).toBe('INR');
    const back = fresh.transactions.find((t) => t.id === 'b2')!;
    expect(back.title).toBe('=SUM(A1)'); // formula guard undone
    expect(back.amountPaise).toBe(500000);
    expect(back.category).toBe('miscellaneous'); // "🎒 Miscellaneous" matched by label

    const again = importCsv(csv, fresh.transactions, cats, now);
    expect(again.added).toBe(0);
    expect(again.skippedDuplicates).toBe(2);
  });

  it('creates a missing category and rejects bad rows', () => {
    const header = 'Index No.,Transaction ID,Transaction Date,Transaction Title,Amount (USD),Direction,Counterparty,Category,Signed Amount (USD)';
    const csv = `${header}\n1,x1,2026-12-01,Rent,900.00,TO,Landlord,Housing,-900.00\n2,x2,2026-13-01,Bad,1,TO,X,Food,-1\n`;
    const r = importCsv(csv, [], defaultCategories(), now);
    expect(r.added).toBe(1);
    expect(r.fileCurrency).toBe('USD');
    expect(r.categories.map((c) => c.label)).toContain('Housing');
    expect(r.errors).toHaveLength(1);
  });

  it('rejects a file that is not a LedgerX export', () => {
    expect(importCsv('foo,bar\n1,2\n', [], defaultCategories(), now).errors[0]).toMatch(/not a LedgerX CSV/);
  });
});

describe('ledger file', () => {
  it('saves and loads, and starts empty when missing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerx-'));
    const file = path.join(dir, 'ledger.json');
    expect(loadLedger(file).transactions).toEqual([]);
    const l = emptyLedger();
    l.transactions.push(tx());
    l.settings.displayName = 'Riya';
    saveLedger(l, file);
    const back = loadLedger(file);
    expect(back.transactions).toEqual([tx()]);
    expect(back.settings.displayName).toBe('Riya');
    fs.rmSync(dir, { recursive: true });
  });

  it('refuses broken or newer files instead of overwriting them', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerx-'));
    const file = path.join(dir, 'ledger.json');
    fs.writeFileSync(file, '{oops');
    expect(() => loadLedger(file)).toThrow(LedgerFileError);
    fs.writeFileSync(file, JSON.stringify({ fileVersion: 99 }));
    expect(() => loadLedger(file)).toThrow(/newer/);
    fs.rmSync(dir, { recursive: true });
  });
});

describe('terminal text helpers', () => {
  it('measures without ANSI codes and counts wide characters', () => {
    expect(width('\x1b[92m₹120\x1b[39m')).toBe(4);
    expect(width('🍔a')).toBe(3);
    expect(stripAnsi('\x1b[1mhi\x1b[22m')).toBe('hi');
    expect(truncate('Chai Point Koramangala', 10)).toBe('Chai Poin…');
  });
});
