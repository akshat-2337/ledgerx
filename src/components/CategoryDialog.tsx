import { useMemo } from 'react';
import { Modal } from './Modal';
import { signedAmount, sortTransactions } from '../lib/calc';
import { formatDisplayDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useStore } from '../state/store';
import { CATEGORY_META, type Category } from '../types';

interface Props {
  category: Category;
  onClose: () => void;
  fallbackFocus?: () => HTMLElement | null;
}

/** Every transaction in one category (all time, newest first). Reads live store data, so edits elsewhere show up here. */
export function CategoryDialog({ category, onClose, fallbackFocus }: Props) {
  const { transactions, settings } = useStore();
  const meta = CATEGORY_META[category];

  const { rows, spent, received } = useMemo(() => {
    const inCategory = sortTransactions(transactions.filter((t) => t.category === category));
    let out = 0;
    let inn = 0;
    for (const t of inCategory) {
      if (t.direction === 'TO') out += t.amountPaise;
      else inn += t.amountPaise;
    }
    return { rows: inCategory, spent: out, received: inn };
  }, [transactions, category]);

  return (
    <Modal title={`${meta.emoji} ${meta.label} transactions`} onClose={onClose} fallbackFocus={fallbackFocus} closeOnBackdrop>
      {rows.length === 0 ? (
        <div className="cat-empty" data-category={category}>
          <span className="cat-empty-emoji" aria-hidden="true">
            {meta.emoji}
          </span>
          <p className="cat-empty-title">No {meta.label.toLowerCase()} transactions yet</p>
          <p className="help">Transactions you add under {meta.label} will show up here.</p>
        </div>
      ) : (
        <div className="cat-detail">
          <p className="cat-summary" data-category={category}>
            <span>
              {rows.length} {rows.length === 1 ? 'transaction' : 'transactions'}
            </span>
            <span>
              Spent <strong>{formatMoney(spent, settings.currency)}</strong>
            </span>
            {received > 0 && (
              <span>
                Received <strong>{formatMoney(received, settings.currency)}</strong>
              </span>
            )}
          </p>
          <ul className="cat-tx-list" aria-label={`${meta.label} transactions`}>
            {rows.map((t) => (
              <li key={t.id} className="cat-tx">
                <div className="cat-tx-main">
                  <span className="cat-tx-title wrap-any">{t.title}</span>
                  <span className="cat-tx-meta wrap-any">
                    <time dateTime={t.transactionDate}>{formatDisplayDate(t.transactionDate)}</time>
                    <span aria-hidden="true"> · </span>
                    <span className="dir-tag">{t.direction}</span> {t.counterparty}
                  </span>
                </div>
                <span className={`amount ${t.direction === 'FROM' ? 'credit' : 'debit'}`}>
                  {formatMoney(signedAmount(t), settings.currency, { plus: true })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
