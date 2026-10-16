"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "./bits";
import { Cover } from "./cover";
import { useProfile } from "./profile-provider";
import { useShelf } from "./shelf-provider";
import { useStats } from "./stats-provider";
import { useUi } from "./ui";
import { ShareSheet } from "./share-sheet";
import { supabaseBrowser } from "@/lib/supabase/client";
import { badgeCard } from "@/lib/cards";
import { TABS } from "@/lib/annotations";
import {
  monthChallenges,
  monthName,
  type Candidate,
  type ChallengeKind,
  type MonthData,
} from "@/lib/challenges";
import { APP_SLUG } from "@/config/app";

/** Each kind of challenge has its own badge colour (the reader's tab colours) and icon. */
const BADGE: Record<ChallengeKind, { colour: string; icon: string }> = {
  books: {
    colour: TABS.quotable.colour,
    icon: "M3 6c3-1.5 6-1.5 9 0v13c-3-1.5-6-1.5-9 0zM21 6c-3-1.5-6-1.5-9 0v13c3-1.5 6-1.5 9 0z",
  },
  days: {
    colour: TABS.funny.colour,
    icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  },
  pages: {
    colour: TABS.sad.colour,
    icon: "M7 3h9l4 4v14H7zM16 3v4h4M10 12h7M10 16h7",
  },
  short: { colour: TABS.swoon.colour, icon: "M13 3L5 14h6l-1 7 8-11h-6z" },
  spot: {
    colour: TABS.twist.colour,
    icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  },
  genre: { colour: TABS.sad.colour, icon: "M6 3h12v18l-6-4-6 4z" },
  trope: {
    colour: TABS.swoon.colour,
    icon: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  },
};

