import { PROTOCOL_VERSION, type AnalyticsRequest, type AnalyticsResponse, type WorkerOutbound } from './types';
import { createAnalyticsWorker, type WorkerLike } from './workerFactory';

export type RuntimeStatus = 'idle' | 'starting' | 'ready' | 'failed';

interface Waiter {
  request: AnalyticsRequest;
  resolve: (response: AnalyticsResponse) => void;
}

const failure = (req: AnalyticsRequest, code: 'runtime' | 'superseded', message: string): AnalyticsResponse => ({
  protocolVersion: PROTOCOL_VERSION,
  requestId: req.requestId,
  dataRevision: req.dataRevision,
  ok: false,
  error: { code, message },
});

/**
 * Owns one analytics worker. At most one request is in flight; while it runs, newer requests
 * replace each other in a single queued slot (the replaced ones resolve as `superseded`).
 * Callers still check `requestId`/`dataRevision` before applying a response.
 */
export class AnalyticsClient {
  status: RuntimeStatus = 'idle';
  failureMessage: string | null = null;
  startupMs: number | null = null;
  lastComputeMs: number | null = null;

  private worker: WorkerLike | null = null;
  private inFlight: Waiter | null = null;
  private queued: Waiter | null = null;
  private listeners = new Set<() => void>();
  private disposed = false;

  constructor(private readonly factory: () => WorkerLike = createAnalyticsWorker) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setStatus(status: RuntimeStatus, message: string | null = null) {
    this.status = status;
    this.failureMessage = message;
    for (const l of this.listeners) l();
  }

  private readonly onMessage = (event: Event) => {
    const msg = (event as MessageEvent<WorkerOutbound>).data;
    if (msg.type === 'ready') {
      this.startupMs = msg.startupMs;
      this.setStatus('ready');
    } else if (msg.type === 'init-failed') {
      this.fail(msg.message || 'Python could not start.');
    } else if (msg.type === 'response') {
      const current = this.inFlight;
      if (!current || msg.response.requestId !== current.request.requestId) return; // a coalesced leftover
      this.inFlight = null;
      this.lastComputeMs = msg.computeMs;
      current.resolve(msg.response);
      this.pump();
    }
  };

  private readonly onError = (event: Event) => {
    const message = event instanceof ErrorEvent && event.message ? event.message : 'The analytics worker could not be loaded.';
    event.preventDefault?.();
    this.fail(message);
  };

  private fail(message: string) {
    for (const w of [this.inFlight, this.queued]) w?.resolve(failure(w.request, 'runtime', message));
    this.inFlight = this.queued = null;
    this.teardownWorker();
    this.setStatus('failed', message);
  }

  /** Creates the worker (if needed) and starts loading Python in the background. */
  start(): void {
    if (this.disposed || this.worker) return;
    try {
      this.worker = this.factory();
    } catch (err) {
      this.setStatus('failed', err instanceof Error ? err.message : 'The analytics worker could not be created.');
      return;
    }
    this.worker.addEventListener('message', this.onMessage);
    this.worker.addEventListener('error', this.onError);
    this.worker.addEventListener('messageerror', this.onError);
    this.setStatus('starting');
    this.worker.postMessage({ type: 'init' });
  }

  compute(request: AnalyticsRequest): Promise<AnalyticsResponse> {
    return new Promise((resolve) => {
      if (this.disposed) return resolve(failure(request, 'runtime', 'Analytics was closed.'));
      if (this.status === 'failed') return resolve(failure(request, 'runtime', this.failureMessage ?? 'Python could not start.'));
      this.start();
      const waiter = { request, resolve };
      if (this.queued) this.queued.resolve(failure(this.queued.request, 'superseded', 'Superseded by a newer request.'));
      this.queued = waiter;
      this.pump();
    });
  }

  private pump() {
    if (this.inFlight || !this.queued || !this.worker) return;
    this.inFlight = this.queued;
    this.queued = null;
    this.worker.postMessage({ type: 'compute', request: this.inFlight.request });
  }

  /** After a failure: throw the old worker away and start a fresh one. */
  retry(): void {
    this.teardownWorker();
    this.setStatus('idle');
    this.start();
  }

  /** Drops any queued/in-flight request (e.g. after a currency reset); their promises resolve as superseded. */
  cancelPending(): void {
    if (this.queued) this.queued.resolve(failure(this.queued.request, 'superseded', 'Cancelled.'));
    this.queued = null;
    // The in-flight one cannot be interrupted inside Python; its response is ignored by the caller.
  }

  private teardownWorker() {
    if (!this.worker) return;
    this.worker.removeEventListener('message', this.onMessage);
    this.worker.removeEventListener('error', this.onError);
    this.worker.removeEventListener('messageerror', this.onError);
    this.worker.terminate(); // also frees every Python object held by the worker
    this.worker = null;
  }

  dispose(): void {
    if (this.disposed) return;
    for (const w of [this.inFlight, this.queued]) w?.resolve(failure(w.request, 'superseded', 'Analytics was closed.'));
    this.inFlight = this.queued = null;
    this.teardownWorker();
    this.disposed = true;
    this.listeners.clear();
  }
}
