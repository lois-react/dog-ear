"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser, supabaseEmailLinkSender } from "@/lib/supabase/client";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { Cover } from "@/components/cover";
import { FormError, PASSWORD_MIN, PasswordField, passwordOk } from "@/components/form";
import { IconLock } from "@/components/icons";
import { Logo } from "@/components/logo";
import { useUi } from "@/components/ui";
import { safeNext } from "@/lib/profile";
import { APP_NAME } from "@/config/app";

type Purpose = "signin" | "confirm" | "reset";
type Step = { kind: "email" } | { kind: "sent"; email: string; homeScreenApp: boolean; purpose: Purpose };

const SENT_TEXT: Record<Purpose, { what: string; then: string }> = {
  signin: { what: "a sign-in link", then: "sign in" },
  confirm: { what: "a confirmation link", then: "finish creating your account" },
  reset: { what: "a password reset link", then: "choose a new password" },
};
type Mode = "signin" | "signup";

/**
 * Sign in or sign up in one place: email and password, an emailed link, or Google.
 * The prototype has no sign-in screen, so this one is built only from its
 * parts: the dark hero card, real covers, the locked-note chip, fields and buttons.
 */
export default function SignInPage() {
  const supabase = supabaseBrowser();
  const { toast } = useUi();
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<Mode>("signin");
  const [busy, setBusy] = useState(false);
  const googleOn = useGoogleEnabled();
  const beta = useBetaStatus();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const redirectTo = () => `${window.location.origin}/auth/callback`;

  async function send(address: string) {
    setBusy(true);
    setError(null);
    const { error } = await supabaseEmailLinkSender().auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: redirectTo(), shouldCreateUser: true, data: { invite_code: cleanCode(code) } },
    });
    setBusy(false);
    if (error) {
      setError(
        isBetaRefusal(error.message)
          ? mode === "signup"
            ? "That invite code isn't valid or has been used. Check it, or ask a friend for another."
            : "There's no account with this email yet. Choose Create account and use an invite code from a friend."
          : error.status === 429
            ? "Too many sign-in emails were sent. Wait a few minutes and try again."
            : "Couldn't send the email. Check the address and try again.",
      );
      return false;
    }
    return true;
  }

  /** While the beta is on, check the invite code before trying to sign up. */
  async function codeProblem() {
    if (!beta) return null;
    const c = cleanCode(code);
    if (c.length !== 8) return `Enter your 8-character invite code. Ask a friend on ${APP_NAME} for one.`;
    const { data } = await supabase.rpc("check_invite_code", { p_code: c });
    return data ? null : "That invite code isn't valid or has been used. Check it, or ask a friend for another.";
  }

  async function withPassword(e: React.FormEvent) {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(clean)) return setError("Enter your email address.");
    if (mode === "signin" && !password) return setError("Enter your password.");
    if (mode === "signup" && !passwordOk(password)) return setError(`Passwords need at least ${PASSWORD_MIN} characters, mixing letters with numbers or symbols.`);
    setBusy(true);
    setError(null);
    if (mode === "signup") {
      const problem = await codeProblem();
      if (problem) {
        setBusy(false);
        return setError(problem);
      }
    }

    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email: clean, password });
      if (!error) return window.location.replace("/");
      setBusy(false);
      return setError(
        error.code === "email_not_confirmed"
          ? "Confirm your email first: tap the link we sent you."
          : error.code === "invalid_credentials"
            ? "Wrong email or password. New here? Choose Create account."
            : "Couldn't sign in. Try again in a moment.",
      );
    }

    const { data, error } = await supabase.auth.signUp({
      email: clean,
      password,
      options: { emailRedirectTo: redirectTo(), data: { invite_code: cleanCode(code) } },
    });
    if (!error && data.session) return window.location.replace("/");
    setBusy(false);
    if (error) {
      return setError(
        error.code === "user_already_exists"
          ? "There's already an account with this email. Choose Sign in, or use Email me a sign-in link instead if you never set a password."
          : error.code === "weak_password"
            ? "Pick a longer or less common password."
            : isBetaRefusal(error.message)
              ? "That invite code isn't valid or has been used. Check it, or ask a friend for another."
              : error.status === 429
              ? "Too many attempts. Wait a few minutes and try again."
              : "Couldn't create your account. Try again in a moment.",
      );
    }
    // With "Confirm email" on, Supabase answers an existing address with a
    // look-alike success (no identities) and sends nothing.
    if (data.user && data.user.identities?.length === 0) {
      return setError(
        "There's already an account with this email. Choose Sign in, or use Email me a sign-in link instead if you never set a password.",
      );
    }
    // Supabase is set to confirm new emails first.
    setStep({ kind: "sent", email: clean, homeScreenApp: false, purpose: "confirm" });
  }

  async function sendLink() {
    const clean = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(clean)) return setError("Enter your email address.");
    if (mode === "signup") {
      const problem = await codeProblem();
      if (problem) return setError(problem);
    }
    if (!(await send(clean))) return;
    // Opened from the home screen? On iPhone the emailed link opens in Safari instead.
    const homeScreenApp = window.matchMedia("(display-mode: standalone)").matches;
    setStep({ kind: "sent", email: clean, homeScreenApp, purpose: "signin" });
  }

  async function forgotPassword() {
    const clean = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(clean)) return setError("Enter your email above, then tap Forgot password.");
    setBusy(true);
    setError(null);
    // The link lands on /auth/callback, which sees it's a reset and opens /reset-password.
    const { error } = await supabaseEmailLinkSender().auth.resetPasswordForEmail(clean, { redirectTo: redirectTo() });
    setBusy(false);
    if (error) {
      return setError(
        error.status === 429
          ? "Too many emails were sent. Wait a few minutes and try again."
          : "Couldn't send the reset email. Try again in a moment.",
      );
    }
    const homeScreenApp = window.matchMedia("(display-mode: standalone)").matches;
    setStep({ kind: "sent", email: clean, homeScreenApp, purpose: "reset" });
  }

  async function google() {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) setError("Google sign-in isn't switched on yet. Use your email for now.");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[460px] flex-col px-5 pt-5 pb-8">
      <Logo height={24} />
      <Hero />

      {step.kind === "email" ? (
        <>
          <h1 className="mt-6 text-[28px] leading-[1.1] tracking-[-0.025em]">Read with friends, without spoilers.</h1>
          <p className="mt-1.5 text-[13px] text-muted">
            Track your books, save the lines you love, and see friends&apos; notes as you reach their page.
          </p>
          <Link href="/demo" className="pill mt-3 inline-flex self-start">
            Look around first
          </Link>

          <Suspense fallback={null}>
            <LinkError />
            <RememberNext />
            <InviteFromLink onCode={setCode} onSignup={() => setMode("signup")} />
          </Suspense>

          <div className="mt-5 flex rounded-full bg-soft p-1" role="tablist" aria-label="Sign in or create account">
            {(
              [
                ["signin", "Sign in"],
                ["signup", "Create account"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`flex-1 rounded-full px-1.5 py-[9px] text-[13px] font-medium ${mode === m ? "bg-card text-ink shadow-seg" : "text-muted"}`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={withPassword} noValidate>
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
            <PasswordField
              id="password"
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              placeholder={mode === "signin" ? "Your password" : "Choose a password"}
              rules={mode === "signup"}
            />
            {mode === "signup" && beta && (
              <>
                <label className="field-label" htmlFor="invite-code">
                  Invite code
                </label>
                <input
                  id="invite-code"
                  className="field font-semibold tracking-[0.12em] uppercase"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={12}
                  placeholder="8 letters and numbers"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
                <p className="mt-1.5 text-xs text-muted">{APP_NAME} is invite-only for now. Ask a friend who&apos;s on it for a code.</p>
              </>
            )}
            {mode === "signin" && (
              <div className="text-right">
                <button type="button" className="linkbtn pt-2 pb-0 text-[13px] text-muted" disabled={busy} onClick={forgotPassword}>
                  Forgot password?
                </button>
              </div>
            )}
            <FormError message={error} />
            <button type="submit" className="btn mt-4" disabled={busy}>
              {busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"}
            </button>
            {mode === "signup" && (
              <p className="mt-2.5 text-center text-xs text-muted">
                By creating an account you agree to the{" "}
                <Link href="/terms" className="underline">
                  Terms
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="underline">
                  Privacy Policy
                </Link>
                .
              </p>
            )}
          </form>

          <div className="mt-1 text-center">
            <button type="button" className="linkbtn text-muted" disabled={busy} onClick={sendLink}>
              Email me a sign-in link instead
            </button>
          </div>

          {googleOn && (
            <>
              <div className="mb-4 mt-1 flex items-center gap-3 text-xs text-muted">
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
            </>
          )}
        </>
      ) : (
        <>
          <h1 className="mt-6 text-[28px] leading-[1.1] tracking-[-0.025em]">Check your email</h1>
          <p className="mt-1.5 text-[13px] text-muted">
            We sent {SENT_TEXT[step.purpose].what} to <b className="font-semibold text-ink">{step.email}</b>. Open the email
            and tap the link to {SENT_TEXT[step.purpose].then}. It can take a minute to arrive, so check your spam folder too.
          </p>
          {step.homeScreenApp && (
            <p className="mt-3 rounded-2xl bg-card px-4 py-3 text-[13px] text-muted">
              On iPhone, the link opens {APP_NAME} in Safari rather than this home screen app. Signing in there works the same.
            </p>
          )}

          <FormError message={error} />
          {step.purpose === "signin" && (
            <button type="button" className="btn mt-5" disabled={busy} onClick={async () => (await send(step.email)) && toast("Sent again")}>
              {busy ? "Sending…" : "Send the link again"}
            </button>
          )}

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

/** Keeps ?next= (e.g. a friend's invite link) so we can go there after signing in. */
function RememberNext() {
  const next = safeNext(useSearchParams().get("next"));
  useEffect(() => {
    if (next) {
      try {
        localStorage.setItem("dogear-next", next);
      } catch {}
    }
  }, [next]);
  return null;
}

/** Shown when an emailed link failed (the callback sends people back with ?error). */
function LinkError() {
  const failed = useSearchParams().get("error");
  if (!failed) return null;
  if (failed === "invite")
    return (
      <FormError message={`${APP_NAME} is invite-only for now. Choose Create account, enter your email and an invite code from a friend. Once you're in, Continue with Google works too.`} />
    );
  return (
    <FormError message="That sign-in link didn't work. Each link works once and expires after an hour. Send yourself a new one below." />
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

/**
 * Shows "Continue with Google" only once Google sign-in is switched on in
 * Supabase (Authentication > Sign In / Providers). Until then the button would
 * lead to a bare error page, so it stays hidden.
 */
function useGoogleEnabled() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } })
      .then((r) => r.json())
      .then((s) => setOn(s?.external?.google === true))
      .catch(() => {});
  }, []);
  return on;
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

const cleanCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
const isBetaRefusal = (message: string) => /invite-only/i.test(message);

/** A friend's invite link (/signin?code=...) fills in the code and opens Create account. */
function InviteFromLink({ onCode, onSignup }: { onCode: (c: string) => void; onSignup: () => void }) {
  const code = useSearchParams().get("code");
  useEffect(() => {
    if (!code) return;
    onCode(cleanCode(code).slice(0, 8));
    onSignup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  return null;
}

/** Whether sign-up needs an invite code right now. */
function useBetaStatus() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    supabaseBrowser()
      .rpc("beta_status")
      .then(({ data }) => setOn(data === true));
  }, []);
  return on;
}
