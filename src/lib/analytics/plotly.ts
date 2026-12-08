import type { PlotSpec } from './types';

/** The small part of Plotly.js the analytics charts use. */
export interface PlotlyEventPoint {
  customdata?: unknown;
}
export interface PlotlyElement extends HTMLDivElement {
  on?(event: 'plotly_click', handler: (e: { points?: PlotlyEventPoint[] }) => void): void;
  removeAllListeners?(event: string): void;
}
export interface PlotlyLike {
  react(el: HTMLElement, data: unknown[], layout: unknown, config: unknown): Promise<unknown>;
  purge(el: HTMLElement): void;
  Plots: { resize(el: HTMLElement): unknown };
}

let plotlyPromise: Promise<PlotlyLike> | null = null;

/**
 * Lazily loads the locally bundled `plotly.js-basic-dist-min` (scatter, bar and pie traces only).
 * It is a separate chunk, so Dashboard and Settings never download it.
 */
export function loadPlotly(): Promise<PlotlyLike> {
  plotlyPromise ??= import('plotly.js-basic-dist-min').then((m) => (m.default ?? m) as unknown as PlotlyLike);
  plotlyPromise.catch(() => {
    plotlyPromise = null;
  });
  return plotlyPromise;
}

/** Interaction stays limited to hover and click: no modebar, links, uploads, zoom or editing. */
export const PLOT_CONFIG = {
  displayModeBar: false,
  displaylogo: false,
  showLink: false,
  showSendToCloud: false,
  showEditInChartStudio: false,
  showTips: false,
  scrollZoom: false,
  doubleClick: false,
  editable: false,
  responsive: false,
  staticPlot: false,
};

export type ThemeTokens = Record<string, string>;

/** Reads the current theme's colours from the CSS custom properties. */
export function readThemeTokens(root: HTMLElement = document.documentElement): ThemeTokens {
  const css = getComputedStyle(root);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const ink = v('--ink', '#1b1b1f');
  return {
    surface: v('--surface', '#ffffff'),
    ink,
    muted: v('--ink-2', '#5a5a64'),
    grid: v('--border', '#e2e0da'),
    accentLine: ink,
    received: v('--pos-line', '#2f9e5b'),
    spent: v('--neg-line', '#d64545'),
    font: v('--font-body', 'system-ui, sans-serif'),
  };
}

function hexToRgba(color: string, alpha: number): string | null {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Replaces "theme:<token>" strings produced by Python with concrete colours. */
export function resolveThemeTokens<T>(value: T, tokens: ThemeTokens): T {
  if (typeof value === 'string' && value.startsWith('theme:')) {
    const name = value.slice(6);
    if (name === 'accentFill') return (hexToRgba(tokens.ink ?? '', 0.09) ?? 'rgba(127,127,127,0.12)') as T;
    return (tokens[name] ?? value) as T;
  }
  if (Array.isArray(value)) return value.map((v) => resolveThemeTokens(v, tokens)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveThemeTokens(v, tokens)])) as T;
  }
  return value;
}

/** Python's spec + the theme's typography and surfaces. */
export function themedSpec(spec: PlotSpec, tokens: ThemeTokens): { data: unknown[]; layout: Record<string, unknown> } {
  const data = resolveThemeTokens(spec.data, tokens);
  const layout = resolveThemeTokens(spec.layout, tokens) as Record<string, Record<string, unknown> | unknown>;
  const axis = (a: unknown) => ({
    color: tokens.muted,
    gridcolor: tokens.grid,
    linecolor: tokens.grid,
    tickfont: { color: tokens.muted },
    ...(a as Record<string, unknown>),
  });
  return {
    data,
    layout: {
      ...layout,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { family: tokens.font, color: tokens.ink, size: 13 },
      hoverlabel: { bgcolor: tokens.surface, bordercolor: tokens.grid, font: { color: tokens.ink, family: tokens.font, size: 13 }, align: 'left' },
      legend: { ...(layout.legend as Record<string, unknown>), font: { color: tokens.ink } },
      xaxis: axis(layout.xaxis),
      yaxis: axis(layout.yaxis),
      autosize: true,
    },
  };
}
