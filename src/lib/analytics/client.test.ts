import { describe, expect, it } from 'vitest';
import { AnalyticsClient } from './client';
import { DEFAULT_FILTERS, PROTOCOL_VERSION, type AnalyticsRequest, type AnalyticsResponse, type WorkerOutbound } from './types';
import type { WorkerLike } from './workerFactory';

/** A scripted worker: records what it is sent and lets the test answer by hand. */
class ScriptedWorker implements WorkerLike {
  sent: unknown[] = [];
  terminated = false;
  private listeners = new Map<string, Set<(e: Event) => void>>();
  postMessage(message: unknown) {
    this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  addEventListener(type: string, l: (e: Event) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(l);
  }
  removeEventListener(type: string, l: (e: Event) => void) {
    this.listeners.get(type)?.delete(l);
  }
  listenerCount() {
    return [...this.listeners.values()].reduce((n, s) => n + s.size, 0);
  }
  emit(data: WorkerOutbound) {
    for (const l of this.listeners.get('message') ?? []) l(new MessageEvent('message', { data }));
  }
  fail() {
    for (const l of this.listeners.get('error') ?? []) l(new ErrorEvent('error', { message: 'boom' }));
  }
  computes() {
    return this.sent.filter((m) => (m as { type: string }).type === 'compute').map((m) => (m as { request: AnalyticsRequest }).request);
  }
  answer(req: AnalyticsRequest) {
    const response: AnalyticsResponse = {
      protocolVersion: PROTOCOL_VERSION,
      requestId: req.requestId,
      dataRevision: req.dataRevision,
      ok: false,
      error: { code: 'internal', message: `answered ${req.requestId}` },
    };
    this.emit({ type: 'response', response, computeMs: 1 });
  }
}

const req = (requestId: number, dataRevision = 1): AnalyticsRequest => ({
  protocolVersion: PROTOCOL_VERSION,
  requestId,
  dataRevision,
  today: '2026-12-08',
  currency: 'INR',
  categories: [],
  transactions: [],
  filters: DEFAULT_FILTERS,
});

function setup() {
  const workers: ScriptedWorker[] = [];
  const client = new AnalyticsClient(() => {
    const w = new ScriptedWorker();
    workers.push(w);
    return w;
  });
  return { client, workers };
}

describe('AnalyticsClient', () => {
  it('starts one worker, initialises once and reports readiness', () => {
    const { client, workers } = setup();
    const seen: string[] = [];
    client.subscribe(() => seen.push(client.status));
    client.start();
    client.start();
    expect(workers).toHaveLength(1);
    expect(workers[0]!.sent).toEqual([{ type: 'init' }]);
    workers[0]!.emit({ type: 'ready', startupMs: 1234 });
    expect(client.status).toBe('ready');
    expect(client.startupMs).toBe(1234);
    expect(seen).toEqual(['starting', 'ready']);
  });

  it('keeps one request in flight and coalesces queued ones to the newest', async () => {
    const { client, workers } = setup();
    const p1 = client.compute(req(1));
    const p2 = client.compute(req(2));
    const p3 = client.compute(req(3));
    const w = workers[0]!;
    expect(w.computes().map((r) => r.requestId)).toEqual([1]);
    expect((await p2).ok === false && (await p2).requestId).toBe(2);
    const r2 = await p2;
    expect(!r2.ok && r2.error.code).toBe('superseded');
    w.answer(req(1));
    expect((await p1).requestId).toBe(1);
    expect(w.computes().map((r) => r.requestId)).toEqual([1, 3]);
    w.answer(req(3));
    const r3 = await p3;
    expect(!r3.ok && r3.error.message).toBe('answered 3');
  });

  it('ignores responses that do not match the in-flight request', async () => {
    const { client, workers } = setup();
    const p = client.compute(req(5));
    workers[0]!.answer(req(4)); // a stray, coalesced-away response
    let settled = false;
    void p.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    workers[0]!.answer(req(5));
    expect((await p).requestId).toBe(5);
  });

  it('fails pending work on a worker error, then retries with a fresh worker', async () => {
    const { client, workers } = setup();
    const p = client.compute(req(1));
    workers[0]!.fail();
    const r = await p;
    expect(!r.ok && r.error.code).toBe('runtime');
    expect(client.status).toBe('failed');
    expect(workers[0]!.terminated).toBe(true);
    expect(workers[0]!.listenerCount()).toBe(0);
    const again = await client.compute(req(2));
    expect(!again.ok && again.error.code).toBe('runtime'); // still failed until Retry

    client.retry();
    expect(workers).toHaveLength(2);
    expect(client.status).toBe('starting');
    const p3 = client.compute(req(3));
    workers[1]!.answer(req(3));
    expect((await p3).requestId).toBe(3);
  });

  it('reports an init failure from Python', async () => {
    const { client, workers } = setup();
    const p = client.compute(req(1));
    workers[0]!.emit({ type: 'init-failed', message: 'no wasm' });
    const r = await p;
    expect(!r.ok && r.error.message).toBe('no wasm');
    expect(client.failureMessage).toBe('no wasm');
  });

  it('cancelPending drops the queued request (currency reset)', async () => {
    const { client, workers } = setup();
    void client.compute(req(1));
    const queued = client.compute(req(2));
    client.cancelPending();
    const r = await queued;
    expect(!r.ok && r.error.code).toBe('superseded');
    workers[0]!.answer(req(1));
    expect(workers[0]!.computes()).toHaveLength(1);
  });

  it('dispose terminates the worker, removes listeners and settles outstanding promises', async () => {
    const { client, workers } = setup();
    const p = client.compute(req(1));
    client.dispose();
    const r = await p;
    expect(!r.ok && r.error.code).toBe('superseded');
    expect(workers[0]!.terminated).toBe(true);
    expect(workers[0]!.listenerCount()).toBe(0);
    const after = await client.compute(req(2));
    expect(after.ok).toBe(false);
    expect(workers).toHaveLength(1);
  });
});
