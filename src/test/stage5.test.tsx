import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCurrentMonth, useToday } from '../lib/hooks';
import { createMemoryRepository } from '../lib/repository';
import { makeTx, renderApp } from './helpers';

/* ───────────── helpers ───────────── */
function mockMedia(matching: (q: string) => boolean) {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: matching(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

/* ───────────── month rollover ───────────── */
describe('Stage 5: current-month refresh', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  it('rolls over at local midnight without a reload', () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 0));
    const { result } = renderHook(() => useCurrentMonth());
    expect(result.current).toBe('2026-12');
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(result.current).toBe('2027-01');
  });

  it('refreshes when the window regains focus or the tab becomes visible', () => {
    vi.setSystemTime(new Date(2026, 5, 30, 12, 0, 0));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe('2026-06-30');
    vi.setSystemTime(new Date(2026, 6, 2, 9, 0, 0)); // laptop slept across month end
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(result.current).toBe('2026-07-02');
    vi.setSystemTime(new Date(2026, 6, 3, 9, 0, 0));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe('2026-07-03');
  });
});

describe('Stage 5: month rollover reflected in the dashboard', () => {
  afterEach(() => vi.useRealTimers());
  it('last month’s spending leaves the cards when the month changes', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 30));
    renderApp(createMemoryRepository({ transactions: [makeTx({ amountPaise: 45000, category: 'food', transactionDate: '2026-12-31' })] }));
    const panel = () => screen.getByRole('region', { name: /current balance/i });
    await waitFor(() => expect(panel()).toHaveTextContent('December 2026'));
    const foodAmount = () => (within(panel()).getByRole('heading', { name: /food/i }).closest('li') as HTMLElement).querySelector('.cat-amount')!.textContent;
    expect(foodAmount()).toBe('₹450.00');
    await act(async () => {
      vi.advanceTimersByTime(40_000);
    });
    await waitFor(() => expect(panel()).toHaveTextContent('January 2027'));
    expect(foodAmount()).toBe('₹0.00');
    expect(panel().querySelector('.balance-amount')!.textContent).toBe('−₹450.00'); // balance unaffected
  });
});

/* ───────────── accessibility structure ───────────── */
describe('Stage 5: accessibility', () => {
  it('has a skip link targeting the focusable main landmark, and one h1', async () => {
    renderApp();
    await screen.findByRole('button', { name: /\+ add transaction/i });
    const skip = screen.getByRole('link', { name: /skip to main content/i });
    expect(skip).toHaveAttribute('href', '#main');
    const main = document.getElementById('main')!;
    expect(main.tagName).toBe('MAIN');
    expect(main).toHaveAttribute('tabindex', '-1');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('every form control in the add dialog has an accessible name and errors are linked', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('button', { name: /\+ add transaction/i }));
    const d = screen.getByRole('dialog', { name: /add transaction/i });
    for (const el of within(d).getAllByRole('textbox')) expect(el).toHaveAccessibleName();
    expect(within(d).getByRole('combobox')).toHaveAccessibleName(/category/i);
    expect(within(d).getByRole('group', { name: /direction/i })).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: /^add transaction$/i }));
    for (const el of d.querySelectorAll('[aria-invalid="true"]')) {
      const ids = el.getAttribute('aria-describedby')!.split(' ');
      expect(ids.some((id) => document.getElementById(id)?.classList.contains('field-error'))).toBe(true);
    }
  });

  it('table has real headers; row toggles expose expanded state', async () => {
    renderApp(createMemoryRepository({ transactions: [makeTx({ title: 'Chai' })] }));
    await screen.findByRole('button', { name: /chai/i });
    expect(screen.getAllByRole('columnheader').every((h) => h.getAttribute('scope') === 'col')).toBe(true);
    expect(screen.getByRole('button', { name: /chai/i })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('region', { name: /transactions table/i })).toHaveAttribute('tabindex', '0'); // keyboard-scrollable
  });

  it('dismisses dialogs and returns focus to the control that opened them (edit flow)', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: [makeTx({ title: 'Snack' })] }));
    await user.click(await screen.findByRole('button', { name: /snack/i }));
    const editBtn = screen.getByRole('button', { name: /^edit$/i });
    await user.click(editBtn);
    const d = screen.getByRole('dialog', { name: /edit transaction/i });
    await user.click(within(d).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(editBtn).toHaveFocus());
  });

  it('after deleting a row, focus lands on a real control instead of being lost', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: [makeTx({ title: 'Gone soon' })] }));
    await user.click(await screen.findByRole('button', { name: /gone soon/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^delete$/i }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: /\+ add transaction/i })).toHaveFocus());
  });

  it('opening the profile editor leaves the menu button focused when the opener is hidden', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('button', { name: /\+ add transaction/i });
    await user.click(screen.getByRole('button', { name: /student/i }));
    await user.click(within(screen.getByRole('dialog', { name: /edit profile/i })).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
  });
});

