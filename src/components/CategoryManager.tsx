import { useId, useMemo, useState, type FormEvent } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { categoryText, validateCategoryLabel } from '../lib/categories';
import { useStore } from '../state/store';
import { CATEGORY_COLORS, MAX_CATEGORIES, type CategoryDef } from '../types';

function newCategoryId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `cat-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** Settings section: add and delete the user's transaction categories (1 to MAX_CATEGORIES). */
export function CategoryManager() {
  const { settings, transactions, updateSettings, status } = useStore();
  const toast = useToast();
  const baseId = useId();
  const { categories } = settings;
  const unusedColor = CATEGORY_COLORS.find((c) => !categories.some((k) => k.color === c)) ?? '#2f6fe4';
  const [label, setLabel] = useState('');
  const [color, setColor] = useState(unusedColor);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<CategoryDef | null>(null);
  const [editing, setEditing] = useState<CategoryDef | null>(null);
  const atLimit = categories.length >= MAX_CATEGORIES;

  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of transactions) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    return counts;
  }, [transactions]);

  const onAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const problem = validateCategoryLabel(label, categories);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSaving(true);
    const created: CategoryDef = { id: newCategoryId(), label: label.trim(), color };
    const res = await updateSettings({ categories: [...categories, created] });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.show(`Category “${created.label}” added.`);
    setLabel('');
    setColor(CATEGORY_COLORS.find((c) => c !== color && ![...categories, created].some((k) => k.color === c)) ?? '#2f6fe4');
  };

  const inputId = `${baseId}-name`;
  const errId = `${baseId}-err`;
  const helpId = `${baseId}-help`;

  return (
    <section className="panel panel-enter" aria-labelledby={`${baseId}-title`}>
      <div className="section-head">
        <h2 id={`${baseId}-title`} className="section-title">
          Categories
        </h2>
        <span className="help">
          {categories.length} of {MAX_CATEGORIES}
        </span>
      </div>

      <ul className="category-list" aria-label="Your categories">
        {categories.map((c) => {
          const count = usage.get(c.id) ?? 0;
          return (
            <li key={c.id} className="category-row">
              <span className="cat-dot cat-dot-lg" aria-hidden="true" style={{ background: c.color }} />
              <span className="category-row-name wrap-any">{categoryText(c)}</span>
              <span className="help">
                {count} {count === 1 ? 'transaction' : 'transactions'}
              </span>
              <button
                type="button"
                id={`edit-category-${c.id}`}
                className="btn btn-small btn-secondary"
                disabled={status !== 'ready'}
                onClick={() => setEditing(c)}
                aria-label={`Edit ${c.label}`}
              >
                <Icon name="edit" size={16} />
                Edit
              </button>
              <button
                type="button"
                id={`delete-category-${c.id}`}
                className="btn btn-small btn-outline-danger"
                disabled={categories.length <= 1 || status !== 'ready'}
                onClick={() => setDeleting(c)}
                aria-label={`Delete ${c.label}`}
              >
                <Icon name="trash" size={16} />
                Delete
              </button>
            </li>
          );
        })}
      </ul>

      <form onSubmit={onAdd} noValidate className="category-form">
        <div className="field">
          <label htmlFor={inputId} className="field-label">
            New category name
          </label>
          <input
            id={inputId}
            className="input"
            type="text"
            autoComplete="off"
            value={label}
            disabled={atLimit}
            onChange={(e) => {
              setLabel(e.target.value);
              if (error) setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${helpId}${error ? ` ${errId}` : ''}`}
          />
          {error && (
            <p id={errId} className="field-error">
              <Icon name="alert" size={16} /> {error}
            </p>
          )}
        </div>
        <ColorPicker name={`${baseId}-color`} value={color} onChange={setColor} disabled={atLimit} />
        <button type="submit" className="btn btn-primary" disabled={saving || atLimit || status !== 'ready'}>
          <Icon name="plus" size={18} />
          Add category
        </button>
      </form>
      <p id={helpId} className="help help-block">
        {atLimit
          ? `You’ve reached the limit of ${MAX_CATEGORIES} categories. Delete one to add another.`
          : `You can have up to ${MAX_CATEGORIES} categories. Deleting one keeps its transactions; they show as Uncategorised until you edit them.`}
      </p>

      {editing && (
        <EditCategoryDialog
          category={editing}
          count={usage.get(editing.id) ?? 0}
          onClose={() => setEditing(null)}
          fallbackFocus={() => document.getElementById(inputId)}
        />
      )}

      {deleting && (
        <DeleteCategoryDialog
          category={deleting}
          count={usage.get(deleting.id) ?? 0}
          onClose={() => setDeleting(null)}
          fallbackFocus={() => document.getElementById(inputId)}
        />
      )}
    </section>
  );
}

