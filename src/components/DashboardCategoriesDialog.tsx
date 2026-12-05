import { useId, useState } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { categoryText, dashboardCategoryList } from '../lib/categories';
import { useStore } from '../state/store';
import { MAX_DASHBOARD_CATEGORIES, type Category } from '../types';

interface Props {
  onClose: () => void;
  fallbackFocus?: () => HTMLElement | null;
}

/** Lets the user pick which (up to three) categories appear on the dashboard balance card. */
export function DashboardCategoriesDialog({ onClose, fallbackFocus }: Props) {
  const { settings, updateSettings } = useStore();
  const toast = useToast();
  const baseId = useId();
  const [picked, setPicked] = useState<Category[]>(() =>
    dashboardCategoryList(settings.categories, settings.dashboardCategories).map((c) => c.id),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = picked.length >= MAX_DASHBOARD_CATEGORIES;

  const toggle = (id: Category) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : prev.length < MAX_DASHBOARD_CATEGORIES ? [...prev, id] : prev));

  const save = async (close: () => void) => {
    if (picked.length === 0) {
      setError('Choose at least one category.');
      return;
    }
    setBusy(true);
    // Keep the user's category order, not click order.
    const ordered = settings.categories.map((c) => c.id).filter((id) => picked.includes(id));
    const res = await updateSettings({ dashboardCategories: ordered });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.show('Dashboard categories updated.');
    close();
  };

  return (
    <Modal title="Dashboard categories" onClose={onClose} busy={busy} size="sm" fallbackFocus={fallbackFocus}>
      {(close) => (
        <div className="confirm">
          <p id={`${baseId}-help`} className="help">
            Pick up to {MAX_DASHBOARD_CATEGORIES} categories to show on your balance card. {picked.length} of{' '}
            {MAX_DASHBOARD_CATEGORIES} chosen.
          </p>
          <fieldset className="check-list" aria-describedby={`${baseId}-help`}>
            <legend className="sr-only">Categories shown on the dashboard</legend>
            {settings.categories.map((c) => {
              const checked = picked.includes(c.id);
              return (
                <label key={c.id} className="check-item" data-disabled={!checked && full ? true : undefined}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && full}
                    onChange={() => {
                      setError(null);
                      toggle(c.id);
                    }}
                  />
                  <span className="cat-dot" aria-hidden="true" style={{ background: c.color }} />
                  {categoryText(c)}
                </label>
              );
            })}
          </fieldset>
          {error && (
            <p className="form-error" role="alert">
              <Icon name="alert" size={18} /> {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => save(close)} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
