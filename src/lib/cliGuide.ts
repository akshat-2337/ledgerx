/**
 * Content and syntax highlighting for the CLI guide page (the LedgerX CLI itself lives in /cli).
 * Keep the commands here in step with `ledgerx help` in cli/main.ts.
 */

export type TokenKind = 'program' | 'command' | 'flag' | 'value' | 'string' | 'variable' | 'arg' | 'space';

export interface Token {
  text: string;
  kind: TokenKind;
}

/**
 * Splits a cmd command line into coloured tokens. Joining every token's text gives back the
 * input exactly, so what is shown is always what gets copied.
 */
export function tokenize(line: string): Token[] {
  const raw = line.match(/\s+|"[^"]*"?|[^\s"]+/g) ?? [];
  const out: Token[] = [];
  let words = 0;
  let afterFlag = false;
  for (const text of raw) {
    if (/^\s+$/.test(text)) {
      out.push({ text, kind: 'space' });
      continue;
    }
    let kind: TokenKind;
    if (text.startsWith('"')) kind = 'string';
    else if (/^--?[a-z]/i.test(text)) kind = 'flag';
    else if (words === 0) kind = 'program';
    else if (words === 1 && /^[a-z]+$/i.test(text) && !afterFlag) kind = 'command';
    else if (/%[A-Z_]+%/i.test(text)) kind = 'variable';
    else if (afterFlag) kind = 'value';
    else kind = 'arg';
    afterFlag = kind === 'flag' && !text.includes('=');
    words++;
    out.push({ text, kind });
  }
  return out;
}

export interface CliOption {
  flag: string;
  text: string;
}

export interface CliCommand {
  id: string;
  title: string;
  summary: string;
  usage: string;
  examples: { command: string; note?: string }[];
  options?: CliOption[];
}

export const SETUP_STEPS: { title: string; text: string; command: string }[] = [
  { title: 'Install Node.js 24 or newer', text: 'Check your version in cmd. If it says v24 or higher you are ready.', command: 'node --version' },
  { title: 'Open the LedgerX folder', text: 'Go to the folder you downloaded or cloned LedgerX into, then install it.', command: 'cd C:\\path\\to\\ledgerx\nnpm install' },
  { title: 'Add the ledgerx command', text: 'Links LedgerX so the ledgerx command works in every cmd window, from any folder.', command: 'npm link' },
  { title: 'Start it', text: 'Opens the full-screen app. The first run asks your name, currency and opening balance.', command: 'ledgerx' },
];

