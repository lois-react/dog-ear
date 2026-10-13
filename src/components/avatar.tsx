/* eslint-disable @next/next/no-img-element */

type Person = { id?: string; name?: string | null; username?: string | null; avatar_url?: string | null };

/*
 * Everyone without a photo gets their own abstract avatar, made from their
 * account id so it never changes: a warm colour pair from the app's palette,
 * a pattern (book spines, a folded page corner, a moon, a split, rings or
 * dots) and their initial. Never a drawn face.
 */
const PALETTES = [
  { bg: "#D8CBB2", accent: "#C4B596", fg: "#111111" },
  { bg: "#6E675C", accent: "#857D70", fg: "#FFFDF9" },
  { bg: "#E4D7BE", accent: "#D3C3A3", fg: "#111111" },
  { bg: "#2B2824", accent: "#433E37", fg: "#F3EEE6" },
  { bg: "#B9AE9A", accent: "#A69A84", fg: "#111111" },
  { bg: "#F6F1E7", accent: "#E6DED0", fg: "#111111" },
  { bg: "#111111", accent: "#2A2723", fg: "#FFFDF9" },
  { bg: "#C9B99A", accent: "#E4D7BE", fg: "#111111" },
];

function hash(s: string) {
  let x = 2166136261;
  for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0;
  return x;
}

function Pattern({ kind, color, h }: { kind: number; color: string; h: number }) {
  switch (kind) {
    case 0: // book spines
      return (
        <>
          <rect x={6 + (h % 4)} y="0" width="5" height="40" fill={color} />
          <rect x={16 + (h % 3)} y="0" width="3" height="40" fill={color} />
          <rect x={25 + (h % 5)} y="0" width="7" height="40" fill={color} />
        </>
      );
    case 1: // a dog-eared corner
      return <path d="M24 0 L40 0 L40 16 Z" fill={color} />;
    case 2: // moon
      return <circle cx={30 - (h % 6)} cy={30 - (h % 5)} r="17" fill={color} />;
    case 3: // split
      return <path d={h % 2 ? "M0 40 L40 0 L40 40 Z" : "M0 0 L40 40 L0 40 Z"} fill={color} />;
    case 4: // rings
      return (
        <g fill="none" stroke={color} strokeWidth="3">
          <circle cx={h % 2 ? 6 : 34} cy={h % 3 ? 34 : 6} r="12" />
          <circle cx={h % 2 ? 6 : 34} cy={h % 3 ? 34 : 6} r="20" />
        </g>
      );
    default: // dots
      return (
        <g fill={color}>
          {[6, 16, 26, 36].flatMap((x) => [6, 16, 26, 36].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" />))}
        </g>
      );
  }
}

export function Avatar({
  person,
  size = 36,
  className = "",
}: {
  person: Person;
  size?: number;
  className?: string;
  /** Kept for older call sites; every avatar now has its own look. */
  friend?: boolean;
}) {
  const initial = (person.name || person.username || "?").trim().charAt(0).toUpperCase();

  if (person.avatar_url) {
    return (
      <img
        src={person.avatar_url}
        alt=""
        width={size}
        height={size}
        className={`flex-none rounded-full object-cover shadow-[0_0_0_1px_var(--hair)] ${className}`}
        style={{ width: size, height: size }}
        referrerPolicy="no-referrer"
      />
    );
  }

  const h = hash(person.id || person.username || person.name || "?");
  const p = PALETTES[h % PALETTES.length];
  const kind = (h >>> 8) % 6;

  return (
    <span
      aria-hidden="true"
      className={`relative grid flex-none place-items-center overflow-hidden rounded-full leading-none font-semibold shadow-[0_0_0_1px_var(--hair)] ${className}`}
      style={{ width: size, height: size, background: p.bg, color: p.fg, fontSize: Math.round(size * 0.38) }}
    >
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full">
        <Pattern kind={kind} color={p.accent} h={h >>> 12} />
      </svg>
      <span className="relative">{initial}</span>
    </span>
  );
}
