import { useRef, useState } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { useStore } from '../state/store';
import { CURRENCY_META, type Currency } from '../types';

interface Props {
  target: Currency;
  onClose: () => void;
  fallbackFocus?: () => HTMLElement | null;
}

/** Warning screen shown before a currency switch, which permanently resets all records. */
export function CurrencyChangeDialog({ target, onClose, fallbackFocus }: Props) {
  const { transactions, settings, changeCurrency } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const from = CURRENCY_META[settings.currency];
  const to = CURRENCY_META[target];
  const count = transactions.length;

  const confirm = async (close: () => void) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const res = await changeCurrency(target);
    busyRef.current = false;
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.show(`Currency changed to ${to.name}. Your records were reset.`);
    close();
  };

  return (
    <Modal
      title={`Switch to ${to.name}?`}
      onClose={onClose}
      busy={busy}
      role="alertdialog"
      size="sm"
      fallbackFocus={fallbackFocus}
    >
      {(close) => (
        <div className="confirm">
          <p className="warning-banner">
            <Icon name="alert" size={22} />
            <strong>This will erase your data and cannot be undone.</strong>
          </p>
          <p>
            Amounts in {from.name} ({from.symbol}) and {to.name} ({to.symbol}) can’t be compared, so LedgerX can’t convert
            them. Switching will permanently delete:
          </p>
          <ul className="warning-list">
            <li>
              <strong>
                {count} {count === 1 ? 'transaction' : 'transactions'}
              </strong>
            </li>
            <li>Your opening balance</li>
          </ul>
          <p className="help">
            Your profile and theme are kept. If you want a copy, cancel and use <strong>Export</strong> on the Dashboard first.
          </p>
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
              {busy ? 'Resetting…' : 'Erase data and switch'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
