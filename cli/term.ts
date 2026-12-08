/**
 * Tiny terminal toolkit for Windows cmd (conhost with VT processing, which Node enables on
 * Windows 10+). No dependencies: colours, a key reader, and a few full-screen widgets.
 */
import readline from 'node:readline';

const out = process.stdout;
const ESC = '\x1b[';

// ── Colour ────────────────────────────────────────────────────────────────────

export const color = {
  reset: `${ESC}0m`,
  bold: (s: string) => `${ESC}1m${s}${ESC}22m`,
  dim: (s: string) => `${ESC}2m${s}${ESC}22m`,
  inverse: (s: string) => `${ESC}7m${s}${ESC}27m`,
  red: (s: string) => `${ESC}91m${s}${ESC}39m`,
  green: (s: string) => `${ESC}92m${s}${ESC}39m`,
  yellow: (s: string) => `${ESC}93m${s}${ESC}39m`,
  cyan: (s: string) => `${ESC}96m${s}${ESC}39m`,
  magenta: (s: string) => `${ESC}95m${s}${ESC}39m`,
  gray: (s: string) => `${ESC}90m${s}${ESC}39m`,
  /** 24-bit foreground from #rrggbb. */
  hex: (hex: string, s: string) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return `${ESC}38;2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m${s}${ESC}39m`;
  },
  rgb: (r: number, g: number, b: number, s: string) => `${ESC}38;2;${r};${g};${b}m${s}${ESC}39m`,
};

/** Set LEDGERX_NO_COLOR or NO_COLOR to print plain text (useful when piping to a file). */
const plain = Boolean(process.env.NO_COLOR || process.env.LEDGERX_NO_COLOR) || !out.isTTY;
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
export const stripAnsi = (s: string) => s.replace(ANSI, '');
export const paintText = (s: string) => (plain ? stripAnsi(s) : s);

// ── Measuring and padding (ANSI-aware, wide-character-aware) ─────────────────

const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u;
const ZERO = /[̀-ͯ​-‏️ऀ-ःऺ-ॏ॑-ॗॢॣ]/u;

export function width(s: string): number {
  let w = 0;
  for (const ch of stripAnsi(s)) w += ZERO.test(ch) ? 0 : WIDE.test(ch) ? 2 : 1;
  return w;
}

/** Cuts plain text to `max` columns, adding an ellipsis when it had to cut. */
export function truncate(s: string, max: number): string {
  if (width(s) <= max) return s;
  let w = 0;
  let res = '';
  for (const ch of s) {
    const cw = width(ch);
    if (w + cw > max - 1) break;
    res += ch;
    w += cw;
  }
  return `${res}…`;
}

export const padEnd = (s: string, n: number) => s + ' '.repeat(Math.max(0, n - width(s)));
export const padStart = (s: string, n: number) => ' '.repeat(Math.max(0, n - width(s))) + s;
export const cols = () => Math.max(40, Math.min(out.columns || 100, 120));
export const rows = () => Math.max(16, out.rows || 30);

/** A horizontal bar of `cells` width, filled to `ratio` with ⅛-block precision. */
export function bar(ratio: number, cells: number, hex: string): string {
  const r = Math.max(0, Math.min(1, ratio));
  const eighths = Math.round(r * cells * 8);
  const full = Math.floor(eighths / 8);
  const part = eighths % 8;
  const partial = part ? '▏▎▍▌▋▊▉'[part - 1]! : '';
  const filled = '█'.repeat(full) + partial;
  const rest = Math.max(0, cells - full - (partial ? 1 : 0));
  return color.hex(hex, filled) + color.gray('·'.repeat(rest));
}

export function sparkline(values: readonly number[]): string {
  const ticks = '▁▂▃▄▅▆▇█';
  const max = Math.max(...values, 0);
  return values.map((v) => (v <= 0 ? color.gray('▁') : color.cyan(ticks[Math.min(7, Math.ceil((v / max) * 7))]!))).join('');
}

