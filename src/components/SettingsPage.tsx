import { useEffect, useId, useState, type FormEvent } from 'react';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { formatMoney, paiseToDecimal, parseRupees } from '../lib/money';
import { CategoryManager } from './CategoryManager';
import { CurrencyChangeDialog } from './CurrencyChangeDialog';
import { useStore } from '../state/store';
import { CURRENCIES, CURRENCY_META, type Currency, type Theme } from '../types';

export function SettingsPage() {
  const { settings, updateSettings, status } = useStore();
  const toast = useToast();
  const baseId = useId();
  const [value, setValue] = useState(() => paiseToDecimal(settings.openingBalancePaise));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingCurrency, setPendingCurrency] = useState<Currency | null>(null);

  useEffect(() => {
    setValue(paiseToDecimal(settings.openingBalancePaise));
  }, [settings.openingBalancePaise]);

  const onTheme = async (theme: Theme) => {
    if (theme === settings.theme) return;
    const res = await updateSettings({ theme });
    if (!res.ok) toast.show(res.error, 'error');
  };

  const onSaveOpening = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const parsed = parseRupees(value, { allowNegative: true, allowZero: true });
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    setSaving(true);
    const res = await updateSettings({ openingBalancePaise: parsed.paise });
    setSaving(false);
    if (res.ok) toast.show(`Opening balance set to ${formatMoney(parsed.paise, settings.currency)}.`);
    else setError(res.error);
  };

  const inputId = `${baseId}-opening`;
  const errId = `${baseId}-opening-err`;
  const helpId = `${baseId}-opening-help`;

  return (
    <div className="page">
      <h1 className="page-title">Settings</h1>

      <section className="panel panel-enter" aria-labelledby={`${baseId}-appearance`}>
        <h2 id={`${baseId}-appearance`} className="section-title">
          Appearance
        </h2>
        <fieldset className="segmented" disabled={status !== 'ready'}>
          <legend className="field-label">Theme</legend>
          {(['light', 'dark'] as const).map((t) => (
            <label key={t} className="segment">
              <input
                type="radio"
                name="theme"
                value={t}
                checked={settings.theme === t}
                onChange={() => onTheme(t)}
              />
              <span className="segment-face">
                <Icon name={t === 'light' ? 'sun' : 'moon'} size={20} />
                {t === 'light' ? 'Light' : 'Dark'}
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className="panel panel-enter" aria-labelledby={`${baseId}-currency`}>
        <h2 id={`${baseId}-currency`} className="section-title">
          Currency
        </h2>
        <fieldset className="segmented" disabled={status !== 'ready'}>
          <legend className="field-label">Currency</legend>
          {CURRENCIES.map((c) => (
            <label key={c} className="segment">
              <input
                type="radio"
                name="currency"
                value={c}
                checked={settings.currency === c}
                onChange={() => c !== settings.currency && setPendingCurrency(c)}
              />
              <span className="segment-face">
                <span aria-hidden="true" className="currency-symbol">
                  {CURRENCY_META[c].symbol}
                </span>
                {CURRENCY_META[c].name}
              </span>
            </label>
          ))}
        </fieldset>
        <p className="help help-block">
          Changing the currency <strong>resets your transactions and opening balance</strong>, because amounts in
          different currencies can’t be compared. You’ll be asked to confirm first.
        </p>
      </section>

      <section className="panel panel-enter" aria-labelledby={`${baseId}-opening-title`}>
        <h2 id={`${baseId}-opening-title`} className="section-title">
          Opening balance
        </h2>
        <form onSubmit={onSaveOpening} noValidate className="form-row">
          <div className="field">
            <label htmlFor={inputId} className="field-label">
              Opening balance ({CURRENCY_META[settings.currency].symbol})
            </label>
            <input
              id={inputId}
              className="input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${helpId}${error ? ` ${errId}` : ''}`}
            />
            <p id={helpId} className="help">
              The money you held <strong>before</strong> the transactions recorded here. It can be zero or negative. It
              changes your balance, but it is not a transaction and never counts as spending.
            </p>
            {error && (
              <p id={errId} className="field-error">
                <Icon name="alert" size={16} /> {error}
              </p>
            )}
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving || status !== 'ready'}>
            Save opening balance
          </button>
        </form>
      </section>

      <CategoryManager />

      <section className="panel panel-enter" aria-labelledby={`${baseId}-privacy`}>
        <h2 id={`${baseId}-privacy`} className="section-title">
          Your data stays here
        </h2>
        <p className="help help-block">
          LedgerX has no accounts and no servers. Your transactions, profile and settings are stored in this browser on
          this device only, and nothing is uploaded. Clearing site data (or using a private window) removes them, so
          use <strong>Export</strong> on the Dashboard to keep an external copy.
        </p>
      </section>
      {pendingCurrency && (
        <CurrencyChangeDialog
          target={pendingCurrency}
          onClose={() => setPendingCurrency(null)}
          fallbackFocus={() => document.querySelector<HTMLElement>('input[name="currency"]:checked')}
        />
      )}
    </div>
  );
}
