/* eslint-disable @next/next/no-img-element */

type Person = { id?: string; name?: string | null; username?: string | null; avatar_url?: string | null };

// Friends' initials sit on warm neutrals from the prototype; yours is ink on cream.
const TONES = [
  { bg: "#D8CBB2", fg: "#111" },
  { bg: "#6E675C", fg: "#FFFDF9" },
  { bg: "#B9AE9A", fg: "#111" },
  { bg: "#F6F1E7", fg: "#111" },
];
function tone(id = "") {
  let x = 0;
  for (const c of id) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[x % TONES.length];
}

/**
 * A round profile picture, or the person's initial when they have no photo
 * (prototype .av). Your own initial is ink on cream, like the prototype.
 */
export function Avatar({
  person,
  size = 36,
  className = "",
  friend = false,
}: {
  person: Person;
  size?: number;
  className?: string;
  /** Use a friend's warm tone instead of your own ink. */
  friend?: boolean;
}) {
  const initial = (person.name || person.username || "?").trim().charAt(0).toUpperCase();
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) };

  if (person.avatar_url) {
    return (
      <img
        src={person.avatar_url}
        alt=""
        width={size}
        height={size}
        className={`flex-none rounded-full object-cover shadow-[0_0_0_1px_var(--hair)] ${className}`}
        style={style}
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-full leading-none font-semibold shadow-[0_0_0_1px_var(--hair)] ${friend ? "" : "bg-ink text-inv"} ${className}`}
      style={friend ? { ...style, background: tone(person.id).bg, color: tone(person.id).fg } : style}
    >
      {initial}
    </span>
  );
}
