/// <reference lib="webworker" />
/**
 * Analytics Web Worker: hosts Pyodide and the LedgerX Python engine off the main thread.
 *
 * - One runtime initialisation promise per worker.
 * - Python execution is serialised; superseded queued requests are coalesced (only the newest runs).
 * - Data crosses into Python only as a JSON string argument to a fixed function, never as code.
 * - The runtime loads from this app's own origin (`${BASE_URL}pyodide/`), never a CDN.
 */
import type { PyodideAPI } from 'pyodide';
import analyticsSource from '../python/analytics.py?raw';
import type { AnalyticsRequest, AnalyticsResponse, WorkerInbound, WorkerOutbound } from '../lib/analytics/types';
import { PROTOCOL_VERSION } from '../lib/analytics/types';

declare const self: DedicatedWorkerGlobalScope;

interface Engine {
  compute(text: string): string;
}

const post = (msg: WorkerOutbound) => self.postMessage(msg);

function runtimeURL(): string {
  return new URL(`${import.meta.env.BASE_URL}pyodide/`, self.location.href).href;
}

let enginePromise: Promise<Engine> | null = null;

function init(): Promise<Engine> {
  enginePromise ??= (async () => {
    const started = performance.now();
    const indexURL = runtimeURL();
    const { loadPyodide } = (await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`)) as {
      loadPyodide: (opts: Record<string, unknown>) => Promise<PyodideAPI>;
    };
    const py = await loadPyodide({
      indexURL,
      packageBaseUrl: indexURL, // never fall back to the public CDN
      fullStdLib: false,
      stdout: () => {},
      stderr: (msg: string) => console.warn('[analytics python]', msg),
    });
    py.FS.mkdirTree('/home/pyodide/ledgerx');
    py.FS.writeFile('/home/pyodide/ledgerx/ledgerx_analytics.py', analyticsSource);
    const sys = py.pyimport('sys');
    sys.path.insert(0, '/home/pyodide/ledgerx');
    sys.destroy();
    // Kept for the worker's lifetime (the function is borrowed from the module proxy); terminating
    // the worker frees the whole Python heap, so no proxy outlives it.
    const module = py.pyimport('ledgerx_analytics');
    const computeJson = module.compute_json as (text: string) => string;
    post({ type: 'ready', startupMs: Math.round(performance.now() - started) });
    return { compute: (text: string) => computeJson(text) };
  })();
  enginePromise.catch((err: unknown) => {
    post({ type: 'init-failed', message: err instanceof Error ? err.message : String(err) });
  });
  return enginePromise;
}

function errorResponse(req: AnalyticsRequest, code: 'runtime' | 'superseded', message: string): AnalyticsResponse {
  return { protocolVersion: PROTOCOL_VERSION, requestId: req.requestId, dataRevision: req.dataRevision, ok: false, error: { code, message } };
}

let pending: AnalyticsRequest | null = null;
let scheduled = false;

function schedule() {
  if (scheduled) return;
  scheduled = true;
  // A macrotask lets every already-queued message arrive first, so only the newest request runs.
  setTimeout(run, 0);
}

async function run() {
  scheduled = false;
  let engine: Engine;
  try {
    engine = await init();
  } catch (err) {
    if (pending) {
      const req = pending;
      pending = null;
      post({ type: 'response', response: errorResponse(req, 'runtime', err instanceof Error ? err.message : 'Python failed to start.'), computeMs: 0 });
    }
    return;
  }
  const req = pending;
  if (!req) return;
  pending = null;
  const started = performance.now();
  let response: AnalyticsResponse;
  try {
    response = JSON.parse(engine.compute(JSON.stringify(req))) as AnalyticsResponse;
  } catch (err) {
    response = errorResponse(req, 'runtime', err instanceof Error ? err.message : 'The analytics engine failed.');
  }
  post({ type: 'response', response, computeMs: Math.round(performance.now() - started) });
  if (pending) schedule();
}

self.onmessage = (event: MessageEvent<WorkerInbound>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    void init().catch(() => {});
    return;
  }
  if (msg.type === 'compute') {
    if (pending) post({ type: 'response', response: errorResponse(pending, 'superseded', 'Superseded by a newer request.'), computeMs: 0 });
    pending = msg.request;
    schedule();
  }
};
