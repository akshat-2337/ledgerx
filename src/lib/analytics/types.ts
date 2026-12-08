/**
 * The versioned contract between the app and the Python analytics engine (src/python/analytics.py).
 * Python produces every number here; the UI formats and renders them.
 */
import type { Currency } from '../../types';

export const PROTOCOL_VERSION = 1;

export type Preset = 'this-month' | 'last-month' | 'last-30' | 'last-90' | 'this-year' | 'all' | 'custom';
export type Granularity = 'auto' | 'day' | 'week' | 'month';
export type BucketGranularity = Exclude<Granularity, 'auto'>;

/** Category filter keys: real categories are `cat:<id>`; `uncat` is every deleted/unknown id. */
export const UNCATEGORISED_KEY = 'uncat';
export const categoryKey = (id: string) => `cat:${id}`;

export interface AnalyticsFilters {
  preset: Preset;
  customStart: string;
  customEnd: string;
  /** null = all categories (including ones added later); [] = explicitly none. */
  categories: string[] | null;
  compare: boolean;
  granularity: Granularity;
}

export const DEFAULT_FILTERS: AnalyticsFilters = {
  preset: 'this-month',
  customStart: '',
  customEnd: '',
  categories: null,
  compare: false,
  granularity: 'auto',
};

export interface SnapshotTransaction {
  id: string;
  title: string;
  amountPaise: number;
  direction: 'TO' | 'FROM';
  counterparty: string;
  category: string;
  transactionDate: string;
  createdAt: string;
}

export interface AnalyticsRequest {
  protocolVersion: typeof PROTOCOL_VERSION;
  requestId: number;
  dataRevision: number;
  today: string;
  currency: Currency;
  categories: { id: string; label: string; color: string; emoji?: string }[];
  transactions: SnapshotTransaction[];
  filters: AnalyticsFilters;
}

export interface MoneyRatio {
  num: number;
  den: number;
  /** Half-up rounded minor units, for display only. */
  rounded: number;
}

export interface CategoryOption {
  key: string;
  label: string;
  color: string;
  emoji?: string;
  ids: string[];
  pattern: string;
  uncategorised?: boolean;
}

export type ChangeStatus = 'no-previous-records' | 'no-previous-spending' | 'no-change' | 'increase' | 'decrease';
export interface ChangeInfo {
  status: ChangeStatus;
  changePct: number | null;
}

export interface Summary {
  spent: number;
  received: number;
  net: number;
  purchaseCount: number;
  averagePurchase: MoneyRatio | null;
  averageDaily: MoneyRatio;
  medianPurchase: MoneyRatio | null;
  largestPurchase: { id: string; title: string; date: string; categoryKey: string; counterparty: string; amount: number } | null;
  spendFreeDays: number;
  days: number;
  incomingCount: number;
  recordCount: number;
}

export type Comparison =
  | { enabled: false; reason: 'all-time' | null }
  | ({
      enabled: true;
      reason: null;
      start: string;
      end: string;
      days: number;
      previousSpent: number;
      previousReceived: number;
      previousCount: number;
      previousRecordCount: number;
    } & ChangeInfo);

export interface CategoryRow {
  key: string;
  label: string;
  color: string;
  spent: number;
  count: number;
  sharePct: number | null;
  averagePurchase: MoneyRatio | null;
  previousSpent?: number;
  change?: ChangeInfo;
}

export interface Bucket {
  index: number;
  start: string;
  end: string;
  days: number;
  partial: boolean;
  label: string;
  spent: number;
  received: number;
  net: number;
  count: number;
  byCategory: Record<string, number>;
  previousStart?: string;
  previousEnd?: string;
  previousSpent?: number;
}

export interface CounterpartyRow {
  key: string;
  label: string;
  spent: number;
  count: number;
  byCategory: Record<string, number>;
}

export interface WeekdayRow {
  weekday: number;
  label: string;
  occurrences: number;
  spent: number;
  count: number;
  average: MoneyRatio | null;
  byCategory: Record<string, number>;
}

export type Insight =
  | { id: 'top-category'; key: string; label: string; amount: number; sharePct: number }
  | { id: 'spending-change'; direction: 'increase' | 'decrease'; changePct: number; current: number; previous: number; previousStart: string; previousEnd: string }
  | { id: 'top-counterparty'; key: string; label: string; amount: number; count: number }
  | { id: 'spend-free-days'; count: number; days: number };

export interface PlotSpec {
  data: Record<string, unknown>[];
  layout: Record<string, unknown>;
}

export type ChartId = 'categoryDonut' | 'trend' | 'categoryStack' | 'counterparties' | 'weekdayTotal' | 'weekdayAverage' | 'cashFlow';
export type TableId = 'categoryDonut' | 'trend' | 'categoryStack' | 'counterparties' | 'weekday' | 'cashFlow';

export type CellKind = 'text' | 'money' | 'signedMoney' | 'percent' | 'count' | 'ratio';
export interface DataTable {
  columns: { label: string; kind: CellKind; swatch?: string }[];
  rows: { cells: (string | number | MoneyRatio | null)[]; drill: string | null; swatch?: string }[];
}

/** Column-oriented list of every in-scope record (both directions), for drill-down. */
export interface Scope {
  ids: string[];
  direction: ('TO' | 'FROM')[];
  category: string[];
  bucket: number[];
  counterparty: string[];
  weekday: number[];
}

export interface Analysis {
  granularity: BucketGranularity;
  autoGranularity: BucketGranularity;
  granularityNote: string | null;
  summary: Summary;
  comparison: Comparison;
  categories: CategoryRow[];
  activeKeys: string[];
  buckets: Bucket[];
  counterparties: CounterpartyRow[];
  counterpartyCount: number;
  weekdays: WeekdayRow[];
  insights: Insight[];
  scope: Scope;
  charts: Partial<Record<ChartId, PlotSpec>>;
  tables: Record<TableId, DataTable>;
}

export interface AnalyticsResult {
  currency: Currency;
  today: string;
  preset: Preset;
  transactionCount: number;
  futureExcludedCount: number;
  categoryOptions: CategoryOption[];
  selectedKeys: string[];
  filtered: boolean;
  range: { start: string; end: string; days: number } | null;
  analysis: Analysis | null;
}

export type ErrorCode = 'invalid-input' | 'invalid-range' | 'overflow' | 'protocol-mismatch' | 'internal' | 'runtime' | 'superseded';
export interface AnalyticsError {
  code: ErrorCode;
  message: string;
}

export type AnalyticsResponse =
  | { protocolVersion: number; requestId: number | null; dataRevision: number | null; ok: true; result: AnalyticsResult }
  | { protocolVersion: number; requestId: number | null; dataRevision: number | null; ok: false; error: AnalyticsError };

/** Messages between the client and the worker. */
export type WorkerInbound = { type: 'init' } | { type: 'compute'; request: AnalyticsRequest };
export type WorkerOutbound =
  | { type: 'ready'; startupMs: number }
  | { type: 'init-failed'; message: string }
  | { type: 'response'; response: AnalyticsResponse; computeMs: number };

/** A parsed drill-down key (Plotly customdata / table action). */
export interface DrillKey {
  cat?: string;
  bucket?: number;
  cp?: string;
  wd?: number;
  flow?: 1;
}