/** Rounded box around lines; `title` sits in the top border. */
export function box(lines: string[], opts: { title?: string; width?: number; tint?: (s: string) => string } = {}): string[] {
  const tint = opts.tint ?? color.gray;
  const inner = opts.width ?? Math.max(...lines.map(width), opts.title ? width(opts.title) + 2 : 0);
  const top = opts.title
    ? `${tint('╭─')} ${color.bold(opts.title)} ${tint(`${'─'.repeat(Math.max(0, inner - 1 - width(opts.title)))}╮`)}`
    : tint(`╭${'─'.repeat(inner + 2)}╮`);
  return [
    top,
    ...lines.map((l) => `${tint('│')} ${padEnd(l, inner)} ${tint('│')}`),
    tint(`╰${'─'.repeat(inner + 2)}╯`),
  ];
}

// ── Screen ────────────────────────────────────────────────────────────────────

let fullscreen = false;

export function enterFullscreen(): void {
  if (fullscreen) return;
  fullscreen = true;
  out.write(`${ESC}?1049h${ESC}?25l${ESC}H${ESC}2J`); // alternate buffer, hide cursor
}

export function leaveFullscreen(): void {
  if (!fullscreen) return;
  fullscreen = false;
  out.write(`${ESC}0m${ESC}?25h${ESC}?1049l`);
}

/** Redraws the whole screen in place (no flicker from clearing first). */
export function paint(lines: string[]): void {
  const max = rows() - 1;
  const shown = lines.length > max ? lines.slice(0, max) : lines;
  out.write(`${ESC}H${shown.map((l) => `${l}${ESC}0m${ESC}K`).join('\n')}${ESC}J`);
}

// ── Keys ──────────────────────────────────────────────────────────────────────

export interface Key {
  name: string;
  ch: string;
  ctrl: boolean;
  shift: boolean;
}

export class QuitSignal extends Error {
  constructor() {
    super('quit');
    this.name = 'QuitSignal';
  }
}

const queue: Key[] = [];
let waiter: ((k: Key) => void) | null = null;
let listening = false;

function startKeys(): void {
  if (listening) return;
  listening = true;
  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('keypress', (str: string | undefined, k: { name?: string; ctrl?: boolean; shift?: boolean } | undefined) => {
    const key: Key = { name: k?.name ?? str ?? '', ch: str ?? '', ctrl: Boolean(k?.ctrl), shift: Boolean(k?.shift) };
    if (waiter) {
      const w = waiter;
      waiter = null;
      w(key);
    } else queue.push(key);
  });
  out.on('resize', () => queue.push({ name: 'resize', ch: '', ctrl: false, shift: false }));
}

export function stopKeys(): void {
  if (!listening) return;
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.stdin.pause();
}

export async function readKey(): Promise<Key> {
  startKeys();
  const k = queue.shift() ?? (await new Promise<Key>((resolve) => (waiter = resolve)));
  if (k.ctrl && k.name === 'c') throw new QuitSignal();
  return k;
}

// ── Widgets ───────────────────────────────────────────────────────────────────

export interface Choice<T> {
  label: string;
  value: T;
  /** Shown dimmed to the right. */
  hint?: string;
  /** A single letter that picks this option directly. */
  hotkey?: string;
  disabled?: boolean;
}

const help = (s: string) => color.gray(s);

