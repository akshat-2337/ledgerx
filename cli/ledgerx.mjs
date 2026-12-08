#!/usr/bin/env node
// LedgerX CLI entry point. Runs the TypeScript sources directly on Node 24+ (no build step).
if (process.platform !== 'win32') {
  console.error('The LedgerX CLI is built for Windows cmd. Use the web app (npm run dev) on other systems.');
  process.exit(1);
}
const [major] = process.versions.node.split('.').map(Number);
if (major < 24) {
  console.error(`The LedgerX CLI needs Node.js 24 or newer (you have ${process.versions.node}).`);
  process.exit(1);
}
await import('./hooks.mjs');
const { main } = await import('./main.ts');
await main(process.argv.slice(2));
