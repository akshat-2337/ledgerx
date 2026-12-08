import { formatDisplayDate } from '../dates';
import type { Analysis, AnalyticsResult, DrillKey } from './types';

export function parseDrill(input: unknown): DrillKey | null {
  // Pie slices aggregate points, so Plotly reports their customdata wrapped in an array.
  const raw = Array.isArray(input) ? input[0] : input;
  if (typeof raw !== 'string') return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: DrillKey = {};
    if (typeof v.cat === 'string') out.cat = v.cat;
    if (typeof v.cp === 'string') out.cp = v.cp;
    if (Number.isInteger(v.bucket)) out.bucket = v.bucket as number;
    if (Number.isInteger(v.wd)) out.wd = v.wd as number;
    if (v.flow === 1) out.flow = 1;
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

/**
 * IDs of in-scope records matching a drill-down selection, using the keys Python assigned to each
 * record (no recomputation of categories, buckets or counterparty grouping here).
 * Purchases only, except the cash-flow chart, which shows both directions.
 */
export function drillIds(a: Analysis, drill: DrillKey | null): Set<string> {
  const s = a.scope;
  const ids = new Set<string>();
  for (let i = 0; i < s.ids.length; i += 1) {
    if (!drill?.flow && s.direction[i] !== 'TO') continue;
    if (drill?.cat !== undefined && s.category[i] !== drill.cat) continue;
    if (drill?.bucket !== undefined && s.bucket[i] !== drill.bucket) continue;
    if (drill?.cp !== undefined && s.counterparty[i] !== drill.cp) continue;
    if (drill?.wd !== undefined && s.weekday[i] !== drill.wd) continue;
    ids.add(s.ids[i]!);
  }
  return ids;
}

function bucketText(a: Analysis, index: number): string {
  const b = a.buckets[index];
  if (!b) return 'Unknown period';
  return b.start === b.end ? formatDisplayDate(b.start) : `${formatDisplayDate(b.start)} – ${formatDisplayDate(b.end)}`;
}

/** Plain-language description of a drill-down selection. */
export function describeDrill(result: AnalyticsResult, drill: DrillKey | null): string {
  const a = result.analysis;
  if (!a || !drill) return 'All purchases in the selected scope';
  const parts: string[] = [];
  if (drill.cat !== undefined) parts.push(result.categoryOptions.find((o) => o.key === drill.cat)?.label ?? 'Unknown category');
  if (drill.cp !== undefined) parts.push(a.counterparties.find((c) => c.key === drill.cp)?.label ?? 'Counterparty');
  if (drill.wd !== undefined) parts.push(`${a.weekdays[drill.wd]?.label ?? ''}s`);
  if (drill.bucket !== undefined) parts.push(bucketText(a, drill.bucket));
  return `${drill.flow ? 'Money in and out' : 'Purchases'}: ${parts.join(' · ')}`;
}
