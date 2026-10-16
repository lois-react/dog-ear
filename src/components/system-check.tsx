"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "./bits";
import { useProfile } from "./profile-provider";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { listEbooks } from "@/lib/ebooks";
import { APP_URL } from "@/config/app";

type Check = { label: string; ok: boolean | null; detail: string };

/**
 * Admin: checks this device and the live database are set up for every
 * feature, so problems show up as a clear list instead of a guess.
 */
export function SystemCheck() {
  const { profile } = useProfile();
  const { toast } = useUi();
  const [checks, setChecks] = useState<Check[] | null>(null);

  const run = useCallback(async () => {
    if (!profile) return;
    setChecks(null);
    const supabase = supabaseBrowser();
    const out: Check[] = [];
    const host = window.location.host;
    const wanted = new URL(APP_URL).host;
    out.push({
      label: "Web address",
      ok: host === wanted || /^(localhost|127\.0\.0\.1)/.test(host),
      detail:
        host === wanted
          ? host
          : `You're on ${host}. Open ${wanted} and add that to your home screen.`,
    });
    const standalone =
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true;
    out.push({
      label: "Opened from",
      ok: null,
      detail: standalone ? "Home screen app" : "Browser (Safari or Chrome)",
    });
    const sha = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA;
    out.push({
      label: "App version",
      ok: null,
      detail: sha ? sha.slice(0, 7) : "local build",
    });

    const col = async (table: string, cols: string) => {
      const { error } = await supabase.from(table).select(cols).limit(1);
      return error ? error.message : null;
    };
    const p1 = await col("reading_places", "cfi");
    out.push({
      label: "Database: reader Phase 1",
      ok: !p1,
      detail: p1
        ? "Not set up yet. Run reader-phase-1.sql in Supabase."
        : "Your place in ebooks syncs between devices",
    });
    const p2 =
      (await col("notes", "cfi, shared, tab, mark, ink")) ??
      (await col("profiles", "handwriting"));
    out.push({
      label: "Database: reader Phase 2",
      ok: !p2,
      detail: p2
        ? "Not set up yet. Run reader-phase-2.sql in Supabase."
        : "Highlights, margin notes, Pencil ink and handwriting can save",
    });
    const p3 = await col("dog_ears", "cfi");
    out.push({
      label: "Database: reader Phase 3",
      ok: !p3,
      detail: p3
        ? "Not set up yet. Run reader-phase-3.sql in Supabase."
        : "Dog-eared pages can save",
    });
    const chat = await col("buddy_messages", "text");
    const views = chat ?? (await col("buddy_messages", "chapter"));
    out.push({
      label: "Database: chat and by chapter",
      ok: !views,
      detail: chat
        ? "Not set up yet. Run buddy-chat.sql, then conversations.sql, in Supabase."
        : views
          ? "Almost: run conversations.sql in Supabase."
          : "Clubs and buddy reads can be read as a chat or by chapter",
    });
    const saved = await col("ebook_files", "book_id");
    out.push({
      label: "Database: ebooks saved to accounts",
      ok: !saved,
      detail: saved
        ? "Not set up yet. Run ebook-files.sql in Supabase."
        : "Up to 3 ebooks per person follow them to any device",
    });
    const nudges = await col("activity", "nudge");
    out.push({
      label: "Database: reading nudges from the app",
      ok: !nudges,
      detail: nudges
        ? "Not set up yet. Run app-nudges.sql in Supabase."
        : "Up to 3 a week per person, sent at 6pm Lagos time",
    });
    const social = await col("buddy_message_likes", "message_id");
    out.push({
      label: "Database: likes, comments and alerts for reading together",
      ok: !social,
      detail: social
        ? "Not set up yet. Run together-social.sql in Supabase."
        : "Buddy reads have likes and comments; clubs and buddy reads ring the bell",
    });
    const roles = await col("club_members", "role");
    const clubSocial = roles ?? (await col("club_post_likes", "post_id"));
    out.push({
      label: "Database: club admins and announcements",
      ok: !clubSocial,
      detail: roles
        ? "Not set up yet. Run club-roles.sql in Supabase."
        : clubSocial
          ? "Almost: run club-roles-catchup.sql in Supabase (likes and comments)."
          : "Clubs have admins, moderators, announcements, likes and comments",
    });
    if (!p2) {
      const { data, error } = await supabase.rpc("book_notes", {
        p_book: "00000000-0000-0000-0000-000000000000",
      });
      out.push({
        label: "Database: notes with places",
        ok: !error,
        detail: error
          ? `book_notes failed: ${error.message}`
          : `Working (${(data as unknown[]).length} test rows)`,
      });
    }

    try {
      const files = await listEbooks(profile.id);
      out.push({
        label: "Ebooks on this device",
        ok: files.length > 0 ? true : null,
        detail: `${files.length} saved here`,
      });
    } catch (e) {
      out.push({
        label: "Ebooks on this device",
        ok: false,
        detail: `Storage isn't working: ${(e as Error).message}`,
      });
    }
    try {
      const persisted = await navigator.storage?.persisted?.();
      out.push({
        label: "Files kept when space runs low",
        ok: persisted ? true : null,
        detail: persisted
          ? "Yes"
          : "Not guaranteed (normal in Safari until you add to the home screen)",
      });
    } catch {}
    const fonts = await fetch("/reader/fonts.css")
      .then((r) => r.ok)
      .catch(() => false);
    out.push({
      label: "Book and handwriting fonts",
      ok: fonts,
      detail: fonts ? "Loading" : "Can't load /reader/fonts.css",
    });
    out.push({
      label: "Offline helper",
      ok: !!navigator.serviceWorker?.controller,
      detail: navigator.serviceWorker?.controller
        ? "Running"
        : "Not running yet (reload once)",
    });
    setChecks(out);
  }, [profile]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- running the checks when the page opens
    run();
  }, [run]);

  async function copy() {
    const text = (checks ?? [])
      .map(
        (c) =>
          `${c.ok === true ? "OK" : c.ok === false ? "PROBLEM" : "INFO"} - ${c.label}: ${c.detail}`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied. Paste it to Claude.");
    } catch {
      toast("Couldn't copy. Take a screenshot instead.");
    }
  }

  return (
    <Card className="mt-4">
      <div className="flex items-center gap-2">
        <div className="flex-1 text-sm font-semibold">System check</div>
        <button type="button" className="pill" onClick={run}>
          Run again
        </button>
        <button
          type="button"
          className="pill"
          onClick={copy}
          disabled={!checks}
        >
          Copy
        </button>
      </div>
      {!checks && <p className="mt-2 text-[13px] text-muted">Checking…</p>}
      <ul className="mt-2 flex flex-col">
        {checks?.map((c) => (
          <li
            key={c.label}
            className="flex gap-2.5 border-b border-line py-2 last:border-0"
          >
            <span
              aria-label={
                c.ok === true ? "Working" : c.ok === false ? "Problem" : "Info"
              }
              className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-bold text-white ${c.ok === true ? "bg-[#2E9A57]" : c.ok === false ? "bg-alert" : "bg-muted"}`}
            >
              {c.ok === true ? "✓" : c.ok === false ? "!" : "i"}
            </span>
            <span className="min-w-0">
              <b className="block text-[13px] font-semibold">{c.label}</b>
              <span className="block text-xs text-muted">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
