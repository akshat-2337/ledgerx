import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import type { WorkerLike } from '../lib/analytics/workerFactory';
import type { AnalyticsRequest, WorkerInbound, WorkerOutbound } from '../lib/analytics/types';

/**
 * A stand-in for the Pyodide worker that runs the SAME src/python/analytics.py under CPython.
 * Only the transport is faked: every number the UI tests see is computed by the real engine.
 */
const SCRIPT = path.resolve(__dirname, '../python/analytics.py');

export const PYTHON: string | null = (() => {
  for (const cmd of ['python3', 'python']) {
    const r = spawnSync(cmd, ['-c', 'import sys; assert sys.version_info >= (3, 10)'], { stdio: 'ignore' });
    if (r.status === 0) return cmd;
  }
  return null;
})();

export function runPython(request: AnalyticsRequest): string {
  return execFileSync(PYTHON!, ['-I', SCRIPT], { input: JSON.stringify(request), encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
}

export interface PythonWorkerControl {
  requests: AnalyticsRequest[];
  /** When set, `init` fails with this message instead of becoming ready. */
  failInit: string | null;
  /** When true, compute responses are held until `release()` is called. */
  hold: boolean;
  release(): void;
  terminated: number;
}

export const control: PythonWorkerControl = {
  requests: [],
  failInit: null,
  hold: false,
  release: () => {},
  terminated: 0,
};

export function resetControl() {
  control.requests = [];
  control.failInit = null;
  control.hold = false;
  control.release = () => {};
  control.terminated = 0;
}

export class CPythonWorker implements WorkerLike {
  private listeners = new Set<(e: Event) => void>();
  private held: (() => void)[] = [];

  postMessage(message: unknown) {
    const msg = message as WorkerInbound;
    if (msg.type === 'init') {
      setTimeout(() => {
        if (control.failInit) this.emit({ type: 'init-failed', message: control.failInit });
        else this.emit({ type: 'ready', startupMs: 0 });
      }, 0);
      return;
    }
    control.requests.push(msg.request);
    const respond = () => {
      if (control.failInit) return;
      const response = JSON.parse(runPython(msg.request));
      this.emit({ type: 'response', response, computeMs: 0 });
    };
    if (control.hold) {
      this.held.push(respond);
      control.release = () => {
        const jobs = this.held.splice(0);
        jobs.forEach((j) => j());
      };
    } else {
      setTimeout(respond, 0);
    }
  }

  terminate() {
    control.terminated += 1;
    this.listeners.clear();
  }

  addEventListener(type: string, l: (e: Event) => void) {
    if (type === 'message') this.listeners.add(l);
  }

  removeEventListener(type: string, l: (e: Event) => void) {
    if (type === 'message') this.listeners.delete(l);
  }

  private emit(data: WorkerOutbound) {
    for (const l of [...this.listeners]) l(new MessageEvent('message', { data }));
  }
}
