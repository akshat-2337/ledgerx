import { isValidCalendarDate, todayLocal } from '../src/lib/dates.ts';

export interface Args {
  command: string;
  positional: string[];
  flags: Record<string, string | true>;
}

/** `add 120 Coffee --to "Blue Tokai" --cat=food -h` → { command: 'add', positional: ['120','Coffee'], flags: {...} } */
export function parseArgs(argv: readonly string[]): Args {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    const long = /^--([a-z][\w-]*)(?:=(.*))?$/i.exec(a);
    const short = /^-([a-z])$/i.exec(a);
    if (long || short) {
      const name = (long?.[1] ?? short?.[1])!.toLowerCase();
      if (long?.[2] !== undefined) flags[name] = long[2];
      else if (i + 1 < argv.length && !/^--?[a-z]/i.test(argv[i + 1]!)) flags[name] = argv[++i]!;
      else flags[name] = true;
    } else positional.push(a);
  }
  const command = (positional.shift() ?? '').toLowerCase();
  return { command, positional, flags };
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Friendly date input. Accepts: today, yesterday / y, -N (N days ago), YYYY-MM-DD,
 * DD/MM/YYYY or DD-MM-YYYY, and DD/MM (this year). Future dates are refused, like the web app.
 */
export function parseDateInput(raw: string, now: Date = new Date()): { ok: true; date: string } | { ok: false; error: string } {
  const text = raw.trim().toLowerCase();
  const today = todayLocal(now);
  const daysAgo = (n: number) => todayLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  let date: string | null = null;
  if (text === '' || text === 'today' || text === 't') date = today;
  else if (text === 'yesterday' || text === 'y') date = daysAgo(1);
  else if (/^-\d{1,4}$/.test(text)) date = daysAgo(Number(text.slice(1)));
  else if (/^\d{4}-\d{2}-\d{2}$/.test(text)) date = text;
  else {
    const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(text);
    if (m) date = `${m[3] ?? now.getFullYear()}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  }
  if (date === null || !isValidCalendarDate(date)) return { ok: false, error: 'Try today, yesterday, -3, 25/12/2026 or 2026-12-25.' };
  if (date > today) return { ok: false, error: 'The date cannot be in the future.' };
  return { ok: true, date };
}

/** Drag-and-drop into cmd wraps paths in quotes; strip them. */
export const cleanPath = (raw: string) => raw.trim().replace(/^"(.*)"$/, '$1').trim();