export const CLI_COMMANDS: CliCommand[] = [
  {
    id: 'add',
    title: 'Add a transaction',
    summary: 'Records money spent (--to) or received (--from) in one line. Prints the saved row and your new balance.',
    usage: 'ledgerx add <amount> <title> --to <who> | --from <who>',
    examples: [
      { command: 'ledgerx add 120 "Masala chai" --to "Chai Point" --cat food' },
      { command: 'ledgerx add 5000 "Pocket money" --from Mom --date yesterday', note: 'Money received' },
      { command: 'ledgerx add 450 Uber --to Uber --cat travel --date -3', note: 'Three days ago' },
    ],
    options: [
      { flag: '--to <who>', text: 'Money spent: who you paid.' },
      { flag: '--from <who>', text: 'Money received: who paid you.' },
      { flag: '--cat <category>', text: 'Category name or the start of it (food, trav…). Defaults to your first category.' },
      { flag: '--date <when>', text: 'today, yesterday, -3, 25/12, 25/12/2026 or 2026-12-25. Defaults to today.' },
    ],
  },
  {
    id: 'summary',
    title: 'See your balance',
    summary: 'Your balance, this month’s spending by category and your latest transactions, at a glance.',
    usage: 'ledgerx summary',
    examples: [{ command: 'ledgerx summary' }],
  },
  {
    id: 'list',
    title: 'List and search',
    summary: 'Prints transactions newest first, filtered by month or by text in the title, person or category.',
    usage: 'ledgerx list [--month YYYY-MM] [--search <text>] [--limit <n>]',
    examples: [
      { command: 'ledgerx list --search uber --limit 5' },
      { command: 'ledgerx list --month 2026-11 --all', note: 'Every transaction in November' },
    ],
    options: [
      { flag: '--month <YYYY-MM>', text: 'Only that month.' },
      { flag: '--search <text>', text: 'Matches the title, counterparty or category.' },
      { flag: '--limit <n>', text: 'How many rows to show (20 by default).' },
      { flag: '--all', text: 'Show every matching row.' },
    ],
  },
  {
    id: 'stats',
    title: 'Analytics for a month',
    summary: 'A daily spending sparkline, where the money went, a six-month trend and insights such as your biggest purchase.',
    usage: 'ledgerx stats [YYYY-MM]',
    examples: [{ command: 'ledgerx stats' }, { command: 'ledgerx stats 2026-11', note: 'A past month' }],
  },
  {
    id: 'export',
    title: 'Export to Excel or CSV',
    summary: 'Writes the same files the web app exports. Give a folder and LedgerX picks the file name.',
    usage: 'ledgerx export csv|xlsx [--out <file or folder>]',
    examples: [{ command: 'ledgerx export xlsx --out %USERPROFILE%\\Desktop' }, { command: 'ledgerx export csv', note: 'Into the current folder' }],
    options: [{ flag: '--out <path>', text: 'A file or folder. Defaults to the current folder.' }],
  },
  {
    id: 'import',
    title: 'Bring your web data over',
    summary: 'Imports a CSV exported from this web app (or from the CLI). Rows already in your CLI ledger are skipped, so it is safe to run twice.',
    usage: 'ledgerx import <file.csv>',
    examples: [{ command: 'ledgerx import "%USERPROFILE%\\Downloads\\ledgerx-transactions-2026-12-08.csv"' }],
  },
  {
    id: 'more',
    title: 'Everything else',
    summary: 'List your categories, find your data file, or see every command.',
    usage: 'ledgerx categories | where | help | --version',
    examples: [{ command: 'ledgerx categories' }, { command: 'ledgerx where', note: 'Prints where your ledger file lives' }, { command: 'ledgerx help' }],
  },
];

export const CLI_KEYS: { keys: string[]; text: string }[] = [
  { keys: ['A'], text: 'Add a transaction, step by step, with a review before saving' },
  { keys: ['T'], text: 'Browse transactions: type to search, Enter to edit, duplicate or delete' },
  { keys: ['N'], text: 'Analytics: ← → changes the month' },
  { keys: ['C'], text: 'Add, rename, recolour or delete categories' },
  { keys: ['E'], text: 'Export to Excel or CSV, then open the file' },
  { keys: ['I'], text: 'Import a LedgerX CSV' },
  { keys: ['S'], text: 'Name, opening balance, currency and your data file' },
  { keys: ['↑', '↓', '←', '→'], text: 'Move around' },
  { keys: ['Enter'], text: 'Choose' },
  { keys: ['Esc'], text: 'Go back one step' },
  { keys: ['?'], text: 'Keyboard help' },
  { keys: ['Q'], text: 'Quit (Ctrl+C works anywhere)' },
];

export const CLI_TROUBLESHOOTING: { problem: string; fix: string; command?: string }[] = [
  {
    problem: '“ledgerx is not recognized as an internal or external command”',
    fix: 'Run npm link again from the LedgerX folder, or start it from that folder with the launcher:',
    command: '.\\ledgerx.cmd',
  },
  { problem: 'It says it needs Node.js 24', fix: 'Install the current Node.js release from nodejs.org, then open a new cmd window.' },
  {
    problem: 'Strange symbols instead of colours',
    fix: 'Colours need Windows 10 or later. For plain text (for example when saving output to a file), turn them off:',
    command: 'set NO_COLOR=1',
  },
  {
    problem: 'I want a separate ledger (or to keep it on a USB drive)',
    fix: 'Point LedgerX at another folder for this cmd window:',
    command: 'set LEDGERX_HOME=D:\\ledgerx-data',
  },
];
