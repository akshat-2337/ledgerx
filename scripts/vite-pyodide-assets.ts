import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Serves (dev) and emits (build) the pinned Pyodide runtime on the app's own origin, under
 * `${BASE_URL}pyodide/`. Nothing is fetched from a CDN at runtime: the files come straight from the
 * exact `pyodide` version in node_modules, so `npm ci && npm run build` is fully reproducible.
 *
 * Only the core runtime is shipped (no extra wheels): the analytics module uses the standard library.
 */
export const PYODIDE_FILES = [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
] as const;

const MIME: Record<string, string> = {
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.json': 'application/json; charset=utf-8',
};

export function pyodideAssets(options: { dir?: string } = {}): Plugin {
  const outDir = options.dir ?? 'pyodide';
  let pkgDir = '';
  let base = '/';

  return {
    name: 'ledgerx-pyodide-assets',
    configResolved(config) {
      base = config.base;
      pkgDir = path.resolve(config.root, 'node_modules', 'pyodide');
      for (const f of PYODIDE_FILES) {
        try {
          statSync(path.join(pkgDir, f));
        } catch {
          throw new Error(`Pyodide runtime file missing: ${f}. Run "npm install" so node_modules/pyodide is present.`);
        }
      }
    },
    configureServer(server) {
      const prefix = `${base.replace(/\/?$/, '/')}${outDir}/`;
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0] ?? '';
        if (!url.startsWith(prefix)) return next();
        const name = url.slice(prefix.length);
        if (!(PYODIDE_FILES as readonly string[]).includes(name)) return next();
        res.setHeader('Content-Type', MIME[path.extname(name)] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(readFileSync(path.join(pkgDir, name)));
      });
    },
    generateBundle() {
      for (const f of PYODIDE_FILES) {
        this.emitFile({ type: 'asset', fileName: `${outDir}/${f}`, source: readFileSync(path.join(pkgDir, f)) });
      }
    },
  };
}
