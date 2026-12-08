import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from '../../state/store';
import { useToday } from '../hooks';
import type { AnalyticsClient, RuntimeStatus } from './client';
import { PROTOCOL_VERSION, type AnalyticsError, type AnalyticsFilters, type AnalyticsRequest, type AnalyticsResult } from './types';

export interface AnalyticsView {
  /** Store not loaded yet. */
  storeLoading: boolean;
  runtime: RuntimeStatus;
  /** A request is outstanding (initial or recalculation). */
  calculating: boolean;
  /** Latest result for the CURRENT currency, possibly for older filters/data (see `fresh`). */
  result: AnalyticsResult | null;
  /** `result` matches the current data revision and filters exactly: safe to export and interact with. */
  fresh: boolean;
  error: AnalyticsError | null;
  dataRevision: number;
  today: string;
  retry(): void;
}

interface Applied {
  result: AnalyticsResult;
  revision: number;
  filters: AnalyticsFilters;
}

/**
 * Bridges the store and filters to the Python worker. A data revision increases whenever anything
 * the engine reads changes (transactions, category labels/colours, currency, today's date), and a
 * response is applied only if it answers the latest request for the latest revision.
 */
export function useAnalytics(client: AnalyticsClient, filters: AnalyticsFilters): AnalyticsView {
  const { status, transactions, settings } = useStore();
  const today = useToday();
  const { categories, currency } = settings;

  const snapshot = useMemo(() => ({ transactions, categories, currency, today }), [transactions, categories, currency, today]);
  const revisionRef = useRef<{ snapshot: typeof snapshot | null; revision: number }>({ snapshot: null, revision: 0 });
  if (revisionRef.current.snapshot !== snapshot) {
    revisionRef.current = { snapshot, revision: revisionRef.current.revision + 1 };
  }
  const dataRevision = revisionRef.current.revision;

  const runtime = useSyncExternalStore(
    useCallback((cb) => client.subscribe(cb), [client]),
    () => client.status,
  );

  const [applied, setApplied] = useState<Applied | null>(null);
  const [error, setError] = useState<{ error: AnalyticsError; revision: number; filters: AnalyticsFilters } | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requestSeq = useRef(0);

  // A currency switch deletes every transaction: never show the old currency's numbers, even briefly.
  const lastCurrency = useRef(currency);
  if (lastCurrency.current !== currency) {
    lastCurrency.current = currency;
    client.cancelPending();
  }

  useEffect(() => {
    client.start();
  }, [client]);

  useEffect(() => {
    if (status !== 'ready') return;
    const requestId = ++requestSeq.current;
    const request: AnalyticsRequest = {
      protocolVersion: PROTOCOL_VERSION,
      requestId,
      dataRevision,
      today: snapshot.today,
      currency: snapshot.currency,
      categories: snapshot.categories.map(({ id, label, color, emoji }) => ({ id, label, color, ...(emoji ? { emoji } : {}) })),
      // Only the fields the engine needs: no profile, avatar or opening balance.
      transactions: snapshot.transactions.map((t) => ({
        id: t.id,
        title: t.title,
        amountPaise: t.amountPaise,
        direction: t.direction,
        counterparty: t.counterparty,
        category: t.category,
        transactionDate: t.transactionDate,
        createdAt: t.createdAt,
      })),
      filters,
    };
    setCalculating(true);
    let active = true;
    void client.compute(request).then((response) => {
      if (!active || response.requestId !== requestSeq.current || response.dataRevision !== revisionRef.current.revision) return;
      setCalculating(false);
      if (response.ok) {
        setApplied({ result: response.result, revision: dataRevision, filters });
        setError(null);
      } else if (response.error.code !== 'superseded') {
        setError({ error: response.error, revision: dataRevision, filters });
      }
    });
    return () => {
      active = false;
    };
  }, [client, status, snapshot, dataRevision, filters, attempt]);

  const retry = useCallback(() => {
    client.retry();
    setError(null);
    setAttempt((n) => n + 1);
  }, [client]);

  const sameCurrency = applied && applied.result.currency === currency ? applied : null;
  const fresh = !!sameCurrency && sameCurrency.revision === dataRevision && sameCurrency.filters === filters && !calculating;
  const currentError = error && error.revision === dataRevision && error.filters === filters ? error.error : null;

  return {
    storeLoading: status === 'loading',
    runtime,
    calculating,
    result: sameCurrency?.result ?? null,
    fresh,
    error: currentError,
    dataRevision,
    today,
    retry,
  };
}
