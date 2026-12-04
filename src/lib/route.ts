import { useEffect, useSyncExternalStore } from 'react';

/**
 * Two-page routing without a router library:
 *   /      → the landing page
 *   /app   → the tracker (dashboard + settings)
 * The dev server and `vite preview` fall back to index.html for /app; a static host needs the same SPA fallback.
 */
export type Route = 'landing' | 'app';

const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');
export const APP_PATH = `${BASE}/app`;
export const HOME_PATH = `${BASE}/`;

export function routeFromPath(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '');
  return path === APP_PATH || path.startsWith(`${APP_PATH}/`) ? 'app' : 'landing';
}

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
}

const getPath = () => window.location.pathname;

export function useRoute(): Route {
  return routeFromPath(useSyncExternalStore(subscribe, getPath, getPath));
}

/** Client-side navigation: pushes history and notifies `useRoute` listeners. */
export function navigate(path: string): void {
  if (window.location.pathname === path) return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Plain left-clicks are handled in-app; modified clicks (new tab, etc.) keep native link behaviour. */
export function isPlainLeftClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** Keeps the tab title in step with the page; each page starts at the top. */
export function usePageMeta(title: string): void {
  useEffect(() => {
    document.title = title;
    window.scrollTo(0, 0);
  }, [title]);
}
