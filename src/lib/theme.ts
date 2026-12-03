import type { Theme } from '../types';

const KEY = 'ledgerx-theme';

export function currentTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** Applies instantly to the whole document and remembers it for the pre-render script. */
export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* the IndexedDB copy still holds the choice */
  }
}
