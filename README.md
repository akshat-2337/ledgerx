# LedgerX

**Know where your money actually goes.** LedgerX is a private money tracker that runs entirely in your browser. You don't need an account, there's no server, and your data never leaves your device.

LedgerX is made for students and young adults who want quick answers to two questions:

1. *How much money do I have right now?*
2. *Where did this month's money go?*

You record money coming in and going out. LedgerX works out your balance, shows this month's spending by category, and exports everything to CSV or Excel whenever you want a copy.

---

## Highlights

- 🔒 **Private by design.** No login, no backend, no analytics, no third-party requests. Data is kept in your browser's IndexedDB.
- 🏷️ **Your own categories.** Start with Food, Travel and Miscellaneous, then add, rename, recolour or delete them, up to 10 in total.
- 📊 **A dashboard that answers questions.** Your balance is coloured by state (credit, zero or debt). Category tiles show this month's spending; click one to see all its transactions.
- 💱 **INR or USD**, with proper formatting for each, including lakh/crore grouping for rupees.
- 📤 **Export to CSV or Excel.** The Excel file is a real `.xlsx` with a Transactions sheet and a Summary sheet.
- 🌗 **Light and dark themes** with no flash of the wrong theme on load.
- ♿ **Accessible.** It works fully from the keyboard, labels everything for screen readers, respects reduced motion, and stays usable down to 320px wide.

---

## Contents

- [Quick start](#quick-start)
- [Using LedgerX](#using-ledgerx)
- [Categories](#categories)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Design decisions](#design-decisions)
- [Privacy and data safety](#privacy-and-data-safety)
- [Known limitations](#known-limitations)

---

## Quick start

You need **Node.js 24** or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:5173> for the landing page, or <http://localhost:5173/app> to go straight to the tracker.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm test` | Runs the full test suite (Vitest) |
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
│  ├─ App.tsx            the tracker: dashboard and settings
│  ├─ types.ts           Transaction, Settings, CategoryDef, limits
│  ├─ styles.css         app styles
│  ├─ components/
│  │  ├─ Dashboard, BalancePanel, TransactionTable, TransactionDialog
│  │  ├─ SettingsPage, CategoryManager, DashboardCategoriesDialog, CategoryDialog
│  │  ├─ CurrencyChangeDialog, ConfirmDeleteDialog, ProfileDialog, ExportMenu
│  │  ├─ AppShell, Sidebar, Modal, Toast, Icon, Avatar, Logo, Footer
│  │  ├─ landing/        the marketing landing page
│  │  └─ reactbits/      decorative effects for the landing page
│  ├─ state/store.tsx    app state, queued writes, save-before-show
│  ├─ lib/               logic with no UI
│  │  ├─ calc, money, dates, validation, categories
│  │  ├─ csv, xlsx, exportData, download
│  │  ├─ repository (interface), idb (IndexedDB implementation)
│  │  └─ route, theme, hooks, avatars
│  └─ test/              one test file per build stage, plus helpers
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

- LedgerX makes **no network requests** in production. Fonts and code are all bundled.
- Your data lives only in **this browser on this device**. Clearing site data or using a private window removes it, so use **Export** to keep a copy you control.
- The "AI Insights" item in the sidebar is a disabled placeholder. It does nothing and sends nothing.

---

## Known limitations

- There's no sync across devices and no backup other than export.
- There's no import, and no budgets, recurring transactions or multiple accounts yet.
- `npm audit` flags a moderate advisory in `uuid`, which ExcelJS depends on. The vulnerable code path isn't used, and the suggested fix would downgrade ExcelJS to an old major version, so it hasn't been applied.
