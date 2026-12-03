export type Category = 'food' | 'travel' | 'miscellaneous';
export type Direction = 'TO' | 'FROM';
export type Theme = 'light' | 'dark';
export type Currency = 'INR' | 'USD';

export const CURRENCIES: readonly Currency[] = ['INR', 'USD'];

export const CURRENCY_META: Record<Currency, { symbol: string; name: string; locale: string }> = {
  INR: { symbol: '₹', name: 'Indian rupees', locale: 'en-IN' },
  USD: { symbol: '$', name: 'US dollars', locale: 'en-US' },
};

export const CATEGORIES: readonly Category[] = ['food', 'travel', 'miscellaneous'];

export const CATEGORY_META: Record<Category, { emoji: string; label: string }> = {
  food: { emoji: '🍔', label: 'Food' },
  travel: { emoji: '🚌', label: 'Travel' },
  miscellaneous: { emoji: '🎒', label: 'Miscellaneous' },
};

export interface Transaction {
  id: string;
  title: string;
  /** Positive integer amount in minor units (paise / cents). */
  amountPaise: number;
  direction: Direction;
  counterparty: string;
  category: Category;
  /** Local calendar date, YYYY-MM-DD. */
  transactionDate: string;
  createdAt: string;
  updatedAt: string;
}

/** The user-editable fields of a transaction. */
export type TransactionInput = Pick<
  Transaction,
  'title' | 'amountPaise' | 'direction' | 'counterparty' | 'category' | 'transactionDate'
>;

export interface Settings {
  displayName: string;
  avatarPreset: string | null;
  theme: Theme;
  currency: Currency;
  /** Signed integer in minor units (paise / cents). Field names keep the original `Paise` wording. */
  openingBalancePaise: number;
  schemaVersion: number;
}

export const SCHEMA_VERSION = 2; // v2 added `currency`
export const DEFAULT_DISPLAY_NAME = 'Student';
