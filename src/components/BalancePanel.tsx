import { useMemo, useState, type CSSProperties } from 'react';
import { CategoryDialog } from './CategoryDialog';
import { DashboardCategoriesDialog } from './DashboardCategoriesDialog';
import { Icon } from './Icon';
import { balanceState, computeTotals, monthlyCategorySpending } from '../lib/calc';
import { dashboardCategoryList } from '../lib/categories';
import { formatMonthLabel } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useCurrentMonth } from '../lib/hooks';
import { useStore } from '../state/store';
import { MAX_DASHBOARD_CATEGORIES, type Category, type CategoryDef, type Currency, type Transaction } from '../types';

export interface BalanceViewProps {
  balancePaise: number;
  spending: Record<Category, number>;
  /** The categories to show as cards (at most three). */
  categories: readonly CategoryDef[];
  month: string;
  currency: Currency;
  /** When given, each category card opens that category's transactions. */
  onOpenCategory?: (category: Category) => void;
  /** When given, a button lets the user choose which categories are shown. */
  onChooseCategories?: () => void;
}

/** Pure presentation: everything is derived by the caller from stored records. */
export function BalanceView({
  balancePaise,
  spending,
  categories,
  month,
  currency,
  onOpenCategory,
  onChooseCategories,
}: BalanceViewProps) {
  const state = balanceState(balancePaise);
  const monthLabel = formatMonthLabel(month);
  const amountText = formatMoney(balancePaise, currency);
  return (
    <section className="balance-panel panel-enter" data-state={state} aria-labelledby="balance-label">
      <div className="balance-head">
        <div>
          <h2 id="balance-label" className="panel-label">
            Current balance
          </h2>
          <p className="balance-amount" style={{ '--len': amountText.length } as CSSProperties}>
            {amountText}
          </p>
        </div>
        <div className="balance-side">
          <p className="month-label">
            <span className="panel-label">Spending month</span>
            <time dateTime={month}>{monthLabel}</time>
          </p>
          {onChooseCategories && (
            <button type="button" id="choose-dashboard-categories" className="btn btn-small btn-secondary" onClick={onChooseCategories} aria-label="Choose categories" title="Choose categories">
              <Icon name="edit" size={16} />
            </button>
          )}
        </div>
      </div>

      <ul className="category-grid" aria-label={`Spending in ${monthLabel}`}>
        {categories.map((cat) => {
          const c = cat.id;
          const amount = spending[c] ?? 0;
          return (
            <li
              key={c}
              className="cat-card"
              data-category={c}
              data-clickable={onOpenCategory ? true : undefined}
              style={{ '--cat-color': cat.color } as CSSProperties}
            >
              <h3 className="cat-title">
                <span className="cat-emoji" aria-hidden="true">
                  {cat.emoji ?? <span className="cat-dot cat-dot-lg" style={{ background: cat.color }} />}
                </span>
                {onOpenCategory ? (
                  <button type="button" id={`cat-open-${c}`} className="cat-open" onClick={() => onOpenCategory(c)}>
                    {cat.label}
                    <span className="sr-only"> — view transactions</span>
                  </button>
                ) : (
                  cat.label
                )}
              </h3>
              <p className="cat-amount" data-long={formatMoney(amount, currency).length > 12}>
                {formatMoney(amount, currency)}
              </p>
              <p className="cat-sub">spent in {monthLabel}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function useDerived(
  transactions: readonly Transaction[],
  openingBalancePaise: number,
  month: string,
  categoryIds: readonly Category[],
) {
  return useMemo(() => {
    try {
      const totals = computeTotals(transactions, openingBalancePaise);
      return { totals, spending: monthlyCategorySpending(transactions, month, categoryIds), error: false as const };
    } catch {
      return { error: true as const };
    }
  }, [transactions, openingBalancePaise, month, categoryIds]);
}

export function BalancePanel() {
  const { status, transactions, settings, loadError, retryLoad } = useStore();
  const month = useCurrentMonth();
  const shown = useMemo(
    () => dashboardCategoryList(settings.categories, settings.dashboardCategories),
    [settings.categories, settings.dashboardCategories],
  );
  const shownIds = useMemo(() => shown.map((c) => c.id), [shown]);
  const derived = useDerived(transactions, settings.openingBalancePaise, month, shownIds);
  const [openCategory, setOpenCategory] = useState<Category | null>(null);
  const [choosing, setChoosing] = useState(false);

  if (status === 'loading') {
    // No balance is rendered until stored data is known, so a wrong figure can never flash.
    return (
      <section className="balance-panel balance-loading" aria-busy="true" aria-label="Loading your balance">
        <div className="skeleton skeleton-label" />
        <div className="skeleton skeleton-amount" />
        <p className="sr-only" role="status">
          Loading your local data…
        </p>
        <div className="category-grid" aria-hidden="true">
          {Array.from({ length: MAX_DASHBOARD_CATEGORIES }, (_, i) => (
            <div key={i} className="cat-card skeleton-card" />
          ))}
        </div>
      </section>
    );
  }

  if (status === 'error' || derived.error) {
    return (
      <section className="balance-panel" data-state="error" role="alert">
        <h2 className="panel-label">Current balance</h2>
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
        categories={shown}
        month={month}
        currency={settings.currency}
        onOpenCategory={setOpenCategory}
        onChooseCategories={() => setChoosing(true)}
      />
      {choosing && (
        <DashboardCategoriesDialog
          onClose={() => setChoosing(false)}
          fallbackFocus={() => document.getElementById('choose-dashboard-categories')}
        />
      )}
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
