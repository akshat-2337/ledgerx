/**
 * LedgerX CLI for Windows cmd.
 *   ledgerx            interactive app (arrow keys, hotkeys, Esc to go back)
 *   ledgerx help       every scriptable command
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { computeTotals, sortTransactions } from '../src/lib/calc.ts';
import { categoryInfo, defaultCategories, validateCategoryLabel } from '../src/lib/categories.ts';
import { toCsv } from '../src/lib/csv.ts';
import { formatDisplayDate, formatMonthLabel, monthKey, todayLocal } from '../src/lib/dates.ts';
import { exportFilename } from '../src/lib/exportData.ts';
import { paiseToDecimal, parseRupees } from '../src/lib/money.ts';
import { MAX_TEXT, validateDisplayName, validateTransaction } from '../src/lib/validation.ts';
import { buildWorkbook } from '../src/lib/xlsx.ts';
import {
  CATEGORY_COLORS,
  CURRENCIES,
  CURRENCY_META,
  MAX_CATEGORIES,
  type CategoryDef,
  type Currency,
  type Direction,
  type Transaction,
  type TransactionInput,
} from '../src/types.ts';
import { importCsv } from './importCsv.ts';
import { cleanPath, parseArgs, parseDateInput, type Args } from './parse.ts';
import { dataFile, emptyLedger, LedgerFileError, loadLedger, newCategoryId, newTransaction, saveLedger, type Ledger } from './store.ts';
import {
  QuitSignal,
  box,
  color,
  cols,
  confirm,
  enterFullscreen,
  input,
  leaveFullscreen,
  paint,
  paintText,
  pause,
  readKey,
  rows,
  select,
  stopKeys,
  truncate,
  type Choice,
} from './term.ts';
import { analytics, dashboard, dot, header, money, shiftMonth, signedMoney, txRow } from './views.ts';

export const VERSION = '1.0.0';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const thisMonth = () => monthKey(todayLocal());
const print = (...lines: string[]): void => void process.stdout.write(`${lines.map(paintText).join('\n')}\n`);
function fail(msg: string): never {
  process.stderr.write(paintText(`${color.red('✖')} ${msg}\n`));
  process.exit(1);
}

// ══ Interactive app ════════════════════════════════════════════════════════════

class App {
  ledger: Ledger;
  flash: string | null = null;

  constructor(ledger: Ledger) {
    this.ledger = ledger;
  }

  get cur(): Currency {
    return this.ledger.settings.currency;
  }

  save(message?: string): void {
    try {
      saveLedger(this.ledger);
      if (message) this.flash = color.green(`✔ ${message}`);
    } catch (e) {
      this.flash = color.red(`✖ Could not save: ${(e as Error).message}`);
    }
  }

  top = (subtitle?: string) => () => header(this.ledger, subtitle);

  // ── Home ──
  async run(): Promise<void> {
    const items = [
      { key: 'a', label: 'Add', run: () => this.addFlow() },
      { key: 't', label: 'Transactions', run: () => this.browse() },
      { key: 'n', label: 'Analytics', run: () => this.analyticsView() },
      { key: 'c', label: 'Categories', run: () => this.categories() },
      { key: 'e', label: 'Export', run: () => this.exportFlow() },
      { key: 'i', label: 'Import', run: () => this.importFlow() },
      { key: 's', label: 'Settings', run: () => this.settings() },
      { key: 'q', label: 'Quit', run: async () => 'quit' as const },
    ];
    let sel = 0;
    for (;;) {
      const bar = items
        .map((it, i) => {
          const at = it.label.toLowerCase().indexOf(it.key);
          const label = `${it.label.slice(0, at)}${color.bold(color.yellow(it.label[at]!))}${it.label.slice(at + 1)}`;
          return i === sel ? color.inverse(` ${it.label} `) : ` ${label} `;
        })
        .join(color.gray('│'));
      const lines = [...header(this.ledger), ...dashboard(this.ledger, thisMonth())];
      if (this.flash) lines.push(`  ${this.flash}`, '');
      lines.push(`  ${bar}`, '', color.gray('  ←→ move · Enter open · letter = shortcut · ? help · Q quit'));
      paint(lines);

      const k = await readKey();
      let target: (typeof items)[number] | undefined;
      if (k.name === 'left') sel = (sel - 1 + items.length) % items.length;
      else if (k.name === 'right' || k.name === 'tab') sel = (sel + 1) % items.length;
      else if (k.name === 'return') target = items[sel];
      else if (k.ch === '?') await this.helpView();
      else target = items.find((it) => it.key === k.ch.toLowerCase());
      if (!target) continue;
      sel = items.indexOf(target);
      this.flash = null;
      if ((await target.run()) === 'quit') return;
    }
  }

  async helpView(): Promise<void> {
    await pause([
      ...header(this.ledger, 'Keyboard help'),
      ...box(
        [
          `${color.yellow('A')} add a transaction       ${color.yellow('T')} browse, search, edit`,
          `${color.yellow('N')} analytics               ${color.yellow('C')} categories`,
          `${color.yellow('E')} export CSV / Excel      ${color.yellow('I')} import a LedgerX CSV`,
          `${color.yellow('S')} settings                ${color.yellow('Q')} quit`,
          '',
          `${color.cyan('↑↓ ←→')} move   ${color.cyan('Enter')} choose   ${color.cyan('Esc')} go back   ${color.cyan('Ctrl+C')} quit`,
          '',
          color.gray('Dates accept: today, yesterday, -3 (3 days ago), 25/12, 25/12/2026, 2026-12-25'),
          color.gray(`Data file: ${dataFile()}`),
        ],
        { title: 'LedgerX keys' },
      ).map((l) => `  ${l}`),
    ]);
  }

  // ── Add / edit ──
  async addFlow(existing?: Transaction): Promise<void> {
    const { settings } = this.ledger;
    const draft: Partial<TransactionInput> = existing ? { ...existing } : { transactionDate: todayLocal() };
    const title = existing ? 'Edit transaction' : 'New transaction';
    const card = () => {
      const d = draft.direction;
      const cat = draft.category ? categoryInfo(settings.categories, draft.category) : null;
      const val = (v: string | undefined) => (v ? v : color.gray('…'));
      return [
        ...header(this.ledger, title),
        ...box(
          [
            `${color.gray('Type        ')} ${d === 'TO' ? color.red('→ Money spent') : d === 'FROM' ? color.green('← Money received') : color.gray('…')}`,
            `${color.gray('Amount      ')} ${draft.amountPaise ? color.bold(money(draft.amountPaise, this.cur)) : color.gray('…')}`,
            `${color.gray('Title       ')} ${val(draft.title)}`,
            `${color.gray(d === 'FROM' ? 'From        ' : 'To          ')} ${val(draft.counterparty)}`,
            `${color.gray('Category    ')} ${cat ? `${dot(cat)} ${cat.label}` : color.gray('…')}`,
            `${color.gray('Date        ')} ${draft.transactionDate ? formatDisplayDate(draft.transactionDate) : color.gray('…')}`,
          ],
          { title, width: Math.min(cols() - 8, 60) },
        ).map((l) => `  ${l}`),
        '',
      ];
    };

    const recentPeople = [...new Set(sortTransactions(this.ledger.transactions).map((t) => t.counterparty))].slice(0, 4);
    const text = (label: string) => (v: string) => (v.length === 0 ? `Enter ${label}.` : Array.from(v).length > MAX_TEXT ? `Keep it under ${MAX_TEXT} characters.` : null);

    const steps: (() => Promise<boolean>)[] = [
      async () => {
        const v = await select<Direction>({
          top: card,
          title: 'What happened?',
          initial: draft.direction === 'FROM' ? 1 : 0,
          choices: [
            { label: color.red('→ I spent money'), value: 'TO', hotkey: 's', hint: 'paid someone (TO)' },
            { label: color.green('← I received money'), value: 'FROM', hotkey: 'r', hint: 'got paid (FROM)' },
          ],
        });
        if (v === null) return false;
        draft.direction = v;
        return true;
      },
      async () => {
        const v = await input({
          top: card,
          label: `How much? (${CURRENCY_META[this.cur].symbol})`,
          hint: 'e.g. 250 or 1,250.50',
          initial: draft.amountPaise ? paiseToDecimal(draft.amountPaise) : '',
          validate: (s) => {
            const r = parseRupees(s);
            return r.ok ? null : r.error;
          },
        });
        if (v === null) return false;
        draft.amountPaise = (parseRupees(v) as { paise: number }).paise;
        return true;
      },
      async () => {
        const v = await input({ top: card, label: 'What was it for?', placeholder: draft.direction === 'FROM' ? 'Pocket money' : 'Lunch', initial: draft.title, validate: text('a title') });
        if (v === null) return false;
        draft.title = v;
        return true;
      },
      async () => {
        const v = await input({
          top: card,
          label: draft.direction === 'FROM' ? 'Who paid you?' : 'Who did you pay?',
          hint: recentPeople.length ? `recent: ${recentPeople.join(', ')}` : undefined,
          initial: draft.counterparty,
          validate: text('a name'),
        });
        if (v === null) return false;
        draft.counterparty = v;
        return true;
      },
      async () => {
        const v = await this.pickCategory(card, draft.category);
        if (v === null) return false;
        draft.category = v;
        return true;
      },
      async () => {
        const v = await input({
          top: card,
          label: 'When?',
          hint: 'today · yesterday · -3 · 25/12/2026',
          initial: draft.transactionDate === todayLocal() ? 'today' : draft.transactionDate,
          validate: (s) => {
            const r = parseDateInput(s);
            return r.ok ? null : r.error;
          },
        });
        if (v === null) return false;
        draft.transactionDate = (parseDateInput(v) as { date: string }).date;
        return true;
      },
    ];

    // Esc steps back; Esc on the first step leaves.
    let step = 0;
    while (step < steps.length) {
      if (await steps[step]!()) step++;
      else if (step === 0) return;
      else step--;
    }

    for (;;) {
      const choice = await select({
        top: card,
        title: 'Look right?',
        choices: [
          { label: color.green('✔ Save'), value: 'save', hotkey: 's' },
          { label: 'Change a field', value: 'edit', hotkey: 'c' },
          { label: existing ? 'Discard changes' : 'Discard', value: 'discard', hotkey: 'd' },
        ],
      });
      if (choice === 'save') break;
      if (choice === 'discard') return;
      const field = await select({
        top: card,
        title: 'Which field?',
        choices: ['Type', 'Amount', 'Title', draft.direction === 'FROM' ? 'From' : 'To', 'Category', 'Date'].map((l, i) => ({ label: l, value: i })),
      });
      if (field !== null) await steps[field]!();
    }

    const checked = validateTransaction(
      {
        title: draft.title ?? '',
        amount: paiseToDecimal(draft.amountPaise ?? 0),
        direction: draft.direction ?? '',
        counterparty: draft.counterparty ?? '',
        category: draft.category ?? '',
        transactionDate: draft.transactionDate ?? '',
      },
      todayLocal(),
      [...settings.categories.map((c) => c.id), ...(existing ? [existing.category] : [])],
    );
    if (!checked.ok) {
      this.flash = color.red(`✖ ${Object.values(checked.errors)[0]}`);
      return;
    }
    if (existing) {
      const i = this.ledger.transactions.findIndex((t) => t.id === existing.id);
      if (i >= 0) this.ledger.transactions[i] = { ...existing, ...checked.value, updatedAt: new Date().toISOString() };
      this.save(`Updated "${checked.value.title}"`);
    } else {
      this.ledger.transactions.push(newTransaction(checked.value));
      this.save(`Saved "${checked.value.title}" · ${money(checked.value.amountPaise, this.cur)}`);
    }
  }

  async pickCategory(top: () => string[], current?: string): Promise<string | null> {
    const cats = this.ledger.settings.categories;
    const choices: Choice<string>[] = cats.map((c, i) => ({ label: `${dot(c)} ${c.label}`, value: c.id, hotkey: i < 9 ? String(i + 1) : undefined }));
    if (cats.length < MAX_CATEGORIES) choices.push({ label: color.cyan('+ New category'), value: '__new', hotkey: '+' });
    const v = await select({ top, title: 'Category', choices, initial: Math.max(0, cats.findIndex((c) => c.id === current)) });
    if (v !== '__new') return v;
    const made = await this.createCategory(top);
    return made ? made.id : this.pickCategory(top, current);
  }

  // ── Browse ──
  async browse(): Promise<void> {
    let query = '';
    let sel = 0;
    for (;;) {
      const { categories } = this.ledger.settings;
      const q = query.toLowerCase();
      const list = sortTransactions(this.ledger.transactions).filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.counterparty.toLowerCase().includes(q) ||
          categoryInfo(categories, t.category).label.toLowerCase().includes(q) ||
          t.transactionDate.includes(q),
      );
      sel = Math.max(0, Math.min(sel, list.length - 1));
      const head = header(this.ledger, 'Transactions');
      const page = Math.max(3, rows() - head.length - 8);
      const start = Math.max(0, Math.min(sel - Math.floor(page / 2), list.length - page));
      const shown = list.slice(start, start + page);
      const net = list.reduce((s, t) => s + (t.direction === 'FROM' ? t.amountPaise : -t.amountPaise), 0);
      const lines = [
        ...head,
        `  ${color.cyan('⌕')} ${query ? `${query}${color.inverse(' ')}` : `${color.inverse(' ')}${color.gray('type to search title, person, category or date')}`}`,
        `  ${color.gray(`${list.length} of ${this.ledger.transactions.length} · net `)}${net < 0 ? color.red(money(net, this.cur)) : color.green(money(net, this.cur, true))}`,
        '',
        ...shown.map((t, i) => (start + i === sel ? `${color.cyan('❯')} ${color.inverse(' ')}${txRow(t, categories, this.cur)}` : `   ${txRow(t, categories, this.cur)}`)),
      ];
      if (list.length === 0) lines.push(color.gray(this.ledger.transactions.length ? '   Nothing matches.' : '   No transactions yet. Press Esc, then A to add one.'));
      lines.push('', color.gray('  ↑↓ PgUp PgDn move · Enter edit / delete · Esc clear search / back'));
      paint(lines);

      const k = await readKey();
      if (k.name === 'up') sel--;
      else if (k.name === 'down') sel++;
      else if (k.name === 'pageup') sel -= page;
      else if (k.name === 'pagedown') sel += page;
      else if (k.name === 'home') sel = 0;
      else if (k.name === 'end') sel = list.length - 1;
      else if (k.name === 'escape') {
        if (query) query = '';
        else return;
      } else if (k.name === 'backspace') query = query.slice(0, -1);
      else if (k.name === 'return' && list[sel]) await this.txActions(list[sel]!);
      else if (k.name === 'delete' && list[sel]) await this.deleteTx(list[sel]!);
      else if (k.ch && k.ch >= ' ' && !k.ctrl) {
        query += k.ch;
        sel = 0;
      }
    }
  }

  async txActions(t: Transaction): Promise<void> {
    const cat = categoryInfo(this.ledger.settings.categories, t.category);
    const top = () => [
      ...header(this.ledger, 'Transaction'),
      ...box(
        [
          `${color.bold(t.title)}   ${signedMoney(t, this.cur)}`,
          `${t.direction === 'TO' ? color.red('→ to') : color.green('← from')} ${t.counterparty}`,
          `${dot(cat)} ${cat.label} · ${formatDisplayDate(t.transactionDate)}`,
          color.gray(`id ${t.id}`),
        ],
        { width: Math.min(cols() - 8, 60) },
      ).map((l) => `  ${l}`),
      '',
    ];
    const v = await select({
      top,
      title: 'Do what?',
      choices: [
        { label: 'Edit', value: 'edit', hotkey: 'e' },
        { label: 'Duplicate as today', value: 'dup', hotkey: 'd' },
        { label: color.red('Delete'), value: 'del', hotkey: 'x' },
        { label: 'Back', value: 'back', hotkey: 'b' },
      ],
    });
    if (v === 'edit') await this.addFlow(t);
    else if (v === 'del') await this.deleteTx(t);
    else if (v === 'dup') {
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = t;
      this.ledger.transactions.push(newTransaction({ ...rest, transactionDate: todayLocal() }));
      this.save(`Duplicated "${t.title}" for today`);
    }
  }

  async deleteTx(t: Transaction): Promise<void> {
    const ok = await confirm({ top: this.top('Delete'), title: `Delete "${truncate(t.title, 40)}" (${money(t.amountPaise, this.cur)})? This cannot be undone.`, yes: 'Delete', danger: true });
    if (!ok) return;
    this.ledger.transactions = this.ledger.transactions.filter((x) => x.id !== t.id);
    this.save(`Deleted "${t.title}"`);
  }

  // ── Analytics ──
  async analyticsView(): Promise<void> {
    let month = thisMonth();
    let scroll = 0;
    for (;;) {
      const head = header(this.ledger, `Analytics · ${formatMonthLabel(month)}`);
      const body = analytics(this.ledger, month);
      const room = Math.max(5, rows() - head.length - 3);
      scroll = Math.max(0, Math.min(scroll, body.length - room));
      const more = body.length > room ? color.gray(` · ↑↓ scroll (${scroll + 1}-${Math.min(body.length, scroll + room)} of ${body.length})`) : '';
      paint([...head, ...body.slice(scroll, scroll + room), '', color.gray(`  ←→ change month · Esc back${more}`)]);
      const k = await readKey();
      if (k.name === 'left') month = shiftMonth(month, -1);
      else if (k.name === 'right' && month < thisMonth()) month = shiftMonth(month, 1);
      else if (k.name === 'up') scroll--;
      else if (k.name === 'down') scroll++;
      else if (k.name === 'pageup') scroll -= room;
      else if (k.name === 'pagedown' || k.name === 'space') scroll += room;
      else if (k.name === 'escape' || k.name === 'backspace' || k.ch === 'q') return;
    }
  }

  // ── Categories ──
  async createCategory(top: () => string[]): Promise<CategoryDef | null> {
    const cats = this.ledger.settings.categories;
    const label = await input({ top, label: 'Name the new category', placeholder: 'Rent', validate: (v) => validateCategoryLabel(v, cats) });
    if (label === null) return null;
    const used = new Set(cats.map((c) => c.color));
    const hex = await this.pickColor(top, CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[0]!);
    if (hex === null) return null;
    const made: CategoryDef = { id: newCategoryId(), label, color: hex };
    cats.push(made);
    this.save(`Added category "${label}"`);
    return made;
  }

  pickColor(top: () => string[], current: string): Promise<string | null> {
    return select({
      top,
      title: 'Pick a colour',
      initial: Math.max(0, CATEGORY_COLORS.indexOf(current)),
      choices: CATEGORY_COLORS.map((hex, i) => ({ label: `${color.hex(hex, '██████')} ${hex}`, value: hex, hotkey: String(i) })),
    });
  }

  async categories(): Promise<void> {
    for (;;) {
      const { categories } = this.ledger.settings;
      const counts = new Map<string, number>();
      for (const t of this.ledger.transactions) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
      const top = this.top(`Categories · ${categories.length}/${MAX_CATEGORIES}`);
      const choices: Choice<string>[] = categories.map((c) => ({ label: `${dot(c)} ${c.label}`, value: c.id, hint: plural(counts.get(c.id) ?? 0, 'transaction') }));
      choices.push({ label: color.cyan('+ New category'), value: '__new', hotkey: '+', disabled: categories.length >= MAX_CATEGORIES });
      const v = await select({ top, title: 'Your categories', choices });
      if (v === null) return;
      if (v === '__new') {
        await this.createCategory(top);
        continue;
      }
      const cat = categories.find((c) => c.id === v)!;
      const act = await select({
        top,
        title: `${cat.label}`,
        choices: [
          { label: 'Rename', value: 'rename', hotkey: 'r' },
          { label: 'Change colour', value: 'color', hotkey: 'c' },
          { label: color.red('Delete'), value: 'delete', hotkey: 'x', disabled: categories.length <= 1, hint: categories.length <= 1 ? 'you need at least one' : undefined },
        ],
      });
      if (act === 'rename') {
        const label = await input({ top, label: `Rename ${cat.label}`, initial: cat.label, validate: (s) => validateCategoryLabel(s, categories, cat.id) });
        if (label !== null) {
          cat.label = label;
          delete cat.emoji;
          this.save(`Renamed to "${label}"`);
        }
      } else if (act === 'color') {
        const hex = await this.pickColor(top, cat.color);
        if (hex) {
          cat.color = hex;
          this.save(`Recoloured "${cat.label}"`);
        }
      } else if (act === 'delete') {
        const n = counts.get(cat.id) ?? 0;
        const ok = await confirm({ top, title: `Delete "${cat.label}"?${n ? ` Its ${n} transactions will show as Uncategorised.` : ''}`, yes: 'Delete', danger: true });
        if (ok) {
          this.ledger.settings.categories = categories.filter((c) => c.id !== cat.id);
          this.ledger.settings.dashboardCategories = this.ledger.settings.dashboardCategories.filter((id) => id !== cat.id);
          this.save(`Deleted "${cat.label}"`);
        }
      }
    }
  }

  // ── Export / import ──
  async exportFlow(): Promise<void> {
    const top = this.top('Export');
    const kind = await select<'csv' | 'xlsx'>({
      top,
      title: `Export ${plural(this.ledger.transactions.length, 'transaction')} as…`,
      choices: [
        { label: 'Excel workbook (.xlsx)', value: 'xlsx', hotkey: 'x', hint: 'Transactions + Summary sheets' },
        { label: 'CSV (.csv)', value: 'csv', hotkey: 'c', hint: 'opens anywhere; re-importable' },
      ],
    });
    if (!kind) return;
    const docs = path.join(os.homedir(), 'Documents');
    const dir = fs.existsSync(docs) ? docs : process.cwd();
    const target = await input({ top, label: 'Save to', initial: path.join(dir, exportFilename(kind, todayLocal())), validate: (v) => (cleanPath(v) ? null : 'Enter a file path.') });
    if (target === null) return;
    paint([...top(), `  ${color.yellow('⠿')} Writing ${kind.toUpperCase()}…`]);
    let file: string;
    try {
      file = await writeExport(this.ledger, kind, cleanPath(target));
    } catch (e) {
      this.flash = color.red(`✖ Export failed: ${(e as Error).message}`);
      return;
    }
    const next = await select({
      top,
      title: `${color.green('✔')} Saved ${file}`,
      choices: [
        { label: 'Open it', value: 'open', hotkey: 'o' },
        { label: 'Show in File Explorer', value: 'show', hotkey: 'f' },
        { label: 'Done', value: 'done', hotkey: 'd' },
      ],
    });
    if (next === 'open') spawn('explorer.exe', [file], { detached: true, stdio: 'ignore' }).unref();
    if (next === 'show') spawn('explorer.exe', [`/select,${file}`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
    this.flash = color.green(`✔ Exported to ${file}`);
  }

  async importFlow(): Promise<void> {
    const top = () => [
      ...header(this.ledger, 'Import'),
      color.gray('  Bring data over from the LedgerX web app: Export → CSV there, then pick the file here.'),
      color.gray('  Tip: drag the file onto this window to paste its path. Already-imported rows are skipped.'),
      '',
    ];
    const raw = await input({ top, label: 'CSV file', validate: (v) => (fs.existsSync(cleanPath(v)) ? null : 'That file does not exist.') });
    if (raw === null) return;
    let text: string;
    try {
      text = fs.readFileSync(cleanPath(raw), 'utf8');
    } catch (e) {
      this.flash = color.red(`✖ ${(e as Error).message}`);
      return;
    }
    const r = importCsv(text, this.ledger.transactions, this.ledger.settings.categories);
    if (r.added === 0 && r.errors.length > 0 && r.skippedDuplicates === 0) {
      await pause([...top(), `  ${color.red('✖')} ${r.errors[0]}`]);
      return;
    }
    const summary = [
      `${color.green(String(r.added))} new transactions`,
      `${color.gray(String(r.skippedDuplicates))} already here (skipped)`,
      ...(r.categories.length > this.ledger.settings.categories.length ? [`${color.cyan(String(r.categories.length - this.ledger.settings.categories.length))} new categories`] : []),
      ...(r.errors.length ? [color.red(`${r.errors.length} rows could not be read`), ...r.errors.slice(0, 3).map((e) => color.gray(`  ${e}`))] : []),
      ...(r.fileCurrency && r.fileCurrency !== this.cur ? [color.yellow(`⚠ The file is in ${r.fileCurrency}, your ledger is in ${this.cur}. Amounts are not converted.`)] : []),
    ];
    const sumTop = () => [...top(), ...box(summary, { title: 'Ready to import' }).map((l) => `  ${l}`), ''];
    if (r.added === 0) {
      await pause(sumTop());
      return;
    }
    if (!(await confirm({ top: sumTop, title: `Import ${r.added} transactions?`, yes: 'Import' }))) return;
    this.ledger.transactions = r.transactions;
    this.ledger.settings.categories = r.categories;
    this.save(`Imported ${r.added} transactions`);
  }

  // ── Settings ──
  async settings(): Promise<void> {
    for (;;) {
      const s = this.ledger.settings;
      const top = this.top('Settings');
      const v = await select({
        top,
        title: 'Settings',
        choices: [
          { label: 'Display name', value: 'name', hint: s.displayName, hotkey: 'n' },
          { label: 'Opening balance', value: 'opening', hint: money(s.openingBalancePaise, s.currency), hotkey: 'o' },
          { label: 'Currency', value: 'currency', hint: `${s.currency} · ${CURRENCY_META[s.currency].name}`, hotkey: 'c' },
          { label: 'Data file', value: 'where', hint: dataFile(), hotkey: 'f' },
          { label: color.red('Erase everything'), value: 'erase', hotkey: 'x' },
        ],
      });
      if (v === null) return;
      if (v === 'name') {
        const name = await input({ top, label: 'What should LedgerX call you?', initial: s.displayName, validate: validateDisplayName });
        if (name !== null) {
          s.displayName = name;
          this.save('Name updated');
        }
      } else if (v === 'opening') {
        const amt = await input({
          top,
          label: 'Opening balance',
          hint: 'what you had before your first transaction; negative if in debt',
          initial: paiseToDecimal(s.openingBalancePaise),
          validate: (x) => {
            const r = parseRupees(x, { allowNegative: true, allowZero: true });
            return r.ok ? null : r.error;
          },
        });
        if (amt !== null) {
          s.openingBalancePaise = (parseRupees(amt, { allowNegative: true, allowZero: true }) as { paise: number }).paise;
          this.save('Opening balance updated');
        }
      } else if (v === 'currency') {
        const next = await select<Currency>({
          top,
          title: 'Currency',
          initial: CURRENCIES.indexOf(s.currency),
          choices: CURRENCIES.map((c) => ({ label: `${CURRENCY_META[c].symbol}  ${c} · ${CURRENCY_META[c].name}`, value: c })),
        });
        if (next && next !== s.currency) {
          const n = this.ledger.transactions.length;
          const ok =
            n === 0 ||
            (await confirm({
              top,
              title: `Switching to ${next} deletes all ${n} transactions (amounts are not converted). Export first if you want a copy. Continue?`,
              yes: `Delete and switch to ${next}`,
              danger: true,
            }));
          if (ok) {
            this.ledger.transactions = [];
            s.currency = next;
            s.openingBalancePaise = 0;
            this.save(`Currency is now ${next}`);
          }
        }
      } else if (v === 'where') {
        const k = await pause([...top(), `  ${color.bold('Your ledger lives in')}`, `  ${color.cyan(dataFile())}`, '', color.gray('  Back it up by copying that file. Set LEDGERX_HOME to use another folder.')], '  F open the folder · any other key to go back');
        if (k.ch.toLowerCase() === 'f') spawn('explorer.exe', [path.dirname(dataFile())], { detached: true, stdio: 'ignore' }).unref();
      } else if (v === 'erase') {
        const typed = await input({ top, label: `Type ${color.red('ERASE')} to delete every transaction, category and setting`, validate: (x) => (x === 'ERASE' || x === '' ? null : 'Type ERASE exactly, or press Esc.') });
        if (typed === 'ERASE') {
          this.ledger = emptyLedger();
          this.save('Everything erased. Fresh start!');
          return;
        }
      }
    }
  }
}

// ══ Shared helpers ═════════════════════════════════════════════════════════════

async function writeExport(ledger: Ledger, kind: 'csv' | 'xlsx', target: string): Promise<string> {
  let file = path.resolve(target);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, exportFilename(kind, todayLocal()));
  if (!file.toLowerCase().endsWith(`.${kind}`)) file += `.${kind}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const { settings, transactions } = ledger;
  if (kind === 'csv') fs.writeFileSync(file, toCsv(transactions, settings.currency, settings.categories), 'utf8');
  else fs.writeFileSync(file, Buffer.from(await buildWorkbook(transactions, settings, thisMonth())));
  return file;
}

function findCategory(ledger: Ledger, raw: string): CategoryDef | undefined {
  const q = raw.trim().toLowerCase();
  const cats = ledger.settings.categories;
  return cats.find((c) => c.id.toLowerCase() === q || c.label.toLowerCase() === q) ?? cats.find((c) => c.label.toLowerCase().startsWith(q));
}

const flag = (a: Args, ...names: string[]) => {
  for (const n of names) {
    const v = a.flags[n];
    if (typeof v === 'string') return v;
  }
  return undefined;
}

// ══ Scriptable commands ════════════════════════════════════════════════════════

const HELP = () => [
  '',
  ...header({ settings: { ...emptyLedger().settings, displayName: 'there' }, transactions: [] }, `LedgerX CLI ${VERSION}`).slice(1),
  `  ${color.bold('Usage')}  ledgerx ${color.gray('[command] [options]')}`,
  '',
  `  ${color.cyan('ledgerx')}                         open the interactive app`,
  `  ${color.cyan('ledgerx add')} <amount> <title> ${color.gray('--to <who> | --from <who> [--cat <category>] [--date <when>]')}`,
  `  ${color.cyan('ledgerx summary')}                 balance and this month at a glance`,
  `  ${color.cyan('ledgerx list')}  ${color.gray('[--month YYYY-MM] [--search text] [--limit 20]')}`,
  `  ${color.cyan('ledgerx stats')} ${color.gray('[YYYY-MM]')}         analytics for a month`,
  `  ${color.cyan('ledgerx categories')}              list your categories`,
  `  ${color.cyan('ledgerx export')} csv|xlsx ${color.gray('[--out <file or folder>]')}`,
  `  ${color.cyan('ledgerx import')} <file.csv>       import a LedgerX CSV export (web or CLI)`,
  `  ${color.cyan('ledgerx where')}                   show where your data file lives`,
  `  ${color.cyan('ledgerx help')} | ${color.cyan('--version')}`,
  '',
  `  ${color.bold('Examples')}`,
  color.gray('    ledgerx add 120 "Masala chai" --to "Chai Point" --cat food'),
  color.gray('    ledgerx add 5000 "Pocket money" --from Mom --date yesterday'),
  color.gray('    ledgerx list --search uber --limit 5'),
  color.gray('    ledgerx export xlsx --out %USERPROFILE%\\Desktop'),
  '',
  color.gray(`  Data: ${dataFile()}  (set LEDGERX_HOME to change)`),
  '',
];

async function runCommand(a: Args): Promise<void> {
  const ledger = loadLedger();
  const cur = ledger.settings.currency;
  switch (a.command) {
    case 'add': {
      const [amountRaw, ...titleParts] = a.positional;
      const to = flag(a, 'to', 't');
      const from = flag(a, 'from', 'f');
      if (!amountRaw || titleParts.length === 0) fail('Usage: ledgerx add <amount> <title> --to <who> | --from <who>');
      if ((to === undefined) === (from === undefined)) fail('Give exactly one of --to <who> (money spent) or --from <who> (money received).');
      const date = parseDateInput(flag(a, 'date', 'd') ?? 'today');
      if (!date.ok) fail(date.error);
      const catRaw = flag(a, 'cat', 'category', 'c');
      const cats = ledger.settings.categories;
      const cat = catRaw ? findCategory(ledger, catRaw) : (to === undefined ? cats.find((c) => c.id === 'miscellaneous') : undefined) ?? cats[0];
      if (!cat) fail(`No category called "${catRaw}". Try: ${ledger.settings.categories.map((c) => c.label).join(', ')}`);
      const checked = validateTransaction(
        { title: titleParts.join(' '), amount: amountRaw!, direction: to !== undefined ? 'TO' : 'FROM', counterparty: (to ?? from)!, category: cat!.id, transactionDate: (date as { date: string }).date },
        todayLocal(),
        ledger.settings.categories.map((c) => c.id),
      );
      if (!checked.ok) fail(Object.values(checked.errors)[0]!);
      const t = newTransaction((checked as { value: TransactionInput }).value);
      ledger.transactions.push(t);
      saveLedger(ledger);
      const bal = computeTotals(ledger.transactions, ledger.settings.openingBalancePaise).balance;
      print(`${color.green('✔')} Saved  ${txRow(t, ledger.settings.categories, cur, Math.min(cols() - 12, 90))}`, color.gray(`  Balance now ${money(bal, cur)}`));
      return;
    }
    case 'summary':
    case 'balance':
    case 'status':
      print(...header(ledger), ...dashboard(ledger, thisMonth()));
      return;
    case 'list':
    case 'ls': {
      const month = flag(a, 'month', 'm');
      const search = flag(a, 'search', 's')?.toLowerCase();
      const limit = Number(flag(a, 'limit', 'n') ?? (a.flags.all ? Infinity : 20));
      const list = sortTransactions(ledger.transactions).filter(
        (t) =>
          (!month || monthKey(t.transactionDate) === month) &&
          (!search || `${t.title} ${t.counterparty} ${categoryInfo(ledger.settings.categories, t.category).label}`.toLowerCase().includes(search)),
      );
      if (list.length === 0) return print(color.gray('No transactions found.'));
      print(...list.slice(0, limit).map((t) => `  ${txRow(t, ledger.settings.categories, cur)}`));
      if (list.length > limit) print(color.gray(`  … and ${list.length - limit} more (use --limit or --all)`));
      return;
    }
    case 'stats':
    case 'analytics': {
      const month = a.positional[0] ?? flag(a, 'month', 'm') ?? thisMonth();
      if (!/^\d{4}-\d{2}$/.test(month)) fail('Month must look like 2026-12.');
      print('', `  ${color.bold(`Analytics · ${formatMonthLabel(month)}`)}`, '', ...analytics(ledger, month), '');
      return;
    }
    case 'categories':
    case 'cats':
      print(...ledger.settings.categories.map((c) => `  ${dot(c)} ${c.label} ${color.gray(`(${c.id})`)}`));
      return;
    case 'export': {
      const kind = (a.positional[0] ?? 'csv').toLowerCase();
      if (kind !== 'csv' && kind !== 'xlsx') fail('Export as csv or xlsx.');
      const file = await writeExport(ledger, kind as 'csv' | 'xlsx', cleanPath(flag(a, 'out', 'o') ?? process.cwd()));
      print(`${color.green('✔')} Exported ${ledger.transactions.length} transactions to ${color.cyan(file)}`);
      return;
    }
    case 'import': {
      const file = cleanPath(a.positional.join(' '));
      if (!file || !fs.existsSync(file)) fail('Usage: ledgerx import <file.csv>');
      const r = importCsv(fs.readFileSync(file, 'utf8'), ledger.transactions, ledger.settings.categories);
      if (r.added > 0) {
        ledger.transactions = r.transactions;
        ledger.settings.categories = r.categories;
        saveLedger(ledger);
      }
      print(`${r.added > 0 ? color.green('✔') : color.yellow('•')} Imported ${r.added}, skipped ${r.skippedDuplicates} already present.`);
      if (r.fileCurrency && r.fileCurrency !== cur) print(color.yellow(`⚠ The file is in ${r.fileCurrency}, your ledger is in ${cur}. Amounts were not converted.`));
      for (const e of r.errors.slice(0, 10)) print(color.red(`  ${e}`));
      if (r.added === 0 && r.errors.length > 0) process.exitCode = 1;
      return;
    }
    case 'where':
      print(dataFile());
      return;
    default:
      fail(`Unknown command "${a.command}". Run ledgerx help.`);
  }
}

// ══ Entry ══════════════════════════════════════════════════════════════════════

export async function main(argv: readonly string[]): Promise<void> {
  const a = parseArgs(argv);
  if (a.flags.version || a.flags.v || a.command === 'version') return print(`ledgerx ${VERSION}`);
  if (a.command === 'help' || a.flags.help || a.flags.h || a.command === '/?') return print(...HELP());

  try {
    if (a.command) return await runCommand(a);
  } catch (e) {
    fail(e instanceof LedgerFileError ? e.message : (e as Error).stack ?? String(e));
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) fail('The interactive app needs a console window. Run ledgerx help for scriptable commands.');

  let ledger: Ledger;
  try {
    ledger = loadLedger();
  } catch (e) {
    return fail((e as Error).message);
  }
  const firstRun = !fs.existsSync(dataFile());
  const app = new App(ledger);
  const restore = () => {
    leaveFullscreen();
    stopKeys();
  };
  process.on('exit', restore);
  process.title = 'LedgerX';
  enterFullscreen();
  try {
    if (firstRun) await welcome(app);
    await app.run();
  } catch (e) {
    if (!(e instanceof QuitSignal)) {
      restore();
      throw e;
    }
  }
  restore();
  const bal = computeTotals(app.ledger.transactions, app.ledger.settings.openingBalancePaise).balance;
  print(`${color.gray('LedgerX closed. Balance')} ${bal < 0 ? color.red(money(bal, app.cur)) : color.green(money(bal, app.cur))}${color.gray('. See you soon!')}`);
  process.exit(0);
}

/** First launch: a short setup so the dashboard means something straight away. */
async function welcome(app: App): Promise<void> {
  const s = app.ledger.settings;
  const top = () => [
    ...header(app.ledger, 'Welcome!'),
    color.gray('  LedgerX keeps a private ledger on this PC. Nothing is uploaded, ever.'),
    color.gray('  Three quick questions (Esc skips):'),
    '',
  ];
  const name = await input({ top, label: 'What should we call you?', placeholder: 'Student', validate: (v) => (v ? validateDisplayName(v) : null) });
  if (name) s.displayName = name;
  const currency = await select<Currency>({
    top,
    title: 'Which currency?',
    choices: CURRENCIES.map((c) => ({ label: `${CURRENCY_META[c].symbol}  ${c} · ${CURRENCY_META[c].name}`, value: c })),
  });
  if (currency) s.currency = currency;
  const opening = await input({
    top,
    label: 'How much money do you have right now?',
    hint: 'your opening balance; 0 is fine',
    placeholder: '0',
    validate: (v) => {
      if (!v) return null;
      const r = parseRupees(v, { allowNegative: true, allowZero: true });
      return r.ok ? null : r.error;
    },
  });
  if (opening) s.openingBalancePaise = (parseRupees(opening, { allowNegative: true, allowZero: true }) as { paise: number }).paise;
  s.categories = s.categories.length ? s.categories : defaultCategories();
  app.save(`You're all set, ${s.displayName}! Press A to add your first transaction.`);
}