/** Arrow-key menu. Returns the chosen value, or null on Esc. */
export async function select<T>(opts: {
  top?: () => string[];
  title: string;
  choices: Choice<T>[];
  initial?: number;
  footer?: string;
}): Promise<T | null> {
  const { choices } = opts;
  let i = Math.max(0, Math.min(opts.initial ?? 0, choices.length - 1));
  const step = (d: number) => {
    for (let n = 0; n < choices.length; n++) {
      i = (i + d + choices.length) % choices.length;
      if (!choices[i]!.disabled) return;
    }
  };
  if (choices[i]?.disabled) step(1);
  for (;;) {
    const labelW = Math.max(...choices.map((c) => width(c.label)));
    const lines = [...(opts.top?.() ?? []), `  ${color.bold(opts.title)}`, ''];
    choices.forEach((c, n) => {
      const hk = c.hotkey ? color.gray(`${c.hotkey} `) : '  ';
      const label = padEnd(c.label, labelW);
      const hint = c.hint ? `  ${color.gray(c.hint)}` : '';
      if (c.disabled) lines.push(`    ${hk}${color.gray(label)}${hint}`);
      else if (n === i) lines.push(`  ${color.cyan('❯')} ${hk}${color.inverse(` ${label} `)}${hint}`);
      else lines.push(`    ${hk} ${label} ${hint}`);
    });
    lines.push('', help(opts.footer ?? '  ↑↓ move · Enter select · Esc back'));
    paint(lines);

    const k = await readKey();
    if (k.name === 'up') step(-1);
    else if (k.name === 'down' || k.name === 'tab') step(1);
    else if (k.name === 'home') {
      i = choices.length - 1;
      step(1);
    } else if (k.name === 'end') {
      i = 0;
      step(-1);
    } else if (k.name === 'return' || k.name === 'enter') return choices[i]!.value;
    else if (k.name === 'escape' || k.name === 'backspace') return null;
    else {
      const hit = choices.findIndex((c) => !c.disabled && c.hotkey && c.hotkey.toLowerCase() === k.ch.toLowerCase());
      if (hit >= 0) return choices[hit]!.value;
    }
  }
}

/**
 * Single-line text input with a live cursor. `validate` returns an error message or null.
 * Returns the trimmed text, or null on Esc.
 */
export async function input(opts: {
  top?: () => string[];
  label: string;
  initial?: string;
  placeholder?: string;
  hint?: string;
  validate?: (v: string) => string | null;
}): Promise<string | null> {
  let chars = Array.from(opts.initial ?? '');
  let cur = chars.length;
  let error: string | null = null;
  for (;;) {
    const before = chars.slice(0, cur).join('');
    const at = chars[cur] ?? ' ';
    const after = chars.slice(cur + 1).join('');
    const field = chars.length === 0 && opts.placeholder ? `${color.inverse(' ')}${color.gray(opts.placeholder)}` : `${before}${color.inverse(at)}${after}`;
    paint([
      ...(opts.top?.() ?? []),
      `  ${color.bold(opts.label)}${opts.hint ? `  ${color.gray(opts.hint)}` : ''}`,
      '',
      `  ${color.cyan('›')} ${field}`,
      '',
      error ? `  ${color.red(`✖ ${error}`)}` : '',
      '',
      help('  Enter confirm · Esc back'),
    ]);

    const k = await readKey();
    error = null;
    if (k.name === 'return' || k.name === 'enter') {
      const value = chars.join('').trim();
      const err = opts.validate?.(value) ?? null;
      if (err) error = err;
      else return value;
    } else if (k.name === 'escape') return null;
    else if (k.name === 'backspace') {
      if (cur > 0) {
        chars.splice(cur - 1, 1);
        cur--;
      }
    } else if (k.name === 'delete') chars.splice(cur, 1);
    else if (k.name === 'left') cur = Math.max(0, cur - 1);
    else if (k.name === 'right') cur = Math.min(chars.length, cur + 1);
    else if (k.name === 'home') cur = 0;
    else if (k.name === 'end') cur = chars.length;
    else if (k.ctrl && k.name === 'u') {
      chars = [];
      cur = 0;
    } else if (k.ch && !k.ctrl && k.ch >= ' ' && k.name !== 'resize') {
      const add = Array.from(k.ch.replace(/[\r\n]/g, ''));
      chars.splice(cur, 0, ...add);
      cur += add.length;
    }
  }
}

export async function confirm(opts: { top?: () => string[]; title: string; yes?: string; no?: string; danger?: boolean }): Promise<boolean> {
  const yes = opts.yes ?? 'Yes';
  const v = await select({
    top: opts.top,
    title: opts.title,
    initial: 1,
    choices: [
      { label: opts.danger ? color.red(yes) : yes, value: true, hotkey: 'y' },
      { label: opts.no ?? 'No', value: false, hotkey: 'n' },
    ],
  });
  return v === true;
}

/** Shows lines until any key; returns that key. */
export async function pause(lines: string[], footer = '  Press any key to go back'): Promise<Key> {
  paint([...lines, '', help(footer)]);
  for (;;) {
    const k = await readKey();
    if (k.name !== 'resize') return k;
    paint([...lines, '', help(footer)]);
  }
}
