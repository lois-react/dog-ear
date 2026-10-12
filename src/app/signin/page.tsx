"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Cover } from "@/components/cover";
import { FormError } from "@/components/form";
import { IconLock } from "@/components/icons";

type Step = { kind: "email" } | { kind: "code"; email: string };

/**
 * Sign in or sign up in one place: email (magic link or 6-digit code) or Google.
 * The prototype has no sign-in screen, so this one is built only from its
 * parts: the dark hero card, real covers, the locked-note chip, fields and buttons.
 */
export default function SignInPage() {
  const supabase = supabaseBrowser();
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectTo = () => `${window.location.origin}/auth/callback`;

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(clean)) return setError("Enter your email address.");
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: clean,
      options: { emailRedirectTo: redirectTo(), shouldCreateUser: true },
    });
    setBusy(false);
    if (error) {
      return setError(
        error.status === 429
          ? "Too many emails sent. Wait a minute and try again."
          : "Couldn't send the email. Check the address and try again.",
      );
    }
    setCode("");
    setStep({ kind: "code", email: clean });
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (step.kind !== "code") return;
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code from the email.");
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: step.email, token: code, type: "email" });
    if (error) {
      setBusy(false);
      return setError("That code didn't work. Check it, or send a new one.");
    }
    window.location.replace("/");
  }

  async function google() {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) setError("Google sign-in isn't switched on yet. Use your email for now.");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[460px] flex-col px-5 pt-5 pb-8">
      <div className="text-[15px] font-semibold tracking-[-0.01em]">Dog-ear</div>
      <Hero />

      {step.kind === "email" ? (
        <>
          <h1 className="mt-6 text-[28px] leading-[1.1] tracking-[-0.025em]">Read with friends, without spoilers.</h1>
          <p className="mt-1.5 text-[13px] text-muted">
            Track your books, save the lines you love, and see friends&apos; notes as you reach their page.
          </p>

          <Suspense fallback={null}>
            <LinkError />
          </Suspense>

          <form onSubmit={sendLink} noValidate>
            <label className="field-label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              className="field"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <FormError message={error} />
            <button type="submit" className="btn mt-4" disabled={busy}>
              {busy ? "Sending…" : "Email me a sign-in link"}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>

          <button
            type="button"
            onClick={google}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-hair bg-card p-[15px] text-[15px] font-semibold shadow-card"
          >
            <GoogleMark />
            Continue with Google
          </button>

          <p className="mt-4 text-center text-xs text-muted">New here? Either button creates your account.</p>
        </>
      ) : (
        <>
          <h1 className="mt-6 text-[28px] leading-[1.1] tracking-[-0.025em]">Check your email</h1>
          <p className="mt-1.5 text-[13px] text-muted">
            We sent a sign-in link to <b className="font-semibold text-ink">{step.email}</b>. Tap it on this phone, or type the
            6-digit code from the email here.
          </p>

          <form onSubmit={verify} noValidate>
            <label className="field-label" htmlFor="code">
              Code
            </label>
            <input
              id="code"
              className="field text-center text-2xl font-bold tracking-[0.3em]"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            <FormError message={error} />
            <button type="submit" className="btn mt-4" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="mt-2 text-center">
            <button
              type="button"
              className="linkbtn text-muted"
              onClick={() => {
                setError(null);
                setStep({ kind: "email" });
              }}
            >
              Use a different email
            </button>
          </div>
        </>
      )}
    </main>
  );
}

/** Shown when an emailed link failed (the callback sends people back with ?error). */
function LinkError() {
  const failed = useSearchParams().get("error");
  if (!failed) return null;
  return (
    <FormError message="That sign-in link didn't work. It may have expired, or been opened in a different browser. Try again below." />
  );
}

const HERO_COVERS = [
  { title: "Jane Eyre", cover_url: "/covers/jane-eyre.jpg" },
  { title: "Pride and Prejudice", cover_url: "/covers/pride-and-prejudice.jpg" },
  { title: "Frankenstein", cover_url: "/covers/frankenstein.jpg" },
];

/** The prototype's dark hero card: blurred cover glow, fanned covers, a locked note. */
function Hero() {
  return (
    <div className="relative mt-4 flex min-h-[220px] flex-col overflow-hidden rounded-[26px] bg-[#111] p-5 text-white">
      <div
        aria-hidden="true"
        className="absolute -inset-[30px] scale-[1.15] bg-cover bg-center blur-[26px] saturate-[1.35]"
        style={{ backgroundImage: "url(/covers/frankenstein.jpg)" }}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(160deg,rgba(0,0,0,.15),rgba(0,0,0,.62))]" />

      <div className="absolute top-[18px] right-[18px] h-[140px] w-24" aria-hidden="true">
        {HERO_COVERS.map((b, i) => (
          <Cover
            key={b.title}
            book={b}
            className="absolute! top-0 right-0 w-[86px]"
            style={{
              transform: ["rotate(9deg) translate(14px,6px)", "rotate(4deg) translate(6px,2px)", "none"][i],
              opacity: [0.55, 0.8, 1][i],
              boxShadow: i === 2 ? "0 18px 30px -14px rgba(0,0,0,.7)" : undefined,
            }}
          />
        ))}
      </div>

      <div className="relative z-1 flex flex-1 flex-col">
        <span className="text-xs opacity-65">Read together</span>
        <h2 className="mt-0.5 max-w-[58%] text-[21px] leading-[1.15]">Friends&apos; notes stay locked until you reach their page.</h2>
        <span className="mt-auto inline-flex items-center gap-2 self-start rounded-full bg-white px-4 py-2.5 text-[13px] font-medium text-[#111] shadow-[0_10px_20px_-10px_rgba(0,0,0,.5)]">
          <IconLock className="h-3.5 w-3.5" />
          Reach p. 198 to read
        </span>
      </div>
    </div>
  );
}

/** Google's "G" mark, required on Google sign-in buttons. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
