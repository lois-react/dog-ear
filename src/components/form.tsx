"use client";

import { cleanUsername } from "@/lib/profile";

/** Name input, as in the prototype's sheets. */
export function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <>
      <label className="field-label" htmlFor="name">
        Name
      </label>
      <input
        id="name"
        className="field"
        type="text"
        autoComplete="name"
        maxLength={60}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="What friends call you"
      />
    </>
  );
}

/** Username input with a fixed @ in front (prototype .sinput). */
export function UsernameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <>
      <label className="field-label" htmlFor="username">
        Username
      </label>
      <div className="flex items-center gap-1 rounded-[14px] border border-line bg-card px-3.5">
        <span className="text-base text-muted" aria-hidden="true">
          @
        </span>
        <input
          id="username"
          className="w-full border-0 bg-transparent py-3 text-base outline-none"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(cleanUsername(e.target.value))}
          placeholder="yourname"
          aria-describedby="username-hint"
        />
      </div>
      <p id="username-hint" className="mt-1.5 text-xs text-muted">
        3 to 20 letters, numbers or underscores. Friends use this to find you.
      </p>
    </>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 text-[13px] font-medium text-alert">
      {message}
    </p>
  );
}
