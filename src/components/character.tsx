/*
 * Dog characters for avatars, in the same single-line style as the logo.
 * Each one is built from a number (its "seed"): ears, eyes, coat, a patch,
 * an accessory and a background. Everyone gets one from their account id,
 * and can pick another in Edit profile (saved as avatar_url "dog:<seed>").
 */

const INK = "#111111";
const BACKGROUNDS = ["#111111", "#6E675C", "#B9AE9A", "#E6DED0", "#2B2824", "#D8CBB2", "#E4D7BE", "#8A7F6E"];
const COATS = ["#FFFDF9", "#E4D7BE", "#D9B98C", "#CFC8BC", "#C9A57A", "#F2E8D8"];
const PATCHES = ["#8A6B4A", "#3A332B", "#B08A5E", "#6E675C"];

export const CHARACTER_PREFIX = "dog:";

export function seedFrom(text: string) {
  let x = 2166136261;
  for (const c of text) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0;
  return x;
}

/** Splits a seed into the character's parts. */
function parts(seed: number) {
  const pick = (n: number, shift: number) => (seed >>> shift) % n;
  return {
    bg: BACKGROUNDS[pick(BACKGROUNDS.length, 0)],
    coat: COATS[pick(COATS.length, 3)],
    patch: PATCHES[pick(PATCHES.length, 6)],
    ears: pick(5, 9), // 0 pointy, 1 floppy, 2 page-fold + pointy (the logo dog), 3 long beagle ears, 4 one up one down
    eyes: pick(4, 12), // 0 dots, 1 happy, 2 sleepy, 3 wink
    hasPatch: pick(3, 15) === 0,
    extra: pick(6, 17), // 0 none, 1 glasses, 2 beanie, 3 scarf, 4 bookmark bow, 5 none
    cheeks: pick(4, 20) === 0,
  };
}

function Ears({ kind, coat }: { kind: number; coat: string }) {
  const s = { fill: coat, stroke: INK, strokeWidth: 4, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  switch (kind) {
    case 0:
      return (
        <>
          <path d="M30 47 C22 34 20 22 22 13 C32 18 42 27 47 37 Z" {...s} />
          <path d="M70 47 C78 34 80 22 78 13 C68 18 58 27 53 37 Z" {...s} />
        </>
      );
    case 1:
      return (
        <>
          <path d="M33 40 C20 34 12 48 15 63 C17 72 26 69 29 60 Z" {...s} />
          <path d="M67 40 C80 34 88 48 85 63 C83 72 74 69 71 60 Z" {...s} />
        </>
      );
    case 2:
      return (
        <>
          <path d="M38 37 L14 44 L27 60 Z" {...s} fill="#E4D7BE" />
          <path d="M66 40 C68 28 74 18 82 12 C85 26 82 40 74 50 Z" {...s} />
        </>
      );
    case 3:
      return (
        <>
          <path d="M31 42 C22 42 18 56 19 72 C20 82 30 82 32 72 L35 50 Z" {...s} />
          <path d="M69 42 C78 42 82 56 81 72 C80 82 70 82 68 72 L65 50 Z" {...s} />
        </>
      );
    default:
      return (
        <>
          <path d="M30 47 C22 34 20 22 22 13 C32 18 42 27 47 37 Z" {...s} />
          <path d="M67 40 C80 34 88 48 85 63 C83 72 74 69 71 60 Z" {...s} />
        </>
      );
  }
}

function Eyes({ kind }: { kind: number }) {
  const line = { fill: "none", stroke: INK, strokeWidth: 3.6, strokeLinecap: "round" as const };
  switch (kind) {
    case 1:
      return (
        <>
          <path d="M37 62 Q41 56 45 62" {...line} />
          <path d="M55 62 Q59 56 63 62" {...line} />
        </>
      );
    case 2:
      return (
        <>
          <path d="M37 60 Q41 64 45 60" {...line} />
          <path d="M55 60 Q59 64 63 60" {...line} />
        </>
      );
    case 3:
      return (
        <>
          <circle cx="41" cy="60" r="3.4" fill={INK} />
          <path d="M55 61 Q59 56 63 61" {...line} />
        </>
      );
    default:
      return (
        <>
          <circle cx="41" cy="60" r="3.4" fill={INK} />
          <circle cx="59" cy="60" r="3.4" fill={INK} />
        </>
      );
  }
}

function Extra({ kind }: { kind: number }) {
  const line = { fill: "none", stroke: INK, strokeWidth: 3.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case 1: // round reading glasses
      return (
        <>
          <circle cx="41" cy="60" r="8" {...line} />
          <circle cx="59" cy="60" r="8" {...line} />
          <path d="M49 59 Q50 57 51 59" {...line} />
        </>
      );
    case 2: // beanie
      return (
        <>
          <path d="M28 44 C28 26 72 26 72 44 Z" fill="#6E675C" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M26 45 L74 45" stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <circle cx="50" cy="24" r="5" fill="#E4D7BE" stroke={INK} strokeWidth="3.4" />
        </>
      );
    case 3: // scarf
      return <path d="M30 84 Q50 94 70 84 L72 92 Q50 102 28 92 Z" fill="#C2410C" stroke={INK} strokeWidth="3.4" strokeLinejoin="round" />;
    case 4: // bookmark bow on one ear
      return (
        <>
          <path d="M62 34 L72 28 L72 40 Z M62 34 L52 28 L52 40 Z" fill="#C2410C" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="62" cy="34" r="2.6" fill={INK} />
        </>
      );
    default:
      return null;
  }
}

/** One dog character, drawn to fill a square. */
export function Character({ seed, size = 36, className = "" }: { seed: number; size?: number; className?: string }) {
  const p = parts(seed);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true">
      <rect width="100" height="100" fill={p.bg} />
      <Ears kind={p.ears} coat={p.coat} />
      <path d="M50 92 C32 92 22 79 22 64 C22 47 34 37 50 37 C66 37 78 47 78 64 C78 79 68 92 50 92 Z" fill={p.coat} stroke={INK} strokeWidth="4" />
      {p.hasPatch && <ellipse cx="40" cy="58" rx="9" ry="8" fill={p.patch} opacity="0.85" />}
      {p.cheeks && (
        <>
          <circle cx="34" cy="72" r="4" fill="#E9B8A0" />
          <circle cx="66" cy="72" r="4" fill="#E9B8A0" />
        </>
      )}
      <Eyes kind={p.eyes} />
      {/* muzzle, heart nose and a small smile */}
      <ellipse cx="50" cy="75" rx="12.5" ry="9.5" fill="#FFFDF9" fillOpacity="0.55" stroke={INK} strokeWidth="3" />
      <path d="M50 74 C47.6 72.3 45.2 70.6 45.4 68.6 C45.6 66.9 48 66.6 50 68.4 C52 66.6 54.4 66.9 54.6 68.6 C54.8 70.6 52.4 72.3 50 74 Z" fill={INK} />
      <path d="M50 74 L50 77.5 M45.5 78 Q50 82 54.5 78" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <Extra kind={p.extra} />
    </svg>
  );
}
