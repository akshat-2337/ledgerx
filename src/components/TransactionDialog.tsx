import { useId, useRef, useState, type FormEvent } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { useToday } from '../lib/hooks';
import { paiseToDecimal } from '../lib/money';
import { validateTransaction, type FormErrors, type FormValues } from '../lib/validation';
import { useStore } from '../state/store';
import { categoryText } from '../lib/categories';
import { CURRENCY_META, type Transaction } from '../types';

interface Props {
  /** Present when editing; absent when adding. */
  transaction?: Transaction;
  onClose: () => void;
  fallbackFocus?: () => HTMLElement | null;
}

const FIELD_ORDER: (keyof FormValues)[] = ['title', 'amount', 'direction', 'counterparty', 'category', 'transactionDate'];

export function TransactionDialog({ transaction, onClose, fallbackFocus }: Props) {
  const { addTransaction, updateTransaction, settings } = useStore();
  const toast = useToast();
  const today = useToday();
  const baseId = useId();
  const editing = Boolean(transaction);

  const [values, setValues] = useState<FormValues>(() =>
    transaction
      ? {
          title: transaction.title,
          amount: paiseToDecimal(transaction.amountPaise),
          direction: transaction.direction,
          counterparty: transaction.counterparty,
          category: transaction.category,
          transactionDate: transaction.transactionDate,
        }
      : { title: '', amount: '', direction: 'TO', counterparty: '', category: '', transactionDate: today },
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false); // synchronous guard: state updates are too late for rapid double clicks
  const controls = useRef<Partial<Record<keyof FormValues, HTMLElement | null>>>({});

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const id = (name: string) => `${baseId}-${name}`;
  const aria = (name: keyof FormValues, help?: boolean) => ({
    'aria-invalid': errors[name] ? (true as const) : undefined,
    'aria-describedby': [help ? id(`${name}-help`) : null, errors[name] ? id(`${name}-err`) : null].filter(Boolean).join(' ') || undefined,
  });
  const err = (name: keyof FormValues) =>
    errors[name] ? (
      <p id={id(`${name}-err`)} className="field-error">
        <Icon name="alert" size={16} /> {errors[name]}
      </p>
    ) : null;

  const submit = async (e: FormEvent, close: () => void) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const result = validateTransaction(values, today, settings.categories.map((c) => c.id));
    if (!result.ok) {
      setErrors(result.errors);
      setFormError(null);
      const first = FIELD_ORDER.find((f) => result.errors[f]);
      if (first) controls.current[first]?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);
    const res = transaction ? await updateTransaction(transaction.id, result.value) : await addTransaction(result.value);
    submittingRef.current = false;
    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.error); // form stays open with everything the user typed
      return;
    }
    toast.show(editing ? 'The transaction was updated.' : 'The transaction was added.');
    close();
  };

  const counterpartyHint = values.direction === 'FROM' ? 'Who sent you this money?' : 'Who did you pay?';

  return (
    <Modal
      title={editing ? 'Edit transaction' : 'Add transaction'}
      onClose={onClose}
      busy={submitting}
      fallbackFocus={fallbackFocus}
    >
      {(close) => (
        <form onSubmit={(e) => submit(e, close)} noValidate className="tx-form">
          <div className="field">
            <label htmlFor={id('title')} className="field-label">
              Transaction title
            </label>
            <input
              id={id('title')}
              ref={(el) => {
                controls.current.title = el;
              }}
              data-autofocus
              className="input"
              type="text"
              autoComplete="off"
              placeholder="e.g. Lunch at canteen"
              value={values.title}
              onChange={(e) => set('title', e.target.value)}
              {...aria('title')}
            />
            {err('title')}
          </div>

          <div className="field">
            <label htmlFor={id('amount')} className="field-label">
              Amount
            </label>
            <div className="input-affix">
              <span className="affix" aria-hidden="true">
                {CURRENCY_META[settings.currency].symbol}
              </span>
              <input
                id={id('amount')}
                ref={(el) => {
                  controls.current.amount = el;
                }}
                className="input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={values.amount}
                onChange={(e) => set('amount', e.target.value)}
                {...aria('amount', true)}
              />
            </div>
            <p id={id('amount-help')} className="help">
              Up to two decimal places.
            </p>
            {err('amount')}
          </div>

          <fieldset className="field choice-group" {...aria('direction')}>
            <legend className="field-label">Direction</legend>
            <div className="choice-row">
              {(
                [
                  ['TO', 'TO — Money spent'],
                  ['FROM', 'FROM — Money received'],
                ] as const
              ).map(([value, label], i) => (
                <label key={value} className="choice">
                  <input
                    type="radio"
                    name={id('direction')}
                    value={value}
                    ref={i === 0 ? (el) => void (controls.current.direction = el) : undefined}
                    checked={values.direction === value}
                    onChange={() => set('direction', value)}
                  />
                  <span className="choice-face">{label}</span>
                </label>
              ))}
            </div>
            {err('direction')}
          </fieldset>

          <div className="field">
            <label htmlFor={id('counterparty')} className="field-label">
              Counterparty
            </label>
            <input
              id={id('counterparty')}
              ref={(el) => {
                controls.current.counterparty = el;
              }}
              className="input"
              type="text"
              autoComplete="off"
              placeholder={values.direction === 'FROM' ? 'e.g. Parent' : 'e.g. Campus Canteen'}
              value={values.counterparty}
              onChange={(e) => set('counterparty', e.target.value)}
              {...aria('counterparty', true)}
            />
            <p id={id('counterparty-help')} className="help">
              {counterpartyHint}
            </p>
            {err('counterparty')}
          </div>

          <div className="field-pair">
            <div className="field">
              <label htmlFor={id('category')} className="field-label">
                Category
              </label>
              <select
                id={id('category')}
                ref={(el) => {
                  controls.current.category = el;
                }}
                className="input"
                value={values.category}
                onChange={(e) => set('category', e.target.value as FormValues['category'])}
                {...aria('category')}
              >
                <option value="">Select a category…</option>
                {settings.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryText(c)}
                  </option>
                ))}
              </select>
              {err('category')}
            </div>

            <div className="field">
              <label htmlFor={id('date')} className="field-label">
                Transaction date
              </label>
              <input
                id={id('date')}
                ref={(el) => {
                  controls.current.transactionDate = el;
                }}
                className="input"
                type="date"
                max={today}
                value={values.transactionDate}
                onChange={(e) => set('transactionDate', e.target.value)}
                {...aria('transactionDate')}
              />
              {err('transactionDate')}
            </div>
          </div>

          {formError && (
            <p className="form-error" role="alert">
              <Icon name="alert" size={18} /> {formError}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={close} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving…' : editing ? 'Save changes' : 'Add transaction'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
