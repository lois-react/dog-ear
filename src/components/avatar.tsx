/* eslint-disable @next/next/no-img-element */
import { CHARACTER_PREFIX, Monogram, initialOf, seedFrom } from "./character";

type Person = { id?: string; name?: string | null; username?: string | null; avatar_url?: string | null };

/**
 * A round profile picture: the person's photo, or their initial on a colour
 * circle (the colour they picked, avatar_url "dog:<n>", or one from their account id).
 */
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
  const url = person.avatar_url;
  if (url && !url.startsWith(CHARACTER_PREFIX)) {
    return (
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        className={`flex-none rounded-full object-cover shadow-[0_0_0_1px_var(--hair)] ${className}`}
        style={{ width: size, height: size }}
        referrerPolicy="no-referrer"
      />
    );
  }
  const seed = url ? Number(url.slice(CHARACTER_PREFIX.length)) || 0 : seedFrom(person.id || person.username || person.name || "?");
  return (
    <span
      aria-hidden="true"
      className={`block flex-none overflow-hidden rounded-full shadow-[0_0_0_1px_var(--hair)] ${className}`}
      style={{ width: size, height: size }}
    >
      <Monogram seed={seed} initial={initialOf(person.name || person.username)} size={size} />
    </span>
  );
}
