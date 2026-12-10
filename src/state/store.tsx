import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { computeTotals, TotalsOverflowError } from '../lib/calc';
import { defaultSettings, type Repository } from '../lib/repository';
import { applyTheme, currentTheme } from '../lib/theme';
import type { Currency, Settings, Transaction, TransactionInput } from '../types';

export type Status = 'loading' | 'ready' | 'error';
export type ActionResult = { ok: true } | { ok: false; error: string };

export interface Store {
  status: Status;
  loadError: string | null;
  transactions: Transaction[];
  settings: Settings;
  retryLoad(): void;
  addTransaction(input: TransactionInput): Promise<ActionResult>;
  updateTransaction(id: string, input: TransactionInput): Promise<ActionResult>;
  deleteTransaction(id: string): Promise<ActionResult>;
  updateSettings(patch: Partial<Omit<Settings, 'schemaVersion' | 'currency'>>): Promise<ActionResult>;
  /** Switches currency and, because amounts are not comparable, DELETES all transactions and the opening balance. */
  changeCurrency(currency: Currency): Promise<ActionResult>;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
}

function newId(): string {
  // randomUUID only exists in secure contexts (https / localhost); fall back for plain-http LAN use.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function describe(err: unknown): string {
  if (err instanceof TotalsOverflowError) return err.message;
  if (err instanceof DOMException && err.name === 'QuotaExceededError') {
    return 'Browser storage is full. Free up space or export your data, then try again.';
  }
  return 'Could not save to this browser’s storage. Your changes were not saved — please try again.';
}

export function StoreProvider({ repository, children }: { repository: Repository; children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [settings, setSettings] = useState<Settings>(() => defaultSettings(currentTheme()));

  // Latest committed values, readable from queued operations.
  const txRef = useRef(transactions);
  const settingsRef = useRef(settings);
  txRef.current = transactions;
  settingsRef.current = settings;

  // Writes run one at a time so rapid actions cannot interleave.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(job, job);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    repository.load().then(
      (data) => {
        if (cancelled) return;
        const loaded = data.settings ?? defaultSettings(currentTheme());
        applyTheme(loaded.theme);
        setTransactions(data.transactions);
        setSettings(loaded);
        setLoadError(null);
        setStatus('ready');
      },
      (err: unknown) => {
        if (cancelled) return;
        console.error('LedgerX: failed to load local data', err);
        setLoadError(
          'LedgerX could not open its local storage. Private browsing or blocked site data can cause this.',
        );
        setStatus('error');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [repository, loadAttempt]);

  // Another tab changed the data: silently adopt it. Never leaves a half-applied state because
  // each load is a single consistent read.
  useEffect(() => {
    if (status !== 'ready' || !repository.subscribe) return;
    return repository.subscribe(() => {
      enqueue(async () => {
        try {
          const data = await repository.load();
          setTransactions(data.transactions);
          if (data.settings) {
            if (data.settings.theme !== settingsRef.current.theme) applyTheme(data.settings.theme);
            setSettings(data.settings);
          }
        } catch (err) {
          console.error('LedgerX: could not refresh from another tab', err);
        }
      });
    });
  }, [status, repository, enqueue]);

  const addTransaction = useCallback<Store['addTransaction']>(
    (input) =>
      enqueue(async () => {
        const now = new Date().toISOString();
        const record: Transaction = { ...input, id: newId(), createdAt: now, updatedAt: now };
        try {
          computeTotals([...txRef.current, record], settingsRef.current.openingBalancePaise);
          await repository.putTransaction(record);
        } catch (err) {
          return { ok: false, error: describe(err) } as const;
        }
        setTransactions((prev) => [...prev, record]);
        return { ok: true } as const;
      }),
    [enqueue, repository],
  );

  const updateTransaction = useCallback<Store['updateTransaction']>(
    (id, input) =>
      enqueue(async () => {
        const existing = txRef.current.find((t) => t.id === id);
        if (!existing) return { ok: false, error: 'This transaction no longer exists.' } as const;
        const record: Transaction = { ...existing, ...input, updatedAt: new Date().toISOString() };
        try {
          computeTotals(
            txRef.current.map((t) => (t.id === id ? record : t)),
            settingsRef.current.openingBalancePaise,
          );
          await repository.putTransaction(record);
        } catch (err) {
          return { ok: false, error: describe(err) } as const;
        }
        setTransactions((prev) => prev.map((t) => (t.id === id ? record : t)));
        return { ok: true } as const;
      }),
    [enqueue, repository],
  );

  const deleteTransaction = useCallback<Store['deleteTransaction']>(
    (id) =>
      enqueue(async () => {
        try {
          await repository.deleteTransaction(id);
        } catch (err) {
          return { ok: false, error: describe(err) } as const;
        }
        setTransactions((prev) => prev.filter((t) => t.id !== id));
        return { ok: true } as const;
      }),
    [enqueue, repository],
  );

  const updateSettings = useCallback<Store['updateSettings']>(
    (patch) =>
      enqueue(async () => {
        const next: Settings = { ...settingsRef.current, ...patch };
        try {
          computeTotals(txRef.current, next.openingBalancePaise);
          await repository.putSettings(next);
        } catch (err) {
          return { ok: false, error: describe(err) } as const;
        }
        if (next.theme !== settingsRef.current.theme) applyTheme(next.theme);
        setSettings(next);
        return { ok: true } as const;
      }),
    [enqueue, repository],
  );

  const changeCurrency = useCallback<Store['changeCurrency']>(
    (currency) =>
      enqueue(async () => {
        const next: Settings = { ...settingsRef.current, currency, openingBalancePaise: 0 };
        try {
          await repository.replaceAll(next); // one atomic write: all-or-nothing
        } catch (err) {
          return { ok: false, error: describe(err) } as const;
        }
        setTransactions([]);
        setSettings(next);
        return { ok: true } as const;
      }),
    [enqueue, repository],
  );

  const value = useMemo<Store>(
    () => ({
      status,
      loadError,
      transactions,
      settings,
      retryLoad: () => setLoadAttempt((n) => n + 1),
      addTransaction,
      updateTransaction,
      deleteTransaction,
      updateSettings,
      changeCurrency,
    }),
    [status, loadError, transactions, settings, addTransaction, updateTransaction, deleteTransaction, updateSettings, changeCurrency],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
