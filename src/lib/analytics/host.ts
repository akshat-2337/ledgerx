import type { AnalyticsClient } from './client';

/**
 * App-level slot that owns the analytics worker across internal view changes (Dashboard ⇄ Analytics),
 * so Python is not reloaded on every visit. Only a type import: App never loads the worker code itself.
 */
export interface AnalyticsHostSlot {
  client: AnalyticsClient | null;
}
