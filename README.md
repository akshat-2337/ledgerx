# LedgerX

**Know where your money actually goes.** LedgerX is a private money tracker that runs entirely in your browser. You don't need an account, there's no server, and your data never leaves your device.

LedgerX is made for students and young adults who want quick answers to two questions:

1. *How much money do I have right now?*
2. *Where did this month's money go?*

You record money coming in and going out. LedgerX works out your balance, shows this month's spending by category, and exports everything to CSV or Excel whenever you want a copy.

---

## Highlights

- 🔒 **Private by design.** No login, no backend, no tracking, no third-party requests. Data is kept in your browser's IndexedDB.
- 🏷️ **Your own categories.** Start with Food, Travel and Miscellaneous, then add, rename, recolour or delete them, up to 10 in total.
- 📊 **A dashboard that answers questions.** Your balance is coloured by state (credit, zero or debt). Category tiles show this month's spending; click one to see all its transactions.
- 💱 **INR or USD**, with proper formatting for each, including lakh/crore grouping for rupees.
- 📈 **An Analytics page.** Six interactive charts, headline figures, a sortable category breakdown and drill-down, all computed by Python running locally in your browser (Pyodide in a Web Worker).
- 📤 **Export to CSV or Excel.** The Excel file is a real `.xlsx` with a Transactions sheet and a Summary sheet.
- 🌗 **Light and dark themes** with no flash of the wrong theme on load.
- ♿ **Accessible.** It works fully from the keyboard, labels everything for screen readers, respects reduced motion, and stays usable down to 320px wide.

---

## Contents

