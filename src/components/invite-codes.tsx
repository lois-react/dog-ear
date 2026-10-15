"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card } from "./bits";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { APP_NAME, shareOrigin } from "@/config/app";

type Code = { code: string; used: boolean; used_by_name: string | null };

/** You tab, while the beta is invite-only: your 5 codes to share. */
export function InviteCodesCard() {
  const { toast } = useUi();
  const [codes, setCodes] = useState<Code[] | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = supabaseBrowser();
      const { data: on } = await supabase.rpc("beta_status");
      if (on !== true) return setCodes([]);
      const { data } = await supabase.rpc("my_invite_codes");
      setCodes((data as Code[]) ?? []);
    })();
  }, []);

  if (!codes?.length) return null;
  const left = codes.filter((c) => !c.used).length;

  async function share(code: string) {
    const url = `${shareOrigin()}/signin?code=${code}`;
    const text = `Join me on ${APP_NAME}, where friends read together without spoilers. My invite code: ${code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${APP_NAME} invite`, text, url });
      } catch {}
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast("Invite copied");
    } catch {
      toast(url);
    }
  }

  return (
    <Card className="mt-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs text-muted">Invite codes</span>
        <span className="text-xs text-muted">{left} left</span>
      </div>
      <p className="mt-1 text-[13px] text-muted">{APP_NAME} is invite-only for now. Each code lets one friend sign up.</p>
      <div className="mt-2.5 flex flex-col gap-2">
        {codes.map((c) => (
          <div key={c.code} className="flex items-center gap-3 rounded-2xl border border-hair bg-card px-3.5 py-2.5">
            <span className={`flex-1 font-semibold tracking-[0.12em] ${c.used ? "text-muted line-through" : ""}`}>{c.code}</span>
            {c.used ? (
              <span className="text-xs text-muted">{c.used_by_name ? `Used by ${c.used_by_name}` : "Used"}</span>
            ) : (
              <button type="button" className="pill" onClick={() => share(c.code)}>
                Share
              </button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Settings, for Lois only: switch the invite-only beta on or off. */
export function BetaSwitchCard() {
  const { toast } = useUi();
  const [state, setState] = useState<{ admin: boolean; on: boolean } | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = supabaseBrowser();
      const [{ data: admin }, { data: on }] = await Promise.all([supabase.rpc("am_admin"), supabase.rpc("beta_status")]);
      setState({ admin: admin === true, on: on === true });
    })();
  }, []);

  if (!state?.admin) return null;

  async function toggle() {
    const next = !state!.on;
    const { error } = await supabaseBrowser().rpc("set_invite_only", { p_on: next });
    if (error) return toast("Couldn't change that. Try again.");
    setState({ admin: true, on: next });
    toast(next ? "Invite-only is on" : "Anyone can sign up now");
  }

  return (
    <Card className="mt-3">
      <div className="text-xs text-muted">Only you can see this</div>
      <Link href="/you/admin" className="mt-2.5 flex items-center gap-3 border-b border-line pb-3">
        <span className="flex-1">
          <span className="block text-sm font-semibold">Admin</span>
          <span className="block text-xs text-muted">Sign-ups, activity, and reports to review</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-[18px] w-[18px] flex-none text-muted"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 5l7 7-7 7" />
        </svg>
      </Link>
      <button
        type="button"
        role="switch"
        aria-checked={state.on}
        onClick={toggle}
        className="mt-2.5 flex w-full items-center gap-3 text-left"
      >
        <span className="flex-1">
          <span className="block text-sm font-semibold">Invite-only beta</span>
          <span className="block text-xs text-muted">
            {state.on ? "New people need an invite code to sign up." : "Anyone can sign up. Turn on to require invite codes again."}
          </span>
        </span>
        <span className={`relative h-[30px] w-[50px] flex-none rounded-full transition-colors ${state.on ? "bg-ink" : "bg-soft"}`}>
          <span
            className={`absolute top-[3px] h-6 w-6 rounded-full bg-card shadow-seg transition-[left] ${state.on ? "left-[23px]" : "left-[3px]"}`}
          />
        </span>
      </button>
    </Card>
  );
}
