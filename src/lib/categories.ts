import { DEFAULT_CATEGORIES, MAX_CATEGORIES, MAX_CATEGORY_LABEL, MAX_DASHBOARD_CATEGORIES, type Category, type CategoryDef } from '../types';

/** Shown for transactions whose category was deleted. */
export const UNCATEGORISED: Omit<CategoryDef, 'id'> = { label: 'Uncategorised', color: '#8a8f98' };

export function defaultCategories(): CategoryDef[] {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c }));
}

/** Looks a category up by id; a deleted one falls back to "Uncategorised". */
export function categoryInfo(categories: readonly CategoryDef[], id: Category): CategoryDef {
  return categories.find((c) => c.id === id) ?? { id, ...UNCATEGORISED };
}

/** "🍔 Food" for built-ins, plain label otherwise. */
export function categoryText(c: Pick<CategoryDef, 'label' | 'emoji'>): string {
  return c.emoji ? `${c.emoji} ${c.label}` : c.label;
}

/** The categories the dashboard shows: the user's pick (still existing), else the first three. */
export function dashboardCategoryList(categories: readonly CategoryDef[], picked: readonly Category[]): CategoryDef[] {
  const chosen = picked
    .map((id) => categories.find((c) => c.id === id))
    .filter((c): c is CategoryDef => Boolean(c))
    .slice(0, MAX_DASHBOARD_CATEGORIES);
  return chosen.length > 0 ? chosen : categories.slice(0, MAX_DASHBOARD_CATEGORIES);
}

/** Pass `editingId` when renaming: that category is ignored for the duplicate and limit checks. */
export function validateCategoryLabel(raw: string, existing: readonly CategoryDef[], editingId?: Category): string | null {
  const label = raw.trim();
  const others = editingId === undefined ? existing : existing.filter((c) => c.id !== editingId);
  if (label.length === 0) return 'Enter a category name.';
  if (Array.from(label).length > MAX_CATEGORY_LABEL) return `Category names must be ${MAX_CATEGORY_LABEL} characters or fewer.`;
  if (others.some((c) => c.label.toLocaleLowerCase() === label.toLocaleLowerCase())) return 'You already have a category with that name.';
  if (editingId === undefined && existing.length >= MAX_CATEGORIES) return `You can have at most ${MAX_CATEGORIES} categories.`;
  return null;
}

export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

export function isCategoryDef(v: unknown): v is CategoryDef {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.length > 0 &&
    typeof c.label === 'string' &&
    isHexColor(c.color) &&
    (c.emoji === undefined || typeof c.emoji === 'string')
  );
}
