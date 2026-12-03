export interface AvatarPreset {
  id: string;
  label: string;
  emoji: string;
  /** Tile colour drawn from the category palette family. */
  tone: 'orange' | 'cyan' | 'lilac';
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  { id: 'fox', label: 'Fox', emoji: '🦊', tone: 'orange' },
  { id: 'panda', label: 'Panda', emoji: '🐼', tone: 'cyan' },
  { id: 'owl', label: 'Owl', emoji: '🦉', tone: 'lilac' },
  { id: 'rocket', label: 'Rocket', emoji: '🚀', tone: 'orange' },
  { id: 'headphones', label: 'Headphones', emoji: '🎧', tone: 'cyan' },
  { id: 'book', label: 'Books', emoji: '📚', tone: 'lilac' },
];

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  const first = Array.from(parts[0]!)[0] ?? 'S';
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1]!)[0] ?? '') : '';
  return (first + last).toUpperCase();
}
