# LedgerX

**🔗 Live app: [ledgerxfinance.vercel.app](https://ledgerxfinance.vercel.app)**

**Know where your money actually goes.** LedgerX is a private money tracker that runs entirely in your browser. You don't need an account, there's no server, and your data never leaves your device.

LedgerX is made for students and young adults who want quick answers to three questions:

1. *How much money do I have right now?*
2. *Where did this month's money go?*
3. *How is my spending changing, and who am I paying most?*

You record money coming in and going out. LedgerX works out your balance, shows this month's spending by category, breaks your spending down on an interactive Analytics page, and exports everything to CSV or Excel whenever you want a copy.

---

## Highlights

- 🔒 **Private by design.** No login, no backend, no tracking, no third-party requests. Your data is kept in your browser's IndexedDB.
- 📊 **A dashboard that answers questions.** Your balance is coloured by state (credit, zero or debt). Category tiles show this month's spending; click one to see all its transactions.
- 📈 **Analytics.** Six interactive charts, headline figures, spending insights, a sortable category breakdown and drill-down to individual purchases. The numbers are calculated by Python running locally in your browser.
- 🏷️ **Your own categories.** Start with Food, Travel and Miscellaneous, then add, rename, recolour or delete them, up to 10 in total.
- 💱 **INR or USD**, with proper formatting for each, including lakh/crore grouping for rupees.
- 📤 **Export to CSV or Excel.** The Excel file is a real `.xlsx` with a Transactions sheet and a Summary sheet. Analytics adds its own filtered CSV exports.
- 💻 **A Windows cmd app too.** Run `ledgerx` for a full-screen, keyboard-driven version of LedgerX in the Command Prompt, or script it with one-line commands. The **CLI** page in the sidebar is a step-by-step guide with copy-ready commands.
- 🌗 **Light and dark themes** with no flash of the wrong theme on load.
- ♿ **Accessible.** It works fully from the keyboard, labels everything for screen readers, respects reduced motion, and stays usable down to 320px wide. Every chart has an equivalent data table.

---

## Contents

- [Quick start](#quick-start)
- [Command line (Windows cmd)](#command-line-windows-cmd)
- [Using LedgerX](#using-ledgerx)
- [Categories](#categories)
- [Analytics](#analytics)
- [How it works](#how-it-works)
- [Testing](#testing)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Design decisions](#design-decisions)
- [Privacy and data safety](#privacy-and-data-safety)
- [Known limitations](#known-limitations)

---

## Quick start

To use LedgerX without installing anything, open [ledgerxfinance.vercel.app](https://ledgerxfinance.vercel.app). To run it locally, read on.

You need **Node.js 24** or newer. For the Python tests you also need **Python 3.10+** on your `PATH` (as `python3` or `python`). Nothing has to be `pip install`ed: the analytics engine uses only the standard library. You don't need Python to run or build the app, because the browser gets its own copy of Python through Pyodide.

```bash
npm install
npm run dev
```

Open <http://localhost:5173> for the landing page, or <http://localhost:5173/app> to go straight to the tracker.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm test` | Runs the frontend test suite (Vitest). The Analytics UI tests use the real Python engine and are skipped if Python isn't installed |
| `python -m unittest discover -s tests/python` | Runs the Python analytics engine tests |
| `npm run typecheck` | Type-checks the project |
| `npm run build` | Type-checks, then builds the production bundle into `dist/` (including the Python runtime in `dist/pyodide/`) |
| `npm run preview` | Serves `dist/` at <http://localhost:4173> |

### Deploying

LedgerX is a static site: upload the whole `dist/` folder. The host needs to:

- send `/app` back to `index.html` (an SPA fallback), because the app does its own routing;
- serve `.wasm` files as `application/wasm` (most static hosts and `vite preview` already do).

To deploy under a subfolder, build with `npm run build -- --base /your-folder/`. All app and Python runtime URLs follow that base.

---

## Command line (Windows cmd)

LedgerX also runs in the Windows Command Prompt, as a full-screen interactive app or as one-line commands you can script. It needs Node.js 24+ and no build step: it runs the same TypeScript money, category and export code as the web app.

> **In-app guide.** Open the tracker and choose **CLI** (the terminal icon) in the sidebar. It walks through setup and lists every key and command. Each command sits in its own terminal-style box with a **Copy** button, coloured by part: program, command, argument, `"text"`, `--option`, value and `%VARIABLE%`.

```bat
cd C:\path\to\ledgerx
npm install
ledgerx
```

Run `npm link` once to get a global `ledgerx` command in any cmd window (or add the project folder to your `PATH`).

**Interactive app.** `ledgerx` opens a dashboard with your balance, this month's spending bars and recent transactions. Use ←→ and Enter, or the shortcut letters:

| Key | Screen |
|---|---|
| `A` | Add a transaction: a step-by-step form (Esc steps back), with a review card before saving |
| `T` | Browse: type to search, Enter to edit, duplicate or delete |
| `N` | Analytics: daily sparkline, category breakdown, 6-month in/out trend and insights; ←→ changes month |
| `C` | Categories: add, rename, recolour or delete (up to 10) |
| `E` / `I` | Export to Excel or CSV (then open it or show it in Explorer) / import a LedgerX CSV |
| `S` | Name, opening balance, currency, data file location, erase everything |
| `?` / `Q` | Keyboard help / quit |

Dates accept `today`, `yesterday`, `-3` (three days ago), `25/12`, `25/12/2026` or `2026-12-25`.

**Scriptable commands:**

```bat
ledgerx add 120 "Masala chai" --to "Chai Point" --cat food
ledgerx add 5000 "Pocket money" --from Mom --date yesterday
ledgerx summary
ledgerx list --search uber --limit 5
ledgerx stats 2026-11
ledgerx export xlsx --out %USERPROFILE%\Desktop
ledgerx import ledgerx-transactions-2026-12-08.csv
ledgerx help
```

**Where the data lives.** The browser keeps the web app's data in IndexedDB, which a terminal can't reach, so the CLI keeps its own ledger at `%APPDATA%\LedgerX\ledger.json` (set `LEDGERX_HOME` to use another folder). To move data from the web app, export a CSV there and run `ledgerx import`. Rows that are already present are skipped, so importing the same file twice is safe. Colours need Windows 10 or later. Set `NO_COLOR=1` for plain output.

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
    AN --> AN1[Filters · summary · six charts]
    AN --> AN2[Insights · breakdown · drill-down]
    AN --> AN3[Filtered CSV exports]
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
| **Edit** | Change the name and colour. The dialog tells you how many transactions use the category. When you save, **every one of those transactions shows the new name and colour straight away**, including in Analytics. |
| **Delete** | Its transactions are kept and show as **Uncategorised** until you give them a new category. You can't delete your last category. |
| **Choose for dashboard** | The ✏️ button on the balance panel picks up to **3** categories to show as dashboard tiles. Analytics always covers all of them. |

Renaming is instant and safe because each transaction stores the category's **id**, not its name. The table, the tiles, Analytics and the exports all look up the current name and colour when they show a transaction.

---

## Analytics

Open **Analytics** from the sidebar, just below Dashboard. It answers "where does my money go?" for any period, using only the transactions you've saved.

| Part | What it shows |
|---|---|
| **Filters** | Period (This month, Last month, Last 30 days, Last 90 days, This year, All time or a custom range), a multi-select of categories (including **Uncategorised** when some transactions belong to deleted categories), a "compare with previous period" toggle and Reset. Your filters are kept while you move between pages. |
| **Summary** | Six figures: Total spent, Money received, Net cash flow (received − spent), Purchases, Average purchase and Average daily spend. |
| **Charts** | Spending by category (donut) · Spending over time (with an optional dashed line for the previous period) · Category spending over time (stacked bars) · Top 10 counterparties · Weekday pattern (total, or average per day) · Money received vs spent. |
| **Spending insights** | Up to four short, factual statements: your largest category, how spending changed against the previous period, who you spent the most with, and how many days had no purchases. They're worked out from your data with fixed rules; no AI is involved. |
| **Category breakdown** | A sortable table with each category's spending, share, purchase count, average and (when comparing) change. Its total always matches the summary. Below it: median purchase, largest purchase and days with no recorded purchases. |
| **Purchase list** | The purchases behind the numbers, newest first. Click a chart, a legend entry or any **Inspect** button to narrow the list to, say, one category, one week or one counterparty. Narrowing the list never changes the headline figures; **Clear selection** shows everything again. |
| **Exports** | **Export filtered purchases (CSV)** saves every money-out record in the selected dates and categories (chart selections are ignored). **Export analytics summary (CSV)** saves the scope, the six figures and the category breakdown. The Dashboard's export is unchanged. |

### How the numbers are defined

- **Spent** counts only **TO** records. **Received** counts **FROM** records. Received money is never treated as a refund and never subtracted from spending.
- **Net cash flow** is received minus spent for the period. It does **not** include your opening balance, so it isn't the same as your balance.
- **Average daily spend** divides by every day in the range, including days with no purchases.
- **Weekday averages** divide by how many times that weekday occurs in the range (e.g. two Tuesdays), not by the number of purchases.
- **Comparison** uses the period of the same length immediately before yours: 1–8 Dec is compared with 23–30 Nov. It isn't available for All time. When there's nothing to compare against, LedgerX says "No previous records" or "No previous spending" instead of showing a misleading percentage.
- **Future-dated transactions** are left out of Analytics (with a note) until their date arrives. They stay saved and still appear on the Dashboard.
- **Time grouping** is automatic: daily for up to 45 days, weekly (Monday to Sunday) for up to 180 days, monthly beyond that. You can change it. A first or last week or month that's cut short by your range is labelled with its exact dates.
- **Counterparties** are grouped after trimming spaces and ignoring capital letters, so "canteen" and "Canteen " count as one. There's no fuzzy matching, so "Canteen 2" stays separate. Blank counterparties appear as "Unknown counterparty".

---

## How it works

### Architecture

```mermaid
flowchart TB
    subgraph UI["Screens · src/components"]
        LP[Landing]
        D[Dashboard]
        AN[Analytics<br/>lazy-loaded]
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
    subgraph Engine["Analytics engine · Web Worker"]
        PY[Python on Pyodide<br/>src/python/analytics.py]
    end
    subgraph Storage["Repository · src/lib/repository.ts"]
        REPO{{Repository interface}}
        IDB[(IndexedDB)]
        MEM[(In-memory<br/>for tests)]
    end
    UI --> ST
    UI --> Logic
    AN -->|JSON snapshot| PY
    PY -->|figures · tables · chart specs| AN
    ST --> REPO
    REPO --> IDB
    REPO -.-> MEM
```

- **Screens** display data and handle input. They never touch storage directly.
- **The store** is the only place that changes data. It runs writes one at a time, so quick clicks can't overwrite each other.
- **Pure logic** functions have no side effects, which makes them easy to test.
- **The analytics engine** reads a snapshot of the store's data. It never reads or writes storage itself.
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
- **Multi-tab:** a change in one tab refreshes the others through `BroadcastChannel`. Analytics updates too.
- **Versioned:** settings carry a schema version (currently **3**), and older data upgrades automatically when it loads. Version 2 added currency, and version 3 added user-defined categories and the dashboard picks.

Analytics stores nothing: every figure is recalculated from your records.

### Switching currency

LedgerX has no exchange rates, so switching between INR and USD **starts fresh**. A warning shows how many transactions will be erased. If you confirm, LedgerX deletes all transactions, resets the opening balance and sets the new currency in **one atomic write**: either all of it happens or none of it does. Your profile, theme and categories are kept. Export first if you want a copy.

### Export

- **CSV:** starts with a UTF-8 BOM so Excel shows emoji and non-English text correctly. LedgerX adds a `'` before cells that start with `=`, `+`, `-` or `@`, so a spreadsheet can't run them as formulas. Amounts are plain decimal numbers, and the currency is in the column header. The Analytics exports use the same rules.
- **Excel (`.xlsx`):** has a Transactions sheet and a Summary sheet, with number formats for the chosen currency. The ExcelJS library is **loaded only when you first export to Excel**, which keeps the main bundle small.

### The analytics engine

```mermaid
flowchart LR
    ST[Store] --> H[useAnalytics<br/>snapshot + data revision]
    H -->|request| C[AnalyticsClient<br/>one request at a time]
    C -->|postMessage| W[Web Worker]
    W --> PY[Pyodide<br/>analytics.py]
    PY -->|JSON result| W --> C --> H
    H --> UI[React page<br/>formats + renders]
    UI --> PL[Plotly.js<br/>basic bundle]
```

- **Python does the analysis.** `src/python/analytics.py` uses only the standard library (`datetime`, `calendar`, `collections`, `statistics`, `fractions`). It calculates every figure, time bucket, comparison and insight, the accessible data tables, and the chart specifications that Plotly draws. React formats and displays what comes back; there's no second copy of the calculations in TypeScript. The same file runs under ordinary Python for testing.
- **Off the main thread.** Python runs in a Web Worker through [Pyodide](https://pyodide.org), so the page stays responsive while it calculates.
- **Exact money.** Every sum is an integer in minor units. Averages and medians are kept as exact fractions and rounded half-up only for display. If a total gets too large to pass to JavaScript exactly, Analytics shows an error instead of a rounded number. The engine never returns `NaN` or `Infinity`.
- **Safe with your text.** Your transactions are passed to Python as JSON data, never as code. Titles and counterparties are escaped before they reach the charts, so they're always shown as plain text.
- **Never stale.** Each request carries a protocol version, a request ID and a data revision. The revision changes whenever your transactions, category names or colours, currency or today's date change, and only the answer to the newest request is shown. While a recalculation runs, the old charts are dimmed, can't be clicked, and can't be exported. After a currency switch, figures in the old currency are never shown.
- **Loaded only when needed.** The Analytics page, the worker, Python and the chart library are fetched the first time you open Analytics; the Dashboard never downloads them. Python then stays loaded while you switch pages, so coming back to Analytics doesn't load it again.

#### Runtime files and size

The Python runtime is served from LedgerX's own site under `${BASE_URL}pyodide/`, never from a CDN.

| File | Comes from | Size |
|---|---|---|
| `pyodide/pyodide.asm.wasm` | `pyodide@314.0.8` (pinned exactly) | 9.6 MB (≈3.6 MB gzipped) |
| `pyodide/python_stdlib.zip` | same | 2.5 MB |
| `pyodide/pyodide.asm.mjs`, `pyodide.mjs`, `pyodide-lock.json` | same | 1.4 MB |
| `assets/plotly-basic.min-*.js` | `plotly.js-basic-dist-min@4.3.1` (pinned exactly) | 1.15 MB (≈385 kB gzipped) |
| `assets/AnalyticsPage-*.js`, `assets/analytics.worker-*.js` | this repository | ≈86 kB (≈25 kB gzipped) |

`scripts/vite-pyodide-assets.ts` is a small Vite plugin. During `npm run dev` it serves those Pyodide files straight from `node_modules/pyodide`; during `npm run build` it copies them into `dist/pyodide/`. There's no separate download step, and no extra Python packages are shipped. To upgrade Pyodide, change its exact version in `package.json`: the loader and the runtime files come from the same package, so they always match.

Licences: Pyodide is MPL-2.0 (the CPython inside it is under the PSF licence) and Plotly.js is MIT.

#### Measured performance

One local run on the production build (`npm run preview`) in Chromium 156 on a 16-thread Windows 11 PC, with 10,000 generated transactions:

| Step | Time |
|---|---|
| Opening Analytics for the first time (download, start Python, first calculation, draw six charts) | ≈1.6 s |
| Changing the period afterwards (recalculate and redraw) | 208–391 ms |

Your device will differ; treat these as a rough guide, not a guarantee.

---

## Testing

```bash
npm test                                      # 202 frontend and CLI tests in 13 files (Vitest)
python -m unittest discover -s tests/python   # 43 analytics engine tests
npm run typecheck
```

- **`src/test/stage1…8.test.tsx`** cover the tracker stage by stage: the dashboard, end-to-end scenarios through the UI, the IndexedDB repository, CSV export, the month rollover, currency formatting and parsing, the category transactions window, and user-defined categories. `src/lib/calc.test.ts` covers the balance maths.
- **`tests/python/test_analytics.py`** tests the analytics engine on its own, including a fully worked example, empty and income-only data, rounding, ties, deleted categories, category selections, comparisons, overflow, date-range validation, leap days, month and year boundaries, partial weeks and weekday averages, plus a 10,000-transaction run.
- **`src/lib/analytics/client.test.ts`** tests the worker client: one request at a time, newest-request-wins, ignoring stale answers, failure, retry and clean-up.
- **`src/test/analytics.test.tsx`** tests the Analytics page end to end with the **real Python engine**, run through ordinary Python instead of Pyodide; only the worker connection is replaced. The charts are replaced by a recorder because the test browser (jsdom) can't draw SVG, but the chart data it receives is real.
- **`src/test/cliGuide.test.tsx`** tests the CLI guide page: the command highlighter (every character shown is the character copied), the sidebar entry, and the copy buttons, including multi-line setup commands.
- **`cli/cli.test.ts`** tests the cmd app's argument and date parsing, CSV import (round trip, duplicates, bad rows), the ledger file (save, load, refusing broken or newer files) and text measuring.
- **`tests/fixtures/analytics-brief.json`** is the worked example, shared by the Python and frontend tests so both check the same numbers.

---

## Tech stack

| Layer | Tool |
|---|---|
| UI | React 19 |
| Language | TypeScript |
| Build | Vite |
| Storage | IndexedDB (built into the browser) |
| Styling | Plain CSS with custom properties that drive theme and category colours |
| Fonts | Space Grotesk, IBM Plex Sans, Bricolage Grotesque, all bundled locally through Fontsource |
| Excel | ExcelJS (loaded on demand) |
| Analytics engine | Python standard library on Pyodide 314.0.8, in a Web Worker (loaded on demand) |
| Charts | Plotly.js basic bundle 4.3.1: scatter, bar and pie only (loaded on demand) |
| Tests | Vitest, Testing Library, fake-indexeddb, jsdom, Python `unittest` |

There's no router library, no state library and no backend.

---

## Project layout

```
ledgerx/
├─ public/
│  ├─ theme-init.js      sets the theme before first paint
│  └─ favicon.svg
├─ scripts/
│  └─ vite-pyodide-assets.ts   serves (dev) and copies (build) the Python runtime
├─ src/
│  ├─ main.tsx           entry point
│  ├─ Root.tsx           picks the landing page or the tracker from the URL
│  ├─ App.tsx            the tracker: dashboard, analytics, CLI guide and settings
│  ├─ types.ts           Transaction, Settings, CategoryDef, limits
│  ├─ styles.css         app styles
│  ├─ components/
│  │  ├─ Dashboard, BalancePanel, TransactionTable, TransactionDialog
│  │  ├─ SettingsPage, CategoryManager, DashboardCategoriesDialog, CategoryDialog
│  │  ├─ CurrencyChangeDialog, ConfirmDeleteDialog, ProfileDialog, ExportMenu
│  │  ├─ AppShell, Sidebar, Modal, Toast, Icon, Avatar, Logo, Footer
│  │  ├─ AnalyticsPage   the Analytics page (lazy-loaded)
│  │  ├─ CliGuidePage    the CLI guide: setup, keys, commands with copy buttons
│  │  ├─ analytics/      filters, summary cards, chart cards, insights, breakdown, purchase list
│  │  ├─ landing/        the marketing landing page
│  │  └─ reactbits/      decorative effects for the landing page
│  ├─ state/store.tsx    app state, queued writes, save-before-show
│  ├─ lib/               logic with no UI
│  │  ├─ calc, money, dates, validation, categories
│  │  ├─ csv, xlsx, exportData, download
│  │  ├─ repository (interface), idb (IndexedDB implementation)
│  │  ├─ route, theme, hooks, avatars
│  │  ├─ cliGuide        CLI guide content and the command syntax highlighter
│  │  └─ analytics/      worker protocol types, client, React hook, drill-down, exports, chart loader
│  ├─ workers/
│  │  └─ analytics.worker.ts   runs Pyodide and the analytics engine
│  ├─ python/
│  │  └─ analytics.py    the analytics engine (also runs under ordinary Python)
│  └─ test/              one test file per build stage, the Analytics tests, and helpers
├─ cli/                 the Windows cmd app (runs src/lib directly on Node 24)
│  ├─ ledgerx.mjs        entry point (also the npm `bin`)
│  ├─ main.ts            interactive app and scriptable commands
│  ├─ term.ts, views.ts  terminal widgets and screens
│  ├─ store.ts           the %APPDATA%\LedgerX\ledger.json file
│  └─ importCsv.ts, parse.ts, cli.test.ts
├─ ledgerx.cmd          cmd launcher
├─ tests/
│  ├─ python/            analytics engine tests
│  └─ fixtures/          example data shared by both test suites
└─ vite.config.ts
```

---

## Design decisions

| Topic | Decision |
|---|---|
| **Money** | Integers in minor units. The field names say `Paise` for both currencies, a historical name. |
| **Balance** | Always derived from the records, never stored. |
| **Dates** | Stored as plain `YYYY-MM-DD`, so time zones can't move a transaction into another month. "This month" rolls over at local midnight and when you come back to the tab, on both the Dashboard and Analytics. |
| **Categories** | Transactions reference a category id, so renaming or recolouring updates every transaction at once, and deleting leaves them Uncategorised. Analytics groups all deleted categories into one Uncategorised bucket, so no money goes missing from totals. |
| **Add form** | Direction defaults to **TO**. Category has no default, so LedgerX never picks one for you without you noticing. |
| **Colour** | Colour is never the only signal: the balance also shows a sign and a text label, and every chart has labels, a data table and, where two categories share a colour, a fill pattern. Your chosen category colours are always kept. |
| **Routing** | Two routes (`/` and `/app`) handled with a few lines of `popstate` code instead of a router library. Dashboard, Analytics and Settings are views inside `/app`. |
| **Analytics in Python** | Python in a Web Worker (via Pyodide) keeps the calculations readable and testable on their own, without adding a server. The trade-off is a one-off ≈14 MB download the first time Analytics opens. |
| **Charts** | Plotly's small "basic" bundle (scatter, bar, pie). Python produces the chart specifications, and the page applies the current theme's colours, so switching themes doesn't need a recalculation. |
| **Table** | Every transaction is shown at once on the Dashboard, with no pagination. That's fine for personal use; it would need revisiting for tens of thousands of rows. The Analytics purchase list shows 25 at a time. |

---

## Privacy and data safety

- LedgerX **sends your data nowhere**. It makes no requests to third-party servers, and your transactions are never transmitted. The only network traffic is your browser loading LedgerX's own files (code, fonts and, when you open Analytics, the Python runtime and chart library) from the site that serves the app.
- Analytics runs entirely inside your browser. Your transactions are handed to the analytics worker in memory; there's no server, telemetry or AI service involved.
- Your data lives only in **this browser on this device**. Clearing site data or using a private window removes it, so use **Export** to keep a copy you control.
- The "AI Insights" item in the sidebar is a disabled placeholder. It does nothing and sends nothing. (Analytics' "Spending insights" are calculated with fixed rules, not AI.)

---

## Known limitations

- There's no sync across devices and no backup other than export.
- There's no import, and no budgets, recurring transactions or multiple accounts yet.
- The data has no refund, transfer or subscription types, so Analytics can't tell those apart from ordinary purchases or income.
- Analytics needs WebAssembly and module Web Workers, which every current browser supports. The first visit downloads about 14 MB (about 5 MB compressed), which the browser may cache afterwards.
- LedgerX can't be reloaded offline: there's no service worker.
- Analytics has no URL of its own (it's a view inside `/app`), so reloading the page returns to the Dashboard, and the browser's back button doesn't switch between views.
- The charts' own hover and click aren't keyboard accessible. Instead, every chart has a data table with **Inspect** buttons, and the donut has a clickable legend.
- `npm audit` reports advisories in `unzipper` (high), and in `glob`, `uuid`, `archiver` and related packages (moderate). All of them come in through ExcelJS 4.4.0, the latest release. LedgerX only uses ExcelJS in the browser to *write* workbooks, so it never unzips files or touches a filesystem. The only fix `npm audit` offers is downgrading ExcelJS to 1.7.0, an old major version, so it hasn't been applied.
