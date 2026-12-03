import { AVATAR_PRESETS, initialsOf } from '../lib/avatars';

export function Avatar({ name, preset, size = 32 }: { name: string; preset: string | null; size?: number }) {
  const found = AVATAR_PRESETS.find((p) => p.id === preset);
  return (
    <span
      className="avatar"
      data-tone={found?.tone ?? 'neutral'}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {found ? <span style={{ fontSize: size * 0.55 }}>{found.emoji}</span> : initialsOf(name)}
    </span>
  );
}
