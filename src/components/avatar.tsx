/* eslint-disable @next/next/no-img-element */

type Person = { name?: string | null; username?: string | null; avatar_url?: string | null };

/**
 * A round profile picture, or the person's initial when they have no photo
 * (prototype .av). Your own initial is ink on cream, like the prototype.
 */
export function Avatar({ person, size = 36, className = "" }: { person: Person; size?: number; className?: string }) {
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
      className={`grid flex-none place-items-center rounded-full bg-ink leading-none font-semibold text-inv shadow-[0_0_0_1px_var(--hair)] ${className}`}
      style={style}
    >
      {initial}
    </span>
  );
}