/* ───────────── colour contrast (WCAG AA) ───────────── */
describe('Stage 5: WCAG AA colour contrast of the design tokens', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const block = (selector: string) => {
    const start = css.indexOf(selector + ' {');
    const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start));
    return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1]!, m[2]!]));
  };
  const light = block(':root');
  const dark = { ...light, ...block(":root[data-theme='dark']") };

  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  };
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  // [foreground token, background token, minimum ratio, what it is]
  const TEXT = 4.5;
  const NON_TEXT = 3;
  const pairs: [string, string, number, string][] = [
    ['ink', 'bg', TEXT, 'body text'],
    ['ink', 'surface', TEXT, 'panel text'],
    ['ink', 'surface-2', TEXT, 'text on hovered rows / segmented'],
    ['ink-2', 'bg', TEXT, 'muted text on page'],
    ['ink-2', 'surface', TEXT, 'muted text on panels'],
    ['ink-2', 'surface-2', TEXT, 'muted text on hover/table header'],
    ['on-accent', 'accent', TEXT, 'primary button label'],
    ['on-danger', 'danger', TEXT, 'danger button label'],
    ['bg', 'ink', TEXT, 'active nav item / selected segment / toast'],
    ['pos-fg', 'surface', TEXT, 'positive balance amount'],
    ['neg-fg', 'surface', TEXT, 'negative balance amount / error icons'],
    ['pos-line', 'surface', NON_TEXT, 'positive balance outline'],
    ['neg-line', 'surface', NON_TEXT, 'negative balance / error outline'],
    ['food-line', 'surface', 1.8, 'yellow Food outline (decorative: the card is also labelled)'],
    ['travel-line', 'surface', 2.5, 'orange Travel outline (decorative)'],
    ['misc-line', 'surface', NON_TEXT, 'blue Miscellaneous outline'],
    ['ok-fg', 'surface', TEXT, 'credit amounts'],
    ['ok-fg', 'surface-2', TEXT, 'credit amounts on hovered row'],
    ['err-fg', 'surface', TEXT, 'field errors / outline-danger'],
    ['err-fg', 'bg', TEXT, 'errors on page background'],
    ['err-fg', 'surface-2', TEXT, 'outline-danger hover'],
    ['focus', 'surface', NON_TEXT, 'focus ring on panels'],
    ['focus', 'bg', NON_TEXT, 'focus ring on page'],
    ['danger', 'surface', NON_TEXT, 'danger outline'],
  ];

  for (const [themeName, tokens] of [['light', light], ['dark', dark]] as const) {
    for (const [fg, bg, min, what] of pairs) {
      it(`${themeName}: ${what} (${fg} on ${bg}) ≥ ${min}:1`, () => {
        expect(tokens[fg], `token --${fg} missing`).toBeDefined();
        expect(tokens[bg], `token --${bg} missing`).toBeDefined();
        expect(ratio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });
    }
  }
});

/* ───────────── mobile drawer (PRD acceptance 14) ───────────── */
describe('Stage 5: mobile navigation drawer', () => {
  let restore = () => {};
  beforeEach(() => {
    restore = mockMedia((q) => q.includes('max-width: 767px'));
  });
  afterEach(() => restore());

  const sidebar = () => document.querySelector('.sidebar') as HTMLElement;
  const content = () => document.querySelector('.content-col') as HTMLElement;

  it('starts closed; the menu button opens it and makes the page behind inert', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('button', { name: /\+ add transaction/i });
    expect(sidebar()).toHaveAttribute('data-open', 'false');
    expect(content()).not.toHaveAttribute('inert');

    const menu = screen.getByRole('button', { name: /expand navigation/i });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    await user.click(menu);
    expect(sidebar()).toHaveAttribute('data-open', 'true');
    expect(content()).toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: /collapse navigation/i })).toHaveAttribute('aria-expanded', 'true');
    // focus moves into the drawer
    expect(sidebar().contains(document.activeElement)).toBe(true);
  });

  it('closes with Escape and returns focus to the menu button', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('button', { name: /\+ add transaction/i });
    await user.click(screen.getByRole('button', { name: /expand navigation/i }));
    await user.keyboard('{Escape}');
    expect(sidebar()).toHaveAttribute('data-open', 'false');
    expect(content()).not.toHaveAttribute('inert');
    expect(document.getElementById('menu-button')).toHaveFocus();
  });

  it('closes via the close control, the backdrop, and the menu button', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('button', { name: /\+ add transaction/i });
    const open = () => user.click(screen.getByRole('button', { name: /expand navigation/i }));

    await open();
    await user.click(screen.getByRole('button', { name: /close navigation/i }));
    expect(sidebar()).toHaveAttribute('data-open', 'false');

    await open();
    fireEvent.click(document.querySelector('.backdrop')!);
    expect(sidebar()).toHaveAttribute('data-open', 'false');

    await open();
    await user.click(screen.getByRole('button', { name: /collapse navigation/i }));
    expect(sidebar()).toHaveAttribute('data-open', 'false');
  });

  it('navigating closes the drawer; AI Insights stays disabled and does nothing', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('button', { name: /\+ add transaction/i });
    await user.click(screen.getByRole('button', { name: /expand navigation/i }));
    const ai = screen.getByRole('button', { name: /ai insights/i });
    expect(ai).toHaveAttribute('aria-disabled', 'true');
    await user.click(ai);
    expect(sidebar()).toHaveAttribute('data-open', 'true'); // still open: nothing happened
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(sidebar()).toHaveAttribute('data-open', 'false');
    expect(screen.getByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
  });

  it('opening the profile editor from the drawer closes the drawer and restores focus sensibly', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('button', { name: /\+ add transaction/i });
    await user.click(screen.getByRole('button', { name: /expand navigation/i }));
    await user.click(screen.getByRole('button', { name: /student/i }));
    expect(sidebar()).toHaveAttribute('data-open', 'false');
    const d = screen.getByRole('dialog', { name: /edit profile/i });
    await user.click(within(d).getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.getElementById('menu-button')).toHaveFocus());
  });
});
