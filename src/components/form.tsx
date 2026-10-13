"use client";

import { useState } from "react";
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

export const PASSWORD_MIN = 8;

/**
 * Password input with a Show/Hide button. With `rules`, it lists what a new
 * password needs and ticks each one off as you type.
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  rules = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
  rules?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const checks = [
    { ok: value.length >= PASSWORD_MIN, text: `At least ${PASSWORD_MIN} characters` },
    { ok: /[^0-9]/.test(value) && /[0-9]|[^A-Za-z0-9]/.test(value), text: "A mix of letters and numbers or symbols" },
  ];
  return (
    <>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center rounded-[14px] border border-line bg-card pr-1.5">
        <input
          id={id}
          className="w-full border-0 bg-transparent py-3 pl-3.5 text-base outline-none"
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={rules ? `${id}-rules` : undefined}
        />
        <button
          type="button"
          className="flex-none rounded-full px-3 py-2 text-[13px] font-semibold text-muted"
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      {rules && (
        <ul id={`${id}-rules`} className="mt-2 flex flex-col gap-1 text-xs" aria-live="polite">
          {checks.map((c) => (
            <li key={c.text} className={`flex items-center gap-1.5 ${c.ok ? "text-ink" : "text-muted"}`}>
              <span
                className={`grid h-4 w-4 place-items-center rounded-full ${c.ok ? "bg-ink text-inv" : "border border-line"}`}
                aria-hidden="true"
              >
                {c.ok && (
                  <svg
                    viewBox="0 0 24 24"
                    className="h-2.5 w-2.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12l5 5 9-10" />
                  </svg>
                )}
              </span>
              {c.text}
              <span className="sr-only">{c.ok ? "(done)" : "(not yet)"}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** True when a new password meets the rules shown in PasswordField. */
export function passwordOk(p: string) {
  return p.length >= PASSWORD_MIN && /[^0-9]/.test(p) && /[0-9]|[^A-Za-z0-9]/.test(p);
}
