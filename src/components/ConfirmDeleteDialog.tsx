import { useRef, useState } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { signedAmount } from '../lib/calc';
import { formatDisplayDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useStore } from '../state/store';
import { categoryInfo, categoryText } from '../lib/categories';
import type { Transaction } from '../types';

interface Props {
  transaction: Transaction;
  onClose: () => void;
  fallbackFocus?: () => HTMLElement | null;
}

export function ConfirmDeleteDialog({ transaction: t, onClose, fallbackFocus }: Props) {
  const { deleteTransaction, settings } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async (close: () => void) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const res = await deleteTransaction(t.id);
    busyRef.current = false;
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.show('The transaction was deleted.');
    close();
  };

  return (
    <Modal title="Delete transaction?" onClose={onClose} busy={busy} role="alertdialog" size="sm" fallbackFocus={fallbackFocus}>
      {(close) => (
        <div className="confirm">
          <p>
            You are about to delete <strong className="wrap-any">“{t.title}”</strong>. Your balance
            {t.direction === 'TO' ? ' and this month’s category spending ' : ' '}will be recalculated without it. This
            cannot be undone.
          </p>
          <dl className="detail-list compact">
            <div>
              <dt>Amount</dt>
              <dd>{formatMoney(signedAmount(t), settings.currency, { plus: true })}</dd>
            </div>
            <div>
              <dt>{t.direction === 'TO' ? 'To' : 'From'}</dt>
              <dd className="wrap-any">{t.counterparty}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>
                {categoryText(categoryInfo(settings.categories, t.category))}
              </dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{formatDisplayDate(t.transactionDate)}</dd>
            </div>
          </dl>
          {error && (
            <p className="form-error" role="alert">
              <Icon name="alert" size={18} /> {error}
            </p>
          )}
          <div className="modal-actions">
            {/* Cancel is the safe default focus target */}
            <button type="button" className="btn btn-secondary" data-autofocus onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={() => confirm(close)} disabled={busy}>
              <Icon name="trash" size={18} />
              {busy ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
