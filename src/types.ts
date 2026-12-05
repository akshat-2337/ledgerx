/** A category id. Built-in ids are 'food', 'travel' and 'miscellaneous'; user-made ones are generated. */
export type Category = string;
export type Direction = 'TO' | 'FROM';
export type Theme = 'light' | 'dark';
export type Currency = 'INR' | 'USD';

export const CURRENCIES: readonly Currency[] = ['INR', 'USD'];

export const CURRENCY_META: Record<Currency, { symbol: string; name: string; locale: string }> = {
  INR: { symbol: '₹', name: 'Indian rupees', locale: 'en-IN' },
  USD: { symbol: '$', name: 'US dollars', locale: 'en-US' },
};

export interface CategoryDef {
  id: Category;
  label: string;
  /** CSS colour (#rrggbb) used for the category's accents. */
  color: string;
  /** Only the built-in categories carry an emoji. */
  emoji?: string;
}

export const MAX_CATEGORIES = 10;
export const MAX_DASHBOARD_CATEGORIES = 3;
export const MAX_CATEGORY_LABEL = 24;

/** Swatches offered when creating a category. */
export const CATEGORY_COLORS: readonly string[] = [
  '#d9a400', '#f07a1a', '#2f6fe4', '#e0446a', '#1f9d6b',
  '#8b5cf6', '#0ea5b7', '#c2410c', '#64748b', '#db2777',
];

export const DEFAULT_CATEGORIES: readonly CategoryDef[] = [
  { id: 'food', label: 'Food', emoji: '🍔', color: '#d9a400' },
  { id: 'travel', label: 'Travel', emoji: '🚌', color: '#f07a1a' },
  { id: 'miscellaneous', label: 'Miscellaneous', emoji: '🎒', color: '#2f6fe4' },
];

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
  /** The user's categories, in display order (1 to MAX_CATEGORIES). */
  categories: CategoryDef[];
  /** Up to MAX_DASHBOARD_CATEGORIES category ids shown on the dashboard balance card. */
  dashboardCategories: Category[];
  schemaVersion: number;
}

export const SCHEMA_VERSION = 3; // v2 added `currency`; v3 added `categories` and `dashboardCategories`
export const DEFAULT_DISPLAY_NAME = 'Student';
