import { useMemo, useState, type CSSProperties } from 'react';
import { CategoryDialog } from './CategoryDialog';
import { Icon } from './Icon';
import { balanceState, computeTotals, monthlyCategorySpending, type BalanceState } from '../lib/calc';
import { formatMonthLabel } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useCurrentMonth } from '../lib/hooks';
import { useStore } from '../state/store';
import { CATEGORIES, CATEGORY_META, type Category, type Currency, type Transaction } from '../types';

const STATE_COPY: Record<BalanceState, { label: string; icon: 'up' | 'down' | 'equal' }> = {
  positive: { label: 'In credit', icon: 'up' },
  zero: { label: 'Balanced', icon: 'equal' },
  negative: { label: 'Below zero', icon: 'down' },
};

export interface BalanceViewProps {
  balancePaise: number;
  spending: Record<Category, number>;
  month: string;
  currency: Currency;
  /** When given, each category card opens that category's transactions. */
  onOpenCategory?: (category: Category) => void;
}

/** Pure presentation: everything is derived by the caller from stored records. */
export function BalanceView({ balancePaise, spending, month, currency, onOpenCategory }: BalanceViewProps) {
  const state = balanceState(balancePaise);
  const copy = STATE_COPY[state];
  const monthLabel = formatMonthLabel(month);
  const amountText = formatMoney(balancePaise, currency);
  return (
    <section className="balance-panel panel-enter" data-state={state} aria-labelledby="balance-label">
      <div className="balance-head">
        <div>
          <h2 id="balance-label" className="eyebrow">
            Current balance
          </h2>
          <p className="balance-amount" style={{ '--len': amountText.length } as CSSProperties}>
            {amountText}
          </p>
          <p className="balance-status">
            <Icon name={copy.icon} size={18} />
            {copy.label}
          </p>
        </div>
        <p className="month-label">
          <span className="eyebrow">Spending month</span>
          <time dateTime={month}>{monthLabel}</time>
        </p>
      </div>

      <ul className="category-grid" aria-label={`Spending in ${monthLabel}`}>
        {CATEGORIES.map((c) => (
          <li key={c} className="cat-card" data-category={c} data-clickable={onOpenCategory ? true : undefined}>
            <h3 className="cat-title">
              <span className="cat-emoji" aria-hidden="true">
                {CATEGORY_META[c].emoji}
              </span>
              {onOpenCategory ? (
                <button type="button" id={`cat-open-${c}`} className="cat-open" onClick={() => onOpenCategory(c)}>
                  {CATEGORY_META[c].label}
                  <span className="sr-only"> — view transactions</span>
                </button>
              ) : (
                CATEGORY_META[c].label
              )}
            </h3>
            <p className="cat-amount" data-long={formatMoney(spending[c], currency).length > 12}>
              {formatMoney(spending[c], currency)}
            </p>
            <p className="cat-sub">spent in {monthLabel}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function useDerived(transactions: readonly Transaction[], openingBalancePaise: number, month: string) {
  return useMemo(() => {
    try {
      const totals = computeTotals(transactions, openingBalancePaise);
      return { totals, spending: monthlyCategorySpending(transactions, month), error: false as const };
    } catch {
      return { error: true as const };
    }
  }, [transactions, openingBalancePaise, month]);
}

export function BalancePanel() {
  const { status, transactions, settings, loadError, retryLoad } = useStore();
  const month = useCurrentMonth();
  const derived = useDerived(transactions, settings.openingBalancePaise, month);
  const [openCategory, setOpenCategory] = useState<Category | null>(null);

  if (status === 'loading') {
    // No balance is rendered until real data is known, so a wrong figure can never flash.
    return (
      <section className="balance-panel balance-loading" aria-busy="true" aria-label="Loading your balance">
        <div className="skeleton skeleton-label" />
        <div className="skeleton skeleton-amount" />
        <p className="sr-only" role="status">
          Loading your local data…
        </p>
        <div className="category-grid" aria-hidden="true">
          {CATEGORIES.map((c) => (
            <div key={c} className="cat-card skeleton-card" data-category={c} />
          ))}
        </div>
      </section>
    );
  }

  if (status === 'error' || derived.error) {
    return (
      <section className="balance-panel" data-state="error" role="alert">
        <h2 className="eyebrow">Current balance</h2>
        <p className="error-text">
          {loadError ?? 'Your stored amounts are too large to total safely. Export your data and review the values.'}
        </p>
        {status === 'error' && (
          <button type="button" className="btn btn-primary" onClick={retryLoad}>
            Try again
          </button>
        )}
      </section>
    );
  }

  return (
    <>
      <BalanceView
        balancePaise={derived.totals.balance}
        spending={derived.spending}
        month={month}
        currency={settings.currency}
        onOpenCategory={setOpenCategory}
      />
      {openCategory && (
        <CategoryDialog
          category={openCategory}
          onClose={() => setOpenCategory(null)}
          fallbackFocus={() => document.getElementById(`cat-open-${openCategory}`)}
        />
      )}
    </>
  );
}
