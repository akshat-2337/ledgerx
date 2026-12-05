import type { Category, Direction, TransactionInput } from '../types';
import { isValidCalendarDate } from './dates';
import { parseRupees } from './money';

export interface FormValues {
  title: string;
  amount: string;
  direction: Direction | '';
  counterparty: string;
  category: Category | '';
  transactionDate: string;
}

export type FormErrors = Partial<Record<keyof FormValues, string>>;

export const MAX_TEXT = 100;
const length = (s: string) => Array.from(s).length; // count characters, not UTF-16 units (emoji, Indic scripts)

function checkText(raw: string, label: string, emptyMsg: string): string | null {
  const text = raw.trim();
  if (text.length === 0) return emptyMsg;
  if (length(text) > MAX_TEXT) return `${label} must be ${MAX_TEXT} characters or fewer.`;
  return null;
}

export function validateTransaction(
  v: FormValues,
  today: string,
  categoryIds: readonly Category[] = ['food', 'travel', 'miscellaneous'],
): { ok: true; value: TransactionInput } | { ok: false; errors: FormErrors } {
  const errors: FormErrors = {};

  const titleErr = checkText(v.title, 'Title', 'Enter a transaction title.');
  if (titleErr) errors.title = titleErr;

  const amount = parseRupees(v.amount);
  if (!amount.ok) errors.amount = amount.error;

  if (v.direction !== 'TO' && v.direction !== 'FROM') errors.direction = 'Choose TO (money spent) or FROM (money received).';

  const cpErr = checkText(v.counterparty, 'Counterparty', 'Enter who the money went to or came from.');
  if (cpErr) errors.counterparty = cpErr;

  if (!categoryIds.includes(v.category)) errors.category = 'Choose a category.';

  if (v.transactionDate === '') errors.transactionDate = 'Choose a date.';
  else if (!isValidCalendarDate(v.transactionDate)) errors.transactionDate = 'Enter a valid date.';
  else if (v.transactionDate > today) errors.transactionDate = 'The date cannot be in the future.';

  if (Object.keys(errors).length > 0 || !amount.ok) return { ok: false, errors };

  return {
    ok: true,
    value: {
      title: v.title.trim(),
      amountPaise: amount.paise,
      direction: v.direction as Direction,
      counterparty: v.counterparty.trim(),
      category: v.category as Category,
      transactionDate: v.transactionDate,
    },
  };
}

export function validateDisplayName(raw: string): string | null {
  const name = raw.trim();
  if (name.length === 0) return 'Enter a display name.';
  if (length(name) > 40) return 'Display name must be 40 characters or fewer.';
  return null;
}
