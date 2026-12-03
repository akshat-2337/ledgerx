# LedgerX

A private, local-first personal finance tracker for students and young adults. Record money in and out, see your balance and this month's spending at a glance, and export everything to CSV or Excel.

There is no login, no backend and no analytics. Everything lives in the browser (IndexedDB) and nothing is uploaded.

## Run it

```powershell
npm install
npm run dev        # http://localhost:5173
npm test           # 147 tests (unit + component + persistence + export)
npm run typecheck
npm run build      # production bundle in dist/
npm run preview    # serve dist/ on http://localhost:4173
```

Developed and tested on Node 24.

## What's in v1.0

- **Dashboard** with a balance panel (green / neutral / red, always with a sign and a text label) and three outline-only category cards for the current month: 🍔 Food (yellow), 🚌 Travel (orange), 🎒 Miscellaneous (blue).
- **Transactions**: add, edit, delete (with confirmation). Expand a row for details and actions.
- **Persistence** in IndexedDB, with write-then-confirm semantics (success is only shown after the browser commits the write), a versioned schema, and multi-tab sync.
- **Export** to CSV (UTF-8, formula-injection safe) and a genuine `.xlsx` with *Transactions* and *Summary* sheets.
- **Profile** (name + avatar preset), **light/dark theme** (follows the OS on first visit), **opening balance**, and a **currency** setting (Indian rupees or US dollars).
- Collapsible navigation (rail on desktop, drawer on mobile), reduced-motion support, keyboard-complete flows.
- **AI Insights** is a disabled "Coming soon" item. It does nothing and makes no requests.

## Decisions worth knowing

| Topic | Decision |
|---|---|
| Money | Stored and summed as **integer paise**, never floats. Balance is always *derived* from the records (opening balance + credits − debits); it is never stored. |
| Months | `transactionDate` is a plain `YYYY-MM-DD` string, so timezones can't move a transaction into another month. The "current month" refreshes at local midnight and when the window regains focus. |
| Category cards | Three, matching the three named categories (the brief mentioned five but defined only three). Only `TO` transactions count as spending. |
| Direction default | The Add form pre-selects **TO** (the common case); category has no default, so a category is never assigned silently. |
| CSV BOM | The CSV starts with a UTF-8 BOM so Excel shows emoji and Indian-language text correctly. Some strict parsers will see it as part of the first header. |
| CSV formulas | User text starting with `= + - @` (or tab/CR) gets a leading `'`. Genuine negative amounts are left numeric. In `.xlsx`, text is always a plain string cell, so no prefix is needed. |
| Excel amounts | In rupees, non-negative amounts use an Indian lakh/crore format and negatives a standard red `-₹#,##0.00` format; in dollars, `$#,##0.00` throughout (so a negative figure over ₹1 lakh groups in the western style). |
| Currency | Switching currency **permanently erases all transactions and the opening balance** (amounts can't be converted), after a warning dialog with Cancel as the default. Profile and theme are kept. Existing v1 data migrates to rupees. Amounts stay integer minor units internally. |
| Table | All transactions render at once (no pagination); fine for personal use, revisit if lists reach many thousands. |

## Project layout

```
src/
  lib/        money, dates, calc, validation, csv, xlsx, idb, repository, hooks
  state/      store (React context; serialised writes; commit-before-update)
  components/ UI (AppShell, Sidebar, BalancePanel, TransactionTable, dialogs, ExportMenu, …)
  test/       one file per build stage + shared helpers
public/       theme-init.js (sets the theme before first paint), favicon
```

`Repository` (`src/lib/repository.ts`) is the single persistence seam: `idb.ts` implements it for the browser, an in-memory version backs the tests.

## Privacy and data safety

- Fonts (Space Grotesk, IBM Plex Sans) are bundled locally; the production build makes no third-party requests.
- Clearing site data or using a private window removes your records. Use **Export** for an external copy.
- Only the Excel library (~256 kB gzipped) is lazy-loaded, and only when you export to Excel.

## Known limitations / next

- Data is per browser and per device; there is no sync or backup other than export.
- No import, budgets, recurring transactions or multiple accounts (out of scope for v1.0).
- `npm audit` reports one moderate advisory in `uuid` (via `exceljs`). It concerns the v3/v5/v6 generators when given an output buffer; exceljs only calls `v4()` without one, so it is not reachable here. The suggested fix downgrades exceljs to an old major, so it was not applied.
- The `.xlsx` was validated by round-tripping through exceljs and inspecting the raw OOXML, not by opening it in Excel itself.
