# LedgerX

**A private money tracker that lives entirely in your browser.**

LedgerX helps students and young adults answer two questions quickly: *"How much money do I have?"* and *"Where did this month's money go?"*

You write down money coming in and going out. LedgerX adds it up, shows your balance, and splits your spending into Food, Travel and Miscellaneous. When you want a copy, export everything to CSV or Excel.

- No account, no login, no server.
- Your data never leaves your device. Nothing is uploaded or tracked.
- Works on phones and desktops, in light and dark mode.

---

## Contents

1. [What it looks like to use](#what-it-looks-like-to-use)
2. [Features](#features)
3. [Tech stack](#tech-stack)
4. [How it works](#how-it-works)
   - [The big picture](#the-big-picture)
   - [How your balance is calculated](#how-your-balance-is-calculated)
   - [What happens when you add a transaction](#what-happens-when-you-add-a-transaction)
   - [How data is stored](#how-data-is-stored)
   - [What happens when you switch currency](#what-happens-when-you-switch-currency)
   - [How export works](#how-export-works)
5. [Project layout](#project-layout)
6. [Run it yourself](#run-it-yourself)
7. [Design decisions worth knowing](#design-decisions-worth-knowing)
8. [Privacy and data safety](#privacy-and-data-safety)
9. [Known limitations](#known-limitations)

---

## What it looks like to use

```mermaid
flowchart LR
    A([Open LedgerX]) --> B[Dashboard]
    B --> C[Balance panel<br/>green / neutral / red]
    B --> D[3 category cards<br/>this month's spending]
    B --> E[Transaction list]
    E --> F[Add / edit / delete]
    E --> G[Export to CSV or Excel]
    B --> H[Settings]
    H --> I[Theme · Currency · Opening balance]
```

Each transaction has a **title**, an **amount**, a **direction** (money *to* someone, or *from* someone), who the **other person** is, a **category**, and a **date**.

---

## Features

| Feature | In plain words |
|---|---|
| **Dashboard** | One screen with your balance and this month's spending per category. |
| **Balance panel** | Green when you're in credit, red when you're in debt, neutral at zero. It always shows a sign and a text label too, so colour is never the only clue. |
| **Category cards** | Food (yellow), Travel (orange), Miscellaneous (blue). Only money you *spent* counts here. |
| **Transactions** | Add, edit and delete (with a confirmation step). Click a row to expand its details. |
| **Opening balance** | Money you already had before you started recording. Can be zero or negative. |
| **Currency** | Indian rupees or US dollars. See [switching currency](#what-happens-when-you-switch-currency). |
| **Themes** | Light and dark. Follows your device on the first visit. |
| **Profile** | A display name and an avatar preset. |
| **Export** | CSV, or a real `.xlsx` file with a Transactions sheet and a Summary sheet. |
| **Accessibility** | Keyboard-friendly, screen-reader labels, reduced-motion support, usable from 320px wide. |
| **AI Insights** | A disabled "Coming soon" menu item. It does nothing and makes no requests. |

---

## Tech stack

| Layer | Tool | Why it's here |
|---|---|---|
| UI | **React 19** | Builds the screens from small reusable components. |
| Language | **TypeScript** | Catches mistakes before the app runs, which matters when handling money. |
| Build tool | **Vite** | Fast dev server and production bundler. |
| Storage | **IndexedDB** (browser built-in database) | Keeps data on your device and survives closing the tab. |
| Styling | **Plain CSS with variables** | One set of colour tokens drives light/dark themes and the category colours. |
| Fonts | **Space Grotesk** and **IBM Plex Sans** | Bundled locally, so no font requests go to the internet. |
| Excel export | **ExcelJS** | Builds real `.xlsx` files. It is loaded only when you export to Excel. |
| Testing | **Vitest**, **Testing Library**, **fake-indexeddb** | 147 tests covering maths, screens, saving and exports. |

There is no backend, no database server, and no third-party service.

---

## How it works

### The big picture

The app is split into four simple layers. Each one only talks to the one next to it.

```mermaid
flowchart TB
    subgraph UI["Screens (src/components)"]
        D[Dashboard]
        T[Transaction table]
        S[Settings]
        M[Dialogs]
    end

    subgraph State["App memory (src/state/store.tsx)"]
        ST[Store<br/>transactions + settings]
    end

    subgraph Logic["Pure logic (src/lib)"]
        CALC[calc.ts<br/>balance and totals]
        MONEY[money.ts<br/>formatting]
        VAL[validation.ts]
        EXP[csv.ts · xlsx.ts<br/>exports]
    end

    subgraph Storage["Storage (src/lib/repository.ts)"]
        REPO{{Repository<br/>interface}}
        IDB[(IndexedDB<br/>in the browser)]
        MEM[(In-memory copy<br/>used by tests)]
    end

    UI -->|reads and asks to change| ST
    UI --> Logic
    ST -->|save and load| REPO
    REPO --> IDB
    REPO -.-> MEM
```

- **Screens** show things and react to clicks. They never touch the database directly.
- **The store** holds the current transactions and settings in memory and is the only place that changes them.
- **Pure logic** is a set of small functions (adding up, formatting, validating, exporting) with no side effects, so they are easy to test.
- **The repository** is a thin "save and load" wrapper. In the browser it saves to IndexedDB. In tests, a fake in-memory version is swapped in. Nothing else in the app needs to know the difference.

### How your balance is calculated

Your balance is **never stored**. It is worked out from your records every time:

```mermaid
flowchart LR
    OB[Opening balance] --> PLUS((+))
    FROM[All money FROM others<br/>credits] --> PLUS
    PLUS --> MINUS((−))
    TO[All money TO others<br/>debits] --> MINUS
    MINUS --> BAL[/Current balance/]
```

> **Balance = opening balance + money received − money paid**

Because it is always recalculated, it can never drift out of sync with your list. Edit or delete a transaction and the balance fixes itself.

The category cards use the same idea, but only for money paid (`TO`) in the **current month**.

**Money is stored as whole numbers** of the smallest unit (paise or cents), never as decimals like `0.1 + 0.2`. This avoids the classic floating-point errors where totals come out as `0.30000000000000004`.

### What happens when you add a transaction

```mermaid
sequenceDiagram
    actor You
    participant Form as Transaction dialog
    participant Store
    participant DB as IndexedDB

    You->>Form: Fill in and press Save
    Form->>Form: Validate (title, amount, category, date)
    alt something is wrong
        Form-->>You: Show a message next to the field
    else all good
        Form->>Store: Add this transaction
        Store->>DB: Write it
        DB-->>Store: Browser confirms the write is committed
        Store->>Store: Update memory, recalculate balance
        Store-->>You: Screen updates and a "Transaction added" toast appears
    end
```

The key rule is **save first, show second**. The screen only reports success after the browser confirms the data is really written. If a save fails, nothing changes on screen, so what you see always matches what is stored.

Writes are also queued one at a time, so two quick actions can't overwrite each other.

### How data is stored

Everything sits in one IndexedDB database called `ledgerx`:

```mermaid
flowchart LR
    subgraph DB["IndexedDB: ledgerx"]
        TX[(transactions<br/>one record per transaction)]
        META[(meta<br/>name · avatar · theme<br/>currency · opening balance)]
    end
    TAB1[Browser tab 1] <--> DB
    TAB2[Browser tab 2] <--> DB
    TAB1 <-. BroadcastChannel<br/>tells other tabs to refresh .-> TAB2
```

- **Survives closing the browser.** Data stays until you clear site data.
- **Multiple tabs stay in sync.** If you change something in one tab, the others refresh automatically.
- **Versioned.** Stored settings carry a schema version. Older data is upgraded automatically when the app loads. For example, data saved before the currency option existed is treated as rupees.

### What happens when you switch currency

Rupees and dollars can't be compared without exchange rates, and LedgerX deliberately has none. So switching currency **starts fresh**, and the app makes sure you know that first.

```mermaid
flowchart TD
    A[Settings: pick the other currency] --> B[Warning dialog opens<br/>shows how many transactions will be erased]
    B -->|Cancel — default button| C[Nothing changes]
    B -->|Erase data and switch| D[One atomic write:<br/>delete all transactions<br/>+ reset opening balance<br/>+ set new currency]
    D -->|write succeeds| E[Screen shows empty dashboard<br/>in the new currency]
    D -->|write fails| F[Nothing changes<br/>old data and currency kept]
```

"Atomic" means it all happens together or not at all. You can never end up with half your transactions deleted or the wrong currency saved. Your profile and theme are kept. If you want a copy first, cancel and use **Export**.

### How export works

```mermaid
flowchart LR
    TX[(Your transactions)] --> CSV[csv.ts]
    TX --> XLSX[xlsx.ts]
    CSV --> F1[ledgerx-transactions-DATE.csv]
    XLSX -->|ExcelJS loaded<br/>only now| F2[ledgerx-transactions-DATE.xlsx<br/>Transactions sheet + Summary sheet]
```

- **CSV** starts with a UTF-8 marker so Excel shows emoji and non-English text correctly. Text beginning with `=`, `+`, `-` or `@` gets a leading `'` so a spreadsheet can't mistake it for a formula.
- **Excel** files use proper currency number formats for the chosen currency. The Excel library is large, so it downloads only the first time you export to Excel.

---

## Project layout

```
ledgerx/
├─ public/            theme-init.js (sets the theme before first paint), favicon
├─ src/
│  ├─ main.tsx        app entry point, wires up the store and database
│  ├─ App.tsx         switches between Dashboard and Settings
│  ├─ types.ts        shared types: Transaction, Settings, Currency, categories
│  ├─ styles.css      all styling, built on CSS variables
│  ├─ components/     screens and dialogs
│  │    Dashboard · BalancePanel · TransactionTable · TransactionDialog
│  │    SettingsPage · CurrencyChangeDialog · ConfirmDeleteDialog
│  │    ProfileDialog · ExportMenu · Modal · Toast · Sidebar · AppShell
│  ├─ state/
│  │    store.tsx     app memory; queued writes; save-before-show
│  ├─ lib/            logic with no screens in it
│  │    calc · money · dates · validation · csv · xlsx · exportData
│  │    repository (the save/load interface) · idb (the browser version)
│  └─ test/           one test file per build stage, plus shared helpers
└─ vite.config.ts
```

---

## Run it yourself

You need Node.js (developed on Node 24).

```bash
npm install
npm run dev        # start the app at http://localhost:5173
npm test           # run all 147 tests
npm run typecheck  # check the TypeScript
npm run build      # make the production bundle in dist/
npm run preview    # serve dist/ at http://localhost:4173
```

---

## Design decisions worth knowing

| Topic | Decision |
|---|---|
| Money | Stored and summed as **whole numbers of minor units** (paise/cents), never decimals. The field names still say `Paise` for both currencies. |
| Balance | Always **derived** from records. Never stored. |
| Months | A transaction's date is a plain `YYYY-MM-DD` text, so time zones can never push it into another month. "This month" refreshes at local midnight and when you return to the tab. |
| Category cards | Three, matching the three categories. Only money paid (`TO`) counts as spending. |
| Add form defaults | Direction defaults to **TO** (the common case). Category has **no** default, so one is never picked for you silently. |
| Currency switch | **Permanently erases all transactions and the opening balance**, after a warning. Existing older data migrates to rupees. |
| Styling | Colour is applied to **outlines and text only**, never as a filled background on cards and panels. |
| Excel amounts | In rupees, positive amounts use the Indian lakh/crore grouping and negatives a standard red format. In dollars, standard `$#,##0.00` throughout. |
| Table | All transactions render at once, with no pagination. Fine for personal use. Revisit if lists reach many thousands. |

---

## Privacy and data safety

- No login, no backend, no analytics. The production build makes no third-party requests, since fonts are bundled locally.
- Your records live only in this browser on this device. **Clearing site data, or using a private window, removes them.** Use **Export** for a copy you control.
- Only the Excel library (about 256 kB gzipped) is loaded on demand, and only when you export to Excel.

## Known limitations

- Data is per browser and per device. There is no sync or backup other than export.
- No import, budgets, recurring transactions or multiple accounts.
- `npm audit` reports one moderate advisory in `uuid` (via `exceljs`). It concerns generators that LedgerX never uses (ExcelJS only calls `v4()` without an output buffer), so it isn't reachable here. The suggested fix downgrades ExcelJS to an old major version, so it was not applied.
- The `.xlsx` was checked by reading it back with ExcelJS and inspecting the raw file contents, not by opening it in Excel itself.
