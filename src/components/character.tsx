/*
 * Avatars without a photo: your initial on a colour circle. Everyone gets a
 * colour from their account id, and can pick another in Edit profile.
 * (These replaced the Dog-ear dog characters. Picked colours are saved as
 * avatar_url "dog:<n>", the old prefix, so earlier choices still work.)
 */

export const CHARACTER_PREFIX = "dog:";

/** Warm, muted colours that sit well with the beige and ink. */
export const AVATAR_COLOURS = [
  { bg: "#111111", fg: "#FFFDF9" },
  { bg: "#6E675C", fg: "#FFFDF9" },
  { bg: "#8A6B4A", fg: "#FFFDF9" },
  { bg: "#2F5D50", fg: "#FFFDF9" },
  { bg: "#3E4C7A", fg: "#FFFDF9" },
  { bg: "#8C3B4A", fg: "#FFFDF9" },
  { bg: "#C98B5B", fg: "#111111" },
  { bg: "#D8CBB2", fg: "#111111" },
];

export function seedFrom(text: string) {
  let x = 2166136261;
  for (const c of text) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0;
  return x;
}

/** The first letter of a name (works for any alphabet). */
export function initialOf(name: string | null | undefined) {
  const first = [...(name ?? "").trim()][0];
  return first ? first.toLocaleUpperCase() : "?";
}

/** An initial on a colour circle. `seed` picks the colour. */
export function Monogram({ seed, initial, size = 36, className = "" }: { seed: number; initial: string; size?: number; className?: string }) {
  const c = AVATAR_COLOURS[Math.abs(seed) % AVATAR_COLOURS.length];
  return (
    <span
      className={`grid place-items-center font-semibold select-none ${className}`}
      style={{ width: size, height: size, background: c.bg, color: c.fg, fontSize: Math.round(size * 0.42), lineHeight: 1 }}
    >
      {initial}
    </span>
  );
}
