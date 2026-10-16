"use client";

import { useState } from "react";
import { Card } from "./bits";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { APP_NAME } from "@/config/app";

/** Admin: try a reading nudge on yourself, to see what people get. */
export function NudgeCard() {
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("admin_nudge_me");
    setBusy(false);
    if (error)
      return toast(
        /admin_nudge_me/.test(error.message)
          ? "Run app-nudges.sql in Supabase first."
          : "Couldn't send one. Try again.",
      );
    toast(
      data
        ? "Sent. Look in your bell."
        : "Nothing to nudge you about right now (or you've had each one this month).",
    );
  }

  return (
    <Card className="mt-3">
      <div className="text-sm font-semibold">Reading nudges</div>
      <p className="mt-1 text-xs leading-[1.5] text-muted">
        Every evening at 6pm Lagos time, {APP_NAME} sends some people one short
        note about their own reading: a friend&apos;s note just ahead, a streak
        about to end, a few pages left, their month in books. Never more than 3
        a week, and anyone can turn them off in Settings.
      </p>
      <button
        type="button"
        className="pill mt-3"
        disabled={busy}
        onClick={send}
      >
        {busy ? "Sending…" : "Send me one now"}
      </button>
    </Card>
  );
}