/** A round badge: a ring that fills in the challenge's colour, solid once earned. */
function Badge({
  kind,
  share,
  earned,
}: {
  kind: ChallengeKind;
  share: number;
  earned: boolean;
}) {
  const { colour, icon } = BADGE[kind];
  const r = 26;
  const len = 2 * Math.PI * r;
  return (
    <span className="relative grid h-[64px] w-[64px] flex-none place-items-center">
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="32"
          cy="32"
          r={r}
          fill={earned ? colour : "none"}
          stroke={earned ? colour : "var(--soft)"}
          strokeWidth="6"
        />
        {!earned && share > 0 && (
          <circle
            cx="32"
            cy="32"
            r={r}
            fill="none"
            stroke={colour}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${len * share} ${len}`}
          />
        )}
      </svg>
      <svg
        viewBox="0 0 24 24"
        className="relative h-[22px] w-[22px]"
        fill="none"
        stroke={earned ? "#111" : "currentColor"}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={icon} />
      </svg>
      {earned && (
        <span className="absolute -right-0.5 -bottom-0.5 grid h-[22px] w-[22px] place-items-center rounded-full border-2 border-card bg-ink text-inv">
          <svg
            viewBox="0 0 24 24"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      )}
    </span>
  );
}

/**
 * You tab: this month's three challenges as badges that fill up as you read,
 * each with a book from your own shelf that would count, and a badge image to
 * share once it's earned.
 */
export function ChallengesCard() {
  const router = useRouter();
  const { profile } = useProfile();
  const { shelf } = useShelf();
  const { sessions } = useStats();
  const { openSheet } = useUi();
  const [data, setData] = useState<MonthData | null>(null);
  const [pile, setPile] = useState<Candidate[]>([]);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    if (!shelf || !sessions) return;
    let cancelled = false;
    (async () => {
      const today = new Date();
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const finished = shelf.filter(
        (e) =>
          e.status === "read" &&
          e.finished_at &&
          new Date(e.finished_at) >= start,
      );
      // Books you're reading first, then Up next: the ones to suggest.
      const next = [
        ...shelf.filter((e) => e.status === "reading"),
        ...shelf.filter((e) => e.status === "want"),
      ].slice(0, 60);
      const ids = [...finished, ...next].map((e) => e.book.id);
      const supabase = supabaseBrowser();
      const [{ data: subj }, { data: tropes }] = ids.length
        ? await Promise.all([
            supabase.from("books").select("id, subjects").in("id", ids),
            supabase
              .from("book_tropes")
              .select("book_id, trope")
              .in("book_id", ids),
          ])
        : [{ data: [] }, { data: [] }];
      if (cancelled) return;
      const subjects = new Map(
        ((subj as { id: string; subjects: string[] }[]) ?? []).map((r) => [
          r.id,
          r.subjects ?? [],
        ]),
      );
      const tr = (tropes as { book_id: string; trope: string }[]) ?? [];
      const known = (e: (typeof shelf)[number]) => ({
        ...e,
        subjects: subjects.get(e.book.id) ?? [],
        tropes: tr.filter((t) => t.book_id === e.book.id).map((t) => t.trope),
      });
      setNow(today);
      setPile(next.map(known));
      setData({
        finished: finished.map(known),
        sessions: sessions.filter((s) => new Date(s.started_at) >= start),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [shelf, sessions]);

  if (!profile || !data || !now) return null;
  const month = monthName(now);
  const list = monthChallenges(profile.id, profile, now).map((c) => {
    const r = c.check(data);
    return {
      c,
      r,
      earned: r.done >= c.goal,
      suggest: c.fits ? pile.find(c.fits) : undefined,
    };
  });
  const earned = list.filter((x) => x.earned).length;
  const daysLeft =
    new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() -
    now.getDate();
  const firstName = profile.name.split(" ")[0] || profile.username || "I";

  return (
    <Card className="mt-3">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-bold tracking-[-0.01em]">
            {month} challenges
          </span>
          <span className="block text-xs text-muted">
            {earned === list.length
              ? "All done. What a month."
              : `${earned} of ${list.length} badges earned`}
          </span>
        </span>
        <span className="rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap">
          {daysLeft === 0
            ? "Last day"
            : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`}
        </span>
      </div>

      <div className="mt-2">
        {list.map(({ c, r, earned, suggest }) => {
          const done = Math.min(r.done, c.goal);
          return (
            <div
              key={c.key}
              className="border-b border-line py-3.5 last:border-0 last:pb-1"
            >
              <div className="flex items-center gap-3.5">
                <Badge kind={c.kind} share={done / c.goal} earned={earned} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-[1.25] font-semibold">
                    {c.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {earned
                      ? "Badge earned"
                      : c.goal > 1
                        ? `${done} of ${c.goal} · ${c.sub.toLowerCase()}`
                        : c.sub}
                  </span>
                </span>
                {earned && (
                  <button
                    type="button"
                    className="pill flex-none"
                    onClick={() =>
                      openSheet(
                        <ShareSheet
                          title="Your badge"
                          filename={`${APP_SLUG}-${c.key}.png`}
                          make={() =>
                            badgeCard({
                              name: firstName,
                              title: c.title,
                              month,
                              year: now.getFullYear(),
                              covers: r.books.map((e) => ({
                                title: e.book.title,
                                cover: e.book.cover_url,
                              })),
                            })
                          }
                        />,
                      )
                    }
                  >
                    Share
                  </button>
                )}
              </div>
              {earned && r.books.length > 0 && (
                <div className="mt-2.5 ml-[78px] flex gap-1.5">
                  {r.books.slice(0, 5).map((e) => (
                    <Cover
                      key={e.book.id}
                      thumb
                      book={e.book}
                      className="w-[30px]"
                      style={{ borderRadius: 3, padding: 2, fontSize: 5 }}
                    />
                  ))}
                </div>
              )}
              {!earned && suggest && (
                <button
                  type="button"
                  onClick={() => router.push(`/book/${suggest.book.id}`)}
                  className="mt-2.5 ml-[78px] flex w-[calc(100%-78px)] items-center gap-2.5 rounded-[14px] bg-soft p-2 text-left"
                >
                  <Cover
                    thumb
                    book={suggest.book}
                    className="w-[28px] flex-none"
                    style={{ borderRadius: 3, padding: 2, fontSize: 5 }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold tracking-[0.04em] text-muted uppercase">
                      {suggest.status === "reading"
                        ? "Finish this one"
                        : "From your Up next"}
                    </span>
                    <span className="block truncate text-[13px] font-semibold">
                      {suggest.book.title}
                    </span>
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4 flex-none text-muted"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