function DeleteCategoryDialog({
  category,
  count,
  onClose,
  fallbackFocus,
}: {
  category: CategoryDef;
  count: number;
  onClose: () => void;
  fallbackFocus: () => HTMLElement | null;
}) {
  const { settings, updateSettings } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async (close: () => void) => {
    setBusy(true);
    const res = await updateSettings({
      categories: settings.categories.filter((c) => c.id !== category.id),
      dashboardCategories: settings.dashboardCategories.filter((id) => id !== category.id),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.show(`Category “${category.label}” deleted.`);
    close();
  };

  return (
    <Modal title="Delete category?" onClose={onClose} busy={busy} role="alertdialog" size="sm" fallbackFocus={fallbackFocus}>
      {(close) => (
        <div className="confirm">
          <p>
            Delete <strong className="wrap-any">“{category.label}”</strong>?{' '}
            {count > 0
              ? `${count} ${count === 1 ? 'transaction uses' : 'transactions use'} it. ${count === 1 ? 'It stays' : 'They stay'} in your history and show as Uncategorised until you edit ${count === 1 ? 'it' : 'them'}.`
              : 'No transactions use it.'}
          </p>
          {error && (
            <p className="form-error" role="alert">
              <Icon name="alert" size={18} /> {error}
            </p>
          )}
          <div className="modal-actions">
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

function ColorPicker({
  name,
  value,
  onChange,
  disabled,
}: {
  name: string;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
}) {
  const custom = !CATEGORY_COLORS.includes(value);
  return (
    <fieldset className="swatches" disabled={disabled}>
      <legend className="field-label">Colour</legend>
      {CATEGORY_COLORS.map((c, i) => (
        <label key={c} className="swatch" style={{ background: c }}>
          <input type="radio" name={name} value={c} checked={value === c} onChange={() => onChange(c)} aria-label={`Colour ${i + 1}`} />
        </label>
      ))}
      <label
        className="swatch swatch-custom"
        title="Custom colour"
        data-active={custom ? true : undefined}
        style={custom ? { background: value } : undefined}
      >
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Custom colour" />
      </label>
    </fieldset>
  );
}

function EditCategoryDialog({
  category,
  count,
  onClose,
  fallbackFocus,
}: {
  category: CategoryDef;
  count: number;
  onClose: () => void;
  fallbackFocus: () => HTMLElement | null;
}) {
  const { settings, updateSettings } = useStore();
  const toast = useToast();
  const baseId = useId();
  const [label, setLabel] = useState(category.label);
  const [color, setColor] = useState(category.color);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const renamed = label.trim() !== category.label;
  const changed = renamed || color.toLowerCase() !== category.color.toLowerCase();

  const save = async (e: FormEvent, close: () => void) => {
    e.preventDefault();
    if (busy) return;
    if (!changed) {
      close();
      return;
    }
    const problem = validateCategoryLabel(label, settings.categories, category.id);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    const next = label.trim();
    const res = await updateSettings({
      categories: settings.categories.map((c) => (c.id === category.id ? { ...c, label: next, color } : c)),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const txs = `${count} ${count === 1 ? 'transaction' : 'transactions'}`;
    toast.show(
      count > 0
        ? `Category “${next}” saved. The tag on ${txs} was updated to match.`
        : `Category “${next}” saved.`,
    );
    close();
  };

  const inputId = `${baseId}-name`;
  const errId = `${baseId}-err`;
  const noteId = `${baseId}-note`;

  return (
    <Modal title="Edit category" onClose={onClose} busy={busy} size="sm" fallbackFocus={fallbackFocus}>
      {(close) => (
        <form onSubmit={(e) => save(e, close)} noValidate className="category-edit">
          <div className="field">
            <label htmlFor={inputId} className="field-label">
              Category name
            </label>
            <input
              id={inputId}
              className="input"
              type="text"
              autoComplete="off"
              data-autofocus
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${noteId}${error ? ` ${errId}` : ''}`}
            />
            {error && (
              <p id={errId} className="field-error">
                <Icon name="alert" size={16} /> {error}
              </p>
            )}
          </div>
          <ColorPicker name={`${baseId}-color`} value={color} onChange={setColor} />
          <p className="category-preview">
            <span className="cat-dot cat-dot-lg" aria-hidden="true" style={{ background: color }} />
            <span className="wrap-any">{categoryText({ label: label.trim() || category.label, emoji: category.emoji })}</span>
          </p>
          <p id={noteId} className="help help-block" role="note">
            {count > 0
              ? `Saving will update the tag on all ${count} ${count === 1 ? 'transaction' : 'transactions'} in “${category.label}”${renamed ? ` to “${label.trim() || category.label}”` : ''}.`
              : 'No transactions use this category yet.'}
          </p>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