- [Quick start](#quick-start)
- [Using LedgerX](#using-ledgerx)
- [Categories](#categories)
- [Analytics](#analytics)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Design decisions](#design-decisions)
- [Privacy and data safety](#privacy-and-data-safety)
- [Known limitations](#known-limitations)

---

## Quick start

You need **Node.js 24** or newer. To run the Python tests (and the frontend tests that use the Python engine) you also need **Python 3.10+** on your `PATH` as `python3` or `python`; nothing needs to be `pip install`ed.

```bash
npm install
npm run dev
```

Open <http://localhost:5173> for the landing page, or <http://localhost:5173/app> to go straight to the tracker.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm test` | Runs the frontend test suite (Vitest). The Analytics UI tests run the real Python engine through CPython and are skipped if Python is missing |
| `python -m unittest discover -s tests/python` | Runs the Python analytics engine tests |
| `npm run typecheck` | Type-checks the project |
| `npm run build` | Type-checks, then builds the production bundle into `dist/` |
| `npm run preview` | Serves `dist/` at <http://localhost:4173> |

> **Deploying:** LedgerX is a static site. The host must send `/app` back to `index.html` (an SPA fallback), because the app does its own routing.

---

## Using LedgerX

```mermaid
flowchart LR
    L([Landing page /]) --> A[Tracker /app]
    A --> D[Dashboard]
    D --> B[Balance panel]
    D --> C[Category tiles<br/>up to 3, your pick]
    C --> CT[All transactions<br/>in that category]
    D --> T[Transaction table]
    T --> E[Add · edit · delete]
    D --> X[Export CSV / Excel]
    A --> AN[Analytics]
    AN --> AN1[Filters · six charts · insights]
    AN --> AN2[Breakdown · drill-down · CSV exports]
    A --> S[Settings]
    S --> S1[Profile · theme · currency]
    S --> S2[Opening balance]
    S --> S3[Manage categories]
```

Each transaction has:

| Field | Meaning |
|---|---|
| **Title** | What it was for, e.g. "Bus pass" |
| **Amount** | A positive number; the direction gives it its sign |
| **Direction** | **TO** someone (money out) or **FROM** someone (money in) |
| **Counterparty** | Who the money went to or came from |
| **Category** | One of your categories |
| **Date** | The calendar day it happened |

The **opening balance** is the money you already had before you started recording. It can be zero or negative.

---

## Categories

Categories belong to you, and you manage them in **Settings → Categories**.

| Action | What happens |
|---|---|
| **Add** | Pick a name (up to 24 characters, no duplicates) and a colour from the swatches or a custom colour picker. You can have up to **10**. |
| **Edit** | Change the name and colour. The dialog tells you how many transactions use the category. When you save, **every one of those transactions shows the new name and colour straight away**. |
| **Delete** | Its transactions are kept and show as **Uncategorised** until you give them a new category. You can't delete your last category. |
| **Choose for dashboard** | The ✏️ button on the balance panel picks up to **3** categories to show as dashboard tiles. |

Renaming is instant and safe because each transaction stores the category's **id**, not its name. The table, the tiles and the exports all look up the current name and colour when they show a transaction.

---

## Analytics

Open **Analytics** from the sidebar (just below Dashboard). It answers "where does my money go?" for any period, using only your saved transactions.

| Part | What it shows |
|---|---|
| **Filters** | Period (This month, Last month, Last 30/90 days, This year, All time, Custom range), a multi-select of categories (including **Uncategorised** when transactions belong to deleted categories), a comparison toggle and Reset. Filters are kept while you move between pages in the same session. |
| **Summary** | Total spent, Money received, Net cash flow (received − spent, never including the opening balance), Purchases, Average purchase, Average daily spend (over every day in the range, including days with no purchases). |
| **Charts** | Spending by category (donut), Spending over time (with an optional dashed line for the previous period, aligned day by day), Category spending over time (stacked), Top 10 counterparties, Weekday pattern (total, or average per occurrence of that weekday), Money received vs spent. |
| **Spending insights** | Up to four plain factual statements (largest category, change vs the previous period, top counterparty, days with no purchases). No AI is involved. |
| **Details** | A sortable category breakdown that reconciles exactly with the cards, median and largest purchase, and a read-only purchase list. Click a chart, a legend entry or an **Inspect** button to narrow the list; global figures never change when you do. |
| **Exports** | *Export filtered purchases (CSV)*: every money-out record in the selected dates and categories (chart selections are ignored). *Export analytics summary (CSV)*: scope, the six figures and the breakdown. The Dashboard's export is unchanged. |

Rules worth knowing:

- "Spent" means **TO** records only. **FROM** records are "received"; they are never treated as refunds or income and never subtracted from spending.
- Future-dated transactions are left out (with a note) until their date arrives; they stay saved and still count on the Dashboard as before.
- Comparison uses the **immediately preceding interval of the same length** (e.g. 1–8 Dec compares with 23–30 Nov). It's off for All time, and shows "No previous records" / "No previous spending" instead of a misleading percentage.
- Time buckets are daily up to 45 days, Monday-based weeks up to 180 days, then calendar months (you can override this). Partial first and last buckets are clipped to the range and labelled with their exact dates.
- Counterparties are grouped after trimming, collapsing spaces and ignoring case. There's no fuzzy matching, so "Canteen" and "Canteen 2" stay separate.

### How Analytics is built

```mermaid
flowchart LR
    ST[Store<br/>transactions + settings] --> H[useAnalytics<br/>snapshot + revision]
    H -->|JSON request| C[AnalyticsClient<br/>1 in flight, newest queued]
    C -->|postMessage| W[Web Worker]
    W --> PY[Pyodide<br/>src/python/analytics.py]
    PY -->|JSON: figures, tables,<br/>Plotly specs| W --> C --> H
    H --> UI[React page<br/>formats + renders]
    UI --> PL[Plotly.js basic<br/>scatter · bar · pie]
```

- **Python does the analysis.** `src/python/analytics.py` (standard library only: `datetime`, `calendar`, `collections`, `statistics`, `fractions`) computes every figure, bucket, comparison, insight, accessible data table and the Plotly chart specifications. React only formats and renders what it returns; there is no second calculation engine in TypeScript.
- **Exact money.** All sums are integers in minor units. Averages and medians are exact fractions, rounded half-up only for display. Any integer that wouldn't survive the trip to JavaScript returns a typed `overflow` error instead of a rounded number, and the output never contains `NaN` or `Infinity`.
- **Safe data handling.** Transactions go to Python as a JSON string argument to one fixed function; nothing is ever interpolated into code. Titles and counterparties are escaped before they reach Plotly's text renderer.
- **Fresh results only.** Each request carries `protocolVersion`, `requestId` and `dataRevision`. The revision changes whenever transactions, category names/colours, currency or today's date change, and a response is applied only if it answers the newest request for the newest revision. Older results are shown dimmed and non-interactive while recalculating, and exports are disabled. After a currency switch the old currency's numbers are never shown.
- **Lifecycle.** The worker is owned by the app, so Python loads once per session and survives switching pages. Chart click listeners, resize observers (charts resize when the sidebar collapses) and Plotly instances are cleaned up when charts unmount.
- **Lazy loading.** The Analytics page, worker, Python runtime and Plotly are separate chunks fetched only when you open Analytics. The Dashboard never downloads them.

### Runtime assets and size

The Python runtime is served from the app's own origin under `${BASE_URL}pyodide/`. Nothing is fetched from a CDN at runtime.

| Asset | Source | Size (uncompressed) |
|---|---|---|
| `pyodide/pyodide.asm.wasm` | `pyodide@314.0.8` (pinned, exact) | 9.6 MB (≈3.6 MB gzip) |
| `pyodide/python_stdlib.zip` | same | 2.5 MB |
| `pyodide/pyodide.asm.mjs`, `pyodide.mjs`, `pyodide-lock.json` | same | 1.4 MB |
| `assets/plotly-basic.min-*.js` | `plotly.js-basic-dist-min@4.3.1` (pinned) | 1.15 MB (≈385 kB gzip) |
| `assets/AnalyticsPage-*.js` + `assets/analytics.worker-*.js` | this repo | ≈86 kB (≈25 kB gzip) |

`scripts/vite-pyodide-assets.ts` is a small Vite plugin that serves those five Pyodide files from `node_modules/pyodide` during `npm run dev` and copies them into `dist/pyodide/` during `npm run build`, so `npm ci && npm run build` is reproducible and needs no separate download step. No extra Python packages or wheels are shipped. Upgrading means changing the exact `pyodide` version in `package.json` (the JS loader and the runtime files always come from the same package, so they can't mismatch).

The worker builds its runtime URL from Vite's `BASE_URL`, so deploying under a subpath works: `npm run build -- --base /ledgerx/` was checked serving from `/ledgerx/app`. The host must serve `.wasm` as `application/wasm` (Vite's preview server and most static hosts do).

Licences: Pyodide is MPL-2.0 (CPython inside it is under the PSF licence), Plotly.js is MIT.

### Measured performance

Measured on the production build (`npm run preview`) in the Claude desktop app's built-in Chromium 156 on a 16-thread Windows 11 PC, with 10,000 synthetic transactions (seeded PRNG, all in 2026, four categories including a deleted one, 25% incoming):

| Step | Time |
|---|---|
| Opening Analytics, cold (download + start Python + first calculation + 6 charts) | ≈1.6 s |
| Changing the period afterwards (calculation + JSON transfer + re-rendering charts) | 208–391 ms |

Figures for other devices will differ; these are a single local run, not a guarantee. Under plain CPython the same 10,000-record calculation is part of the Python test suite.

### Tests

- `tests/python/test_analytics.py`: 43 tests for the engine, including the brief's worked example (`tests/fixtures/analytics-brief.json`, shared with the frontend tests), empty and income-only data, rounding, ties, deleted categories, selections, comparisons, overflow, range validation, leap days, month/year boundaries, partial weeks and weekday denominators.
- `src/lib/analytics/client.test.ts`: worker lifecycle, coalescing, stale-response protection, failure, retry and cleanup.
- `src/test/analytics.test.tsx`: the page end to end with the **real Python engine** (run through CPython instead of Pyodide; only the worker transport is replaced). Plotly is replaced by a recorder because jsdom can't lay out SVG; the chart specs it receives are real.

---

## How it works

### Architecture

```mermaid
flowchart TB
    subgraph UI["Screens · src/components"]
        LP[Landing]
        D[Dashboard]
        S[Settings]
        M[Dialogs]
    end
    subgraph State["Store · src/state/store.tsx"]
        ST[transactions + settings<br/>queued writes]
    end
    subgraph Logic["Pure logic · src/lib"]
        CALC[calc · money · dates]
        VAL[validation · categories]
        EXP[csv · xlsx · exportData]
    end
    subgraph Storage["Repository · src/lib/repository.ts"]
        REPO{{Repository interface}}
        IDB[(IndexedDB)]
        MEM[(In-memory<br/>for tests)]
    end
    UI --> ST
    UI --> Logic
    ST --> REPO
    REPO --> IDB
    REPO -.-> MEM
```

- **Screens** display data and handle input. They never touch storage directly.
- **The store** is the only place that changes data. It runs writes one at a time, so quick clicks can't overwrite each other.
- **Pure logic** functions have no side effects, which makes them easy to test.
- **The repository** hides where the data lives. The browser uses IndexedDB, and the tests use an in-memory copy.

### The balance is calculated, never stored

> **Balance = opening balance + money received (FROM) − money paid (TO)**

LedgerX recalculates the balance from your records each time, so it can never drift out of sync with them. The category tiles work the same way but only count money paid (**TO**) in the current month.

Amounts are stored as **whole numbers of the smallest unit** (paise or cents), so totals never pick up floating-point errors like `0.30000000000000004`.

### Save first, show second

```mermaid
sequenceDiagram
    actor You
    participant Form
    participant Store
    participant DB as IndexedDB
    You->>Form: Save
    Form->>Form: Validate
    alt invalid
        Form-->>You: Message next to the field
    else valid
        Form->>Store: Add / update
        Store->>DB: Write
        DB-->>Store: Committed
        Store-->>You: Screen updates + toast
    end
```

The screen only reports success once the browser confirms the write. If a save fails, nothing on screen changes.

### Storage

All data lives in one IndexedDB database, `ledgerx`. It has a `transactions` store and a `meta` store for settings.

- **Persistent:** data stays until you clear the site's data.
- **Multi-tab:** a change in one tab refreshes the others through `BroadcastChannel`.
- **Versioned:** settings carry a schema version (currently **3**), and older data upgrades automatically when it loads. Version 2 added currency, and version 3 added user-defined categories and the dashboard picks.

### Switching currency

LedgerX has no exchange rates, so switching between INR and USD **starts fresh**. A warning shows how many transactions will be erased. If you confirm, LedgerX deletes all transactions, resets the opening balance and sets the new currency in **one atomic write**: either all of it happens or none of it does. Your profile, theme and categories are kept. Export first if you want a copy.

### Export

- **CSV:** starts with a UTF-8 BOM so Excel shows emoji and non-English text correctly. LedgerX adds a `'` before cells that start with `=`, `+`, `-` or `@`, so a spreadsheet can't run them as formulas.
- **Excel (`.xlsx`):** has a Transactions sheet and a Summary sheet, with number formats for the chosen currency. The ExcelJS library is **loaded only when you first export to Excel**, which keeps the main bundle small.

---

## Tech stack

| Layer | Tool |
|---|---|
| UI | React 19 |
| Language | TypeScript |
| Build | Vite |
| Storage | IndexedDB (built into the browser) |
| Styling | Plain CSS with custom properties that drive theme and category colours |
| Fonts | Space Grotesk, IBM Plex Sans, Bricolage Grotesque, Instrument Serif, all bundled locally through Fontsource |
| Excel | ExcelJS (loaded on demand) |
| Analytics engine | Python (standard library) on Pyodide 314.0.8, in a Web Worker (loaded on demand) |
| Charts | Plotly.js basic bundle 4.3.1 (loaded on demand) |
| Tests | Vitest, Testing Library, fake-indexeddb, jsdom |

There's no router library, no state library and no backend.

---

## Project layout

```
ledgerx/
├─ public/
│  ├─ theme-init.js      sets the theme before first paint
│  └─ favicon.svg
├─ src/
│  ├─ main.tsx           entry point
│  ├─ Root.tsx           picks the landing page or the tracker from the URL
│  ├─ App.tsx            the tracker: dashboard, analytics and settings
│  ├─ types.ts           Transaction, Settings, CategoryDef, limits
│  ├─ styles.css         app styles
│  ├─ components/
│  │  ├─ Dashboard, BalancePanel, TransactionTable, TransactionDialog
│  │  ├─ SettingsPage, CategoryManager, DashboardCategoriesDialog, CategoryDialog
│  │  ├─ CurrencyChangeDialog, ConfirmDeleteDialog, ProfileDialog, ExportMenu
│  │  ├─ AppShell, Sidebar, Modal, Toast, Icon, Avatar, Logo, Footer
│  │  ├─ AnalyticsPage   the Analytics page (lazy-loaded)
│  │  ├─ analytics/      filters, summary, chart cards, insights, breakdown, drill-down
│  │  ├─ landing/        the marketing landing page
│  │  └─ reactbits/      decorative effects for the landing page
│  ├─ state/store.tsx    app state, queued writes, save-before-show
│  ├─ lib/               logic with no UI
│  │  ├─ calc, money, dates, validation, categories
│  │  ├─ csv, xlsx, exportData, download
│  │  ├─ repository (interface), idb (IndexedDB implementation)
│  │  ├─ route, theme, hooks, avatars
│  │  └─ analytics/      worker protocol types, client, hook, drill-down, exports, Plotly loader
│  ├─ workers/analytics.worker.ts   hosts Pyodide
│  ├─ python/analytics.py           the analytics engine (also runs under CPython)
│  └─ test/              one test file per build stage, plus helpers
├─ scripts/vite-pyodide-assets.ts   serves/copies the Pyodide runtime
├─ tests/python/         Python engine tests
├─ tests/fixtures/       shared JSON fixtures
└─ vite.config.ts
```

---

## Design decisions

| Topic | Decision |
|---|---|
| **Money** | Integers in minor units. The field names say `Paise` for both currencies, a historical name. |
| **Balance** | Always derived from the records, never stored. |
| **Dates** | Stored as plain `YYYY-MM-DD`, so time zones can't move a transaction into another month. "This month" rolls over at local midnight and when you come back to the tab. |
| **Categories** | Transactions reference a category id, so renaming or recolouring updates every transaction at once, and deleting leaves them Uncategorised. |
| **Add form** | Direction defaults to **TO**. Category has no default, so LedgerX never picks one for you without you noticing. |
| **Colour** | Colour is never the only signal: the balance also shows a sign and a text label. |
| **Routing** | Two routes (`/` and `/app`) handled with a few lines of `popstate` code instead of a router library. |
| **Table** | Every transaction is shown at once, with no pagination. That's fine for personal use; it would need revisiting for tens of thousands of rows. |

---

## Privacy and data safety

- LedgerX sends **no data anywhere**. It never makes requests to third-party servers, and your transactions are never transmitted: the only network traffic is your browser loading LedgerX's own files (code, fonts and, when you open Analytics, the Python runtime and chart library) from the same site that serves the app.
- Analytics runs entirely inside your browser. Transactions are handed to the analytics Web Worker in memory; there's no server, telemetry or AI service involved.
- Your data lives only in **this browser on this device**. Clearing site data or using a private window removes it, so use **Export** to keep a copy you control.
- The "AI Insights" item in the sidebar is a disabled placeholder. It does nothing and sends nothing.

---

## Known limitations

- There's no sync across devices and no backup other than export.
- Analytics needs WebAssembly and module workers (any current browser). The first visit to Analytics downloads ≈14 MB of runtime files (≈5 MB compressed), which the browser may cache. Offline reload is **not** supported: there is no service worker.
- Analytics has no URL of its own (it lives under `/app`), so reloading returns to the Dashboard and the browser's back button doesn't switch pages.
- There are no refund, transfer or recurring-payment types in the data, so Analytics can't tell them apart from ordinary purchases or income.
- Plotly's own hover/click isn't keyboard accessible; every chart therefore has a data table with **Inspect** buttons, and the donut has a button legend.
- There's no import, and no budgets, recurring transactions or multiple accounts yet.
- `npm audit` flags a moderate advisory in `uuid`, which ExcelJS depends on. The vulnerable code path isn't used, and the suggested fix would downgrade ExcelJS to an old major version, so it hasn't been applied.
