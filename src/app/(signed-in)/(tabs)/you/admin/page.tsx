"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, Empty, Section } from "@/components/bits";
import { TogetherHeader } from "@/components/together-bits";
import { useUi } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { ago } from "@/lib/notes";
import { APP_NAME } from "@/config/app";
import { SystemCheck } from "@/components/system-check";
import { DemoCard } from "@/components/demo-card";
import { StorageMeter } from "@/components/storage-meter";
import { NudgeCard } from "@/components/nudge-card";

type Overview = {
  people: number;
  joined_week: number;
  active_week: number;
  books_on_shelves: number;
  notes: number;
  notes_week: number;
  friendships: number;
  clubs: number;
  buddy_reads: number;
  open_reports: number;
  codes_used: number;
  invite_only: boolean;
};
type Signup = {
  name: string;
  username: string | null;
  joined: string;
  invited_by: string | null;
  books: number;
};
type Report = {
  id: string;
  reason: string;
  details: string | null;
  reported_at: string;
  reporter: string;
  author: string | null;
  kind: "note" | "reply";
  content: string | null;
  book: string | null;
  reports: number;
};

const REASON: Record<string, string> = {
  spoiler: "Spoiler",
  mean: "Mean or hateful",
  spam: "Spam",
  other: "Something else",
};

/** For Lois only: how the app is doing, who joined, and reports to review. */
export default function AdminPage() {
  const { toast } = useUi();
  const [denied, setDenied] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [signups, setSignups] = useState<Signup[]>([]);
  const [reports, setReports] = useState<Report[]>([]);

  const load = useCallback(async () => {
    const supabase = supabaseBrowser();
    const [o, s, r] = await Promise.all([
      supabase.rpc("admin_overview"),
      supabase.rpc("admin_signups"),
      supabase.rpc("admin_reports"),
    ]);
    if (o.error) return setDenied(true);
    setOverview(o.data as Overview);
    setSignups((s.data as Signup[]) ?? []);
    setReports((r.data as Report[]) ?? []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the server
    load();
  }, [load]);

  async function resolve(r: Report, remove: boolean) {
    const { error } = await supabaseBrowser().rpc("admin_resolve_report", {
      p_report: r.id,
      p_remove: remove,
    });
    if (error) return toast("Couldn't do that. Try again.");
    toast(remove ? `Removed the ${r.kind}` : "Report dismissed");
    load();
  }

  if (denied)
    return (
      <>
        <TogetherHeader kicker="You" title="Admin" />
        <Empty className="mt-6">
          This page is only for {APP_NAME}&apos;s admin.
        </Empty>
      </>
    );
  // Show the page straight away; the numbers fill in when they arrive.
  if (!overview)
    return (
      <>
        <TogetherHeader kicker="Only you can see this" title="Admin" />
        <SystemCheck />
        <div className="mt-4 grid grid-cols-2 gap-2.5" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              className="h-[74px] animate-pulse rounded-[18px] bg-soft"
            />
          ))}
        </div>
      </>
    );

  const project = SUPABASE_URL.match(
    /^https:\/\/([a-z0-9]+)\.supabase\.co/,
  )?.[1];
  const stats: [string, number, string?][] = [
    ["People", overview.people, `${overview.joined_week} joined this week`],
    ["Active this week", overview.active_week, "read, noted or updated a book"],
    ["Notes", overview.notes, `${overview.notes_week} this week`],
    ["Books on shelves", overview.books_on_shelves],
    ["Friendships", overview.friendships],
    [
      "Clubs · buddy reads",
      overview.clubs + overview.buddy_reads,
      `${overview.clubs} clubs, ${overview.buddy_reads} buddy reads`,
    ],
  ];

  return (
    <>
      <TogetherHeader kicker="Only you can see this" title="Admin" />

      <SystemCheck />

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {stats.map(([label, n, sub]) => (
          <div
            key={label}
            className="rounded-[18px] border border-hair bg-card px-3.5 py-3 shadow-card"
          >
            <div className="text-[11px] text-muted">{label}</div>
            <div className="mt-0.5 text-xl font-bold tracking-[-0.02em]">
              {n.toLocaleString()}
            </div>
            {sub && (
              <div className="text-[11px] leading-tight text-muted">{sub}</div>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-xs text-muted">
        Invite-only is {overview.invite_only ? "on" : "off"} ·{" "}
        {overview.codes_used} invite{" "}
        {overview.codes_used === 1 ? "code" : "codes"} used
      </p>

      <Section
        title="Reports"
        note={reports.length ? `${reports.length} to review` : "all clear"}
      />
      {!reports.length && (
        <Empty>
          No reports waiting. When someone reports a note or reply, it shows up
          here.
        </Empty>
      )}
      <div className="flex flex-col gap-2.5">
        {reports.map((r) => (
          <Card key={r.id}>
            <div className="flex items-baseline justify-between gap-2">
              <b className="text-sm font-semibold">
                {REASON[r.reason] ?? r.reason}
              </b>
              <span className="text-xs text-muted">{ago(r.reported_at)}</span>
            </div>
            <div className="mt-0.5 text-xs text-muted">
              {r.reporter} reported {r.author ? `${r.author}'s` : "a"} {r.kind}
              {r.book ? ` on ${r.book}` : ""}
              {r.reports > 1 ? ` · ${r.reports} reports` : ""}
            </div>
            <p className="mt-2.5 rounded-2xl bg-soft px-3.5 py-2.5 text-sm whitespace-pre-wrap">
              {r.content ?? "(already removed)"}
            </p>
            {r.details && (
              <p className="mt-2 text-xs text-muted">
                &ldquo;{r.details}&rdquo;
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="rounded-full bg-ink px-3.5 py-[7px] text-[13px] font-semibold text-inv"
                onClick={() => resolve(r, true)}
              >
                Remove {r.kind}
              </button>
              <button
                type="button"
                className="pill"
                onClick={() => resolve(r, false)}
              >
                Keep it
              </button>
            </div>
          </Card>
        ))}
      </div>

      <Section title="Who joined" note="latest 30" />
      <div className="rounded-[22px] border border-hair bg-card px-4 py-1 shadow-card">
        {signups.map((s, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b border-line py-2.5 last:border-0"
          >
            <span className="min-w-0 flex-1">
              <b className="block truncate text-sm font-semibold">
                {s.name || s.username || "Hasn't finished signing up"}
              </b>
              <span className="block truncate text-xs text-muted">
                {s.username ? `@${s.username}` : ""}
                {s.invited_by ? ` · invited by ${s.invited_by}` : ""}
              </span>
            </span>
            <span className="text-right text-xs text-muted">
              {ago(s.joined)}
              <br />
              {s.books} {s.books === 1 ? "book" : "books"}
            </span>
          </div>
        ))}
      </div>

      <StorageMeter />

      <NudgeCard />

      <DemoCard />

      <Section title="More detail" />
      <div className="flex flex-col gap-2 text-sm">
        {project && (
          <a
            className="pill self-start"
            href={`https://supabase.com/dashboard/project/${project}`}
            target="_blank"
            rel="noreferrer"
          >
            Supabase dashboard: every table and user
          </a>
        )}
        <a
          className="pill self-start"
          href="https://vercel.com/dashboard"
          target="_blank"
          rel="noreferrer"
        >
          Vercel dashboard: visits and deploys
        </a>
      </div>
    </>
  );
}
