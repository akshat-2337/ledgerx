import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // exceljs is imported lazily; pre-bundle it so the dev server never reloads the page on first export.
  // The ~900 kB exceljs chunk is intentionally lazy: it loads only when the user exports to Excel.
  build: { chunkSizeWarningLimit: 1000 },
  optimizeDeps: { include: ['exceljs'] },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
