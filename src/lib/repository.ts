import { defaultCategories } from './categories';
import { DEFAULT_DISPLAY_NAME, SCHEMA_VERSION, type Settings, type Theme, type Transaction } from '../types';

export interface LoadedData {
  transactions: Transaction[];
  /** null when nothing has been saved yet (first visit). */
  settings: Settings | null;
}

/** Everything the app persists. Every method rejects if the write/read genuinely failed. */
export interface Repository {
  load(): Promise<LoadedData>;
  putTransaction(t: Transaction): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  putSettings(s: Settings): Promise<void>;
  /** Atomically deletes EVERY transaction and stores `s` (used when the currency changes). */
  replaceAll(s: Settings): Promise<void>;
  /** Notifies when ANOTHER tab changed the data. Returns an unsubscribe function. */
  subscribe?(onExternalChange: () => void): () => void;
}

export function defaultSettings(theme: Theme): Settings {
  return {
    displayName: DEFAULT_DISPLAY_NAME,
    avatarPreset: null,
    theme,
    currency: 'INR',
    openingBalancePaise: 0,
    categories: defaultCategories(),
    dashboardCategories: ['food', 'travel', 'miscellaneous'],
    schemaVersion: SCHEMA_VERSION,
  };
}

/** Volatile repository used by tests (and as a fallback seam). */
export function createMemoryRepository(seed?: Partial<LoadedData>): Repository & { failNextWrite(): void } {
  const txs = new Map<string, Transaction>((seed?.transactions ?? []).map((t) => [t.id, t]));
  let settings: Settings | null = seed?.settings ?? null;
  let failNext = false;
  const maybeFail = () => {
    if (failNext) {
      failNext = false;
      throw new Error('Simulated storage failure');
    }
  };
  return {
    failNextWrite: () => {
      failNext = true;
    },
    async load() {
      return { transactions: [...txs.values()], settings };
    },
    async putTransaction(t) {
      maybeFail();
      txs.set(t.id, t);
    },
    async deleteTransaction(id) {
      maybeFail();
      txs.delete(id);
    },
    async putSettings(s) {
      maybeFail();
      settings = s;
    },
    async replaceAll(s) {
      maybeFail();
      txs.clear();
      settings = s;
    },
  };
}
