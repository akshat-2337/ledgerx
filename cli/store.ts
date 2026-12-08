/**
 * The CLI's storage: one JSON file, by default %APPDATA%\LedgerX\ledger.json.
 * The web app keeps its data in the browser's IndexedDB, which a terminal cannot reach,
 * so the CLI has its own ledger; move data across with CSV export/import.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isCategoryDef } from '../src/lib/categories.ts';
import { defaultSettings } from '../src/lib/repository.ts';
import { SCHEMA_VERSION, type Settings, type Transaction, type TransactionInput } from '../src/types.ts';

export const FILE_VERSION = 1;

export interface Ledger {
  settings: Settings;
  transactions: Transaction[];
}

interface LedgerFile {
  app: 'ledgerx-cli';
  fileVersion: number;
  settings: Settings;
  transactions: Transaction[];
}

/** LEDGERX_HOME overrides the folder (handy for tests and for keeping a second ledger). */
export function dataDir(): string {
  if (process.env.LEDGERX_HOME) return path.resolve(process.env.LEDGERX_HOME);
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(base, 'LedgerX');
}

export const dataFile = () => path.join(dataDir(), 'ledger.json');

export class LedgerFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerFileError';
  }
}

export function isTransaction(v: unknown): v is Transaction {
  if (typeof v !== 'object' || v === null) return false;
  const t = v as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    typeof t.title === 'string' &&
    typeof t.amountPaise === 'number' &&
    Number.isSafeInteger(t.amountPaise) &&
    t.amountPaise > 0 &&
    (t.direction === 'TO' || t.direction === 'FROM') &&
    typeof t.counterparty === 'string' &&
    typeof t.category === 'string' &&
    t.category.length > 0 &&
    typeof t.transactionDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(t.transactionDate) &&
    typeof t.createdAt === 'string' &&
    typeof t.updatedAt === 'string'
  );
}

function isSettings(v: unknown): v is Settings {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.displayName === 'string' &&
    (s.currency === 'INR' || s.currency === 'USD') &&
    typeof s.openingBalancePaise === 'number' &&
    Number.isSafeInteger(s.openingBalancePaise) &&
    Array.isArray(s.categories) &&
    s.categories.length > 0 &&
    s.categories.every(isCategoryDef)
  );
}

export function emptyLedger(): Ledger {
  return { settings: defaultSettings('dark'), transactions: [] };
}

export function loadLedger(file = dataFile()): Ledger {
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return emptyLedger();
    throw e;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^﻿/, ''));
  } catch {
    throw new LedgerFileError(`${file} is not valid JSON. Fix or move it, then try again.`);
  }
  const f = parsed as Partial<LedgerFile>;
  if (typeof f.fileVersion === 'number' && f.fileVersion > FILE_VERSION) {
    throw new LedgerFileError(`${file} was written by a newer LedgerX CLI. Update LedgerX to open it.`);
  }
  if (!isSettings(f.settings) || !Array.isArray(f.transactions)) {
    throw new LedgerFileError(`${file} does not look like a LedgerX ledger.`);
  }
  const settings: Settings = {
    ...defaultSettings('dark'),
    ...f.settings,
    dashboardCategories: Array.isArray(f.settings.dashboardCategories) ? f.settings.dashboardCategories : [],
    schemaVersion: SCHEMA_VERSION,
  };
  return { settings, transactions: f.transactions.filter(isTransaction) };
}

/** Writes to a temporary file first, then renames, so a crash never leaves half a ledger. */
export function saveLedger(ledger: Ledger, file = dataFile()): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body: LedgerFile = { app: 'ledgerx-cli', fileVersion: FILE_VERSION, settings: ledger.settings, transactions: ledger.transactions };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

export function newTransaction(input: TransactionInput, now = new Date()): Transaction {
  const stamp = now.toISOString();
  return { ...input, id: randomUUID(), createdAt: stamp, updatedAt: stamp };
}

export const newCategoryId = () => `cat-${randomUUID().slice(0, 8)}`;
