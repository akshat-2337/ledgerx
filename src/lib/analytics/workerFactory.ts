/** Minimal surface of a Worker the client needs; tests substitute a fake. */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(type: 'message' | 'error' | 'messageerror', listener: (event: Event) => void): void;
  removeEventListener(type: 'message' | 'error' | 'messageerror', listener: (event: Event) => void): void;
}

/** Vite bundles the worker as a separate module chunk; it is only fetched when Analytics opens. */
export function createAnalyticsWorker(): WorkerLike {
  return new Worker(new URL('../../workers/analytics.worker.ts', import.meta.url), {
    type: 'module',
    name: 'ledgerx-analytics',
  });
}
