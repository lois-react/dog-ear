"use client";

import { useEffect, useState } from "react";
import { Card, Section } from "@/components/bits";
import { PasswordField, PASSWORD_MIN } from "@/components/form";
import { useUi } from "@/components/ui";
import { createDemo, demoStatus, removeDemo } from "@/lib/demo";

/**
 * Admin only: makes (or removes) the "Lulu" demo account, a full account with
 * real books, friends, notes, a club and a streak, for screenshots and showing
 * people around. Sign in as Lulu in another browser or a private window.
 */
export function DemoCard() {
  const { toast } = useUi();
  const [status, setStatus] = useState<{ email: string; username: string } | null | "missing" | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    demoStatus().then(setStatus);
  }, []);

  async function make() {
    setBusy("Finding the books…");
    const r = await createDemo(password, (done, total) => setBusy(done < total ? `Finding the books… ${done} of ${total}` : "Setting up Lulu…"));
    setBusy(null);
    if (r.error) return toast(r.error);
    setPassword("");
    setStatus(await demoStatus());
    toast(r.covers === r.total ? "Lulu's demo account is ready" : `Ready: ${r.covers} of ${r.total} books found with covers`);
  }

  async function remove() {
    setBusy("Removing…");
    const err = await removeDemo();
    setBusy(null);
    if (err) return toast(err);
    setStatus(null);
    toast("Demo account removed");
  }

  return (
    <>
      <Section title="Demo account" note={status && status !== "missing" ? "ready" : undefined} />
      <Card>
        <p className="text-sm">
          A full account called <b className="font-semibold">Lulu</b> to show people around or take screenshots: real books and covers, four friends,
          notes with some locked by the spoiler rule, likes and replies, a book club, a buddy read, a reading streak and a busy bell.
        </p>
        {status === "missing" ? (
          <p className="mt-3 text-xs text-muted">The database needs the demo account step first (demo-account.sql in Supabase).</p>
        ) : status ? (
          <>
            <div className="mt-3 rounded-2xl bg-soft px-3.5 py-2.5 text-sm">
              Sign in with <b className="font-semibold break-all">{status.email}</b> and the password you chose. Use another browser or a private
              window so you stay signed in here.
            </div>
            <p className="mt-2 text-xs text-muted">Making it again moves every date up to today (the streak, the bell) and sets a new password.</p>
          </>
        ) : null}
        {status !== "missing" && status !== undefined && (
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) make();
            }}
          >
            <PasswordField id="demo-password" label="Password for Lulu" value={password} onChange={setPassword} autoComplete="new-password" />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="submit" className="btn w-auto px-5 py-2.5" disabled={!!busy || password.length < PASSWORD_MIN}>
                {status ? "Make it again" : "Make the demo account"}
              </button>
              {status && (
                <button type="button" className="pill" disabled={!!busy} onClick={remove}>
                  Remove it
                </button>
              )}
            </div>
            {busy && (
              <p className="mt-2 text-xs text-muted" aria-live="polite">
                {busy}
              </p>
            )}
          </form>
        )}
      </Card>
    </>
  );
}
