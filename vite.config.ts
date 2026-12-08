import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { pyodideAssets } from './scripts/vite-pyodide-assets.ts';

export default defineConfig({
  plugins: [react(), pyodideAssets()],
  // exceljs is imported lazily; pre-bundle it so the dev server never reloads the page on first export.
  // The ~900 kB exceljs chunk and the ~1.1 MB Plotly chunk are intentionally lazy: exceljs loads only
  // for an Excel export, Plotly only when Analytics opens.
  build: { chunkSizeWarningLimit: 1200 },
  optimizeDeps: { include: ['exceljs'] },
  // The analytics worker is an ES module (it dynamically imports the same-origin Pyodide loader).
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
