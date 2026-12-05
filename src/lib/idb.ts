import { SCHEMA_VERSION, type Settings, type Transaction } from '../types';
import { defaultCategories, isCategoryDef } from './categories';
import type { LoadedData, Repository } from './repository';

/** IndexedDB structure version (bumped when stores/indexes change). Distinct from the data schemaVersion. */
const DB_VERSION = 1;
const TX_STORE = 'transactions';
const META_STORE = 'meta';
const SETTINGS_KEY = 'settings';

export class NewerDataError extends Error {
  constructor() {
    super('This browser holds LedgerX data from a newer version of the app. Update LedgerX to open it.');
    this.name = 'NewerDataError';
  }
}

function isTransaction(v: unknown): v is Transaction {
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

type StoredSettings = Omit<Settings, 'currency' | 'categories' | 'dashboardCategories'> &
  Partial<Pick<Settings, 'currency' | 'categories' | 'dashboardCategories'>>;

function isSettings(v: unknown): v is StoredSettings {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.displayName === 'string' &&
    (s.avatarPreset === null || typeof s.avatarPreset === 'string') &&
    (s.theme === 'light' || s.theme === 'dark') &&
    (s.currency === undefined || s.currency === 'INR' || s.currency === 'USD') && // absent in schema v1

    (s.categories === undefined || (Array.isArray(s.categories) && s.categories.length > 0 && s.categories.every(isCategoryDef))) && // absent before v3
    (s.dashboardCategories === undefined ||
      (Array.isArray(s.dashboardCategories) && s.dashboardCategories.every((id) => typeof id === 'string'))) &&
    typeof s.openingBalancePaise === 'number' &&
    Number.isSafeInteger(s.openingBalancePaise) &&
    typeof s.schemaVersion === 'number'
  );
}

/**
 * Upgrade hook. Add a `case` per DB_VERSION bump; never edit an old case.
 * (Data-shape migrations belong in `migrateSettings` below, keyed on schemaVersion.)
 */
function upgrade(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    db.createObjectStore(TX_STORE, { keyPath: 'id' });
    db.createObjectStore(META_STORE);
  }
}

/** Brings stored settings up to the current schema. Throws if they are from the future. */
function migrateSettings(s: StoredSettings): Settings {
  if (s.schemaVersion > SCHEMA_VERSION) throw new NewerDataError();
  // v1 -> v2: every v1 user was on rupees. v2 -> v3: the three built-in categories, all on the dashboard.
  const categories = s.categories ?? defaultCategories();
  return {
    ...s,
    currency: s.currency ?? 'INR',
    categories,
    dashboardCategories: s.dashboardCategories ?? categories.slice(0, 3).map((c) => c.id),
    schemaVersion: SCHEMA_VERSION,
  };
}

export interface IndexedDbRepositoryOptions {
  /** Database name; tests use a unique one per case. */
  name?: string;
}

export function createIndexedDbRepository(
  options: IndexedDbRepositoryOptions = {},
): Repository {
  const name = options.name ?? 'ledgerx';
  const channelName = `${name}-changes`;
  let dbPromise: Promise<IDBDatabase> | null = null;

  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : null;
  const notifyOthers = () => {
    try {
      channel?.postMessage('changed');
    } catch {
      /* best effort: other tabs just stay stale until reload */
    }
  };

  function open(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is not available in this browser.'));
        return;
      }
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(name, DB_VERSION);
      } catch (err) {
        reject(err);
        return;
      }
      request.onupgradeneeded = (event) => upgrade(request.result, event.oldVersion);
      request.onblocked = () => reject(new Error('LedgerX is open in another tab that must be reloaded first.'));
      request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB.'));
      request.onsuccess = () => {
        const db = request.result;
        // Let a newer tab upgrade the schema, and re-open lazily if the browser drops the connection.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
    });
    // A failed open must be retryable.
    dbPromise.catch(() => {
      dbPromise = null;
    });
    return dbPromise;
  }

  /**
   * Runs `work` inside one transaction and settles only when the transaction has COMPLETED
   * (committed), not merely when the request succeeded. Aborts (quota, disk errors) reject.
   */
  async function run(
    stores: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => IDBRequest | IDBRequest[] | void,
  ): Promise<unknown[]> {
    const db = await open();
    return new Promise<unknown[]>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = mode === 'readwrite' ? db.transaction(stores, mode, { durability: 'strict' }) : db.transaction(stores, mode);
      } catch (err) {
        reject(err);
        return;
      }
      let requests: IDBRequest[] = [];
      try {
        const made = work(tx);
        requests = made ? (Array.isArray(made) ? made : [made]) : [];
      } catch (err) {
        try {
          tx.abort();
        } catch {
          /* already finished */
        }
        reject(err);
        return;
      }
      tx.oncomplete = () => resolve(requests.map((r) => r.result));
      tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
      tx.onerror = () => {
        /* surfaced through onabort */
      };
    });
  }

  return {
    async load(): Promise<LoadedData> {
      const [rawTx, rawSettings] = await run([TX_STORE, META_STORE], 'readonly', (tx) => [
        tx.objectStore(TX_STORE).getAll(),
        tx.objectStore(META_STORE).get(SETTINGS_KEY),
      ]);

      const transactions: Transaction[] = [];
      let skipped = 0;
      for (const record of rawTx as unknown[]) {
        if (isTransaction(record)) transactions.push(record);
        else skipped += 1;
      }
      // Malformed records are left untouched in the database; we just refuse to compute with them.
      if (skipped > 0) console.warn(`LedgerX: ignored ${skipped} unreadable transaction record(s).`);

      let settings: Settings | null = null;
      if (rawSettings !== undefined) {
        if (!isSettings(rawSettings)) throw new Error('Stored LedgerX settings are unreadable.');
        settings = migrateSettings(rawSettings);
      }
      return { transactions, settings };
    },

    async putTransaction(t) {
      await run([TX_STORE], 'readwrite', (tx) => tx.objectStore(TX_STORE).put(t));
      notifyOthers();
    },

    async deleteTransaction(id) {
      await run([TX_STORE], 'readwrite', (tx) => tx.objectStore(TX_STORE).delete(id));
      notifyOthers();
    },

    async putSettings(s) {
      await run([META_STORE], 'readwrite', (tx) => tx.objectStore(META_STORE).put(s, SETTINGS_KEY));
      notifyOthers();
    },

    async replaceAll(s) {
      await run([TX_STORE, META_STORE], 'readwrite', (tx) => {
        tx.objectStore(TX_STORE).clear();
        return tx.objectStore(META_STORE).put(s, SETTINGS_KEY);
      });
      notifyOthers();
    },

    subscribe(onExternalChange) {
      if (!channel) return () => {};
      const handler = () => onExternalChange();
      channel.addEventListener('message', handler);
      return () => channel.removeEventListener('message', handler);
    },
  };
}
