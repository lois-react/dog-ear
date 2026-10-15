"use client";

import { useEffect, useState } from "react";
import { Card } from "./bits";
import { useProfile } from "./profile-provider";
import { useShelf } from "./shelf-provider";
import { useStats } from "./stats-provider";
import { useUi } from "./ui";
import { ShareSheet } from "./share-sheet";
import { supabaseBrowser } from "@/lib/supabase/client";
import { badgeCard } from "@/lib/cards";
import { monthChallenges, monthName, type MonthData } from "@/lib/challenges";
import { APP_SLUG } from "@/config/app";

/** You tab: this month's three challenges, with a badge to share when one is done. */
export function ChallengesCard() {
  const { profile } = useProfile();
  const { shelf } = useShelf();
  const { sessions } = useStats();
  const { openSheet } = useUi();
  const [data, setData] = useState<MonthData | null>(null);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    if (!shelf || !sessions) return;
    let cancelled = false;
    (async () => {
      const today = new Date();
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const finished = shelf.filter((e) => e.status === "read" && e.finished_at && new Date(e.finished_at) >= start);
      const ids = finished.map((e) => e.book.id);
      const supabase = supabaseBrowser();
      const [{ data: subj }, { data: tropes }] = ids.length
        ? await Promise.all([supabase.from("books").select("id, subjects").in("id", ids), supabase.from("book_tropes").select("book_id, trope").in("book_id", ids)])
        : [{ data: [] }, { data: [] }];
      if (cancelled) return;
      const subjects = new Map(((subj as { id: string; subjects: string[] }[]) ?? []).map((r) => [r.id, r.subjects ?? []]));
      const tr = (tropes as { book_id: string; trope: string }[]) ?? [];
      setNow(today);
      setData({
        finished: finished.map((e) => ({ ...e, subjects: subjects.get(e.book.id) ?? [], tropes: tr.filter((t) => t.book_id === e.book.id).map((t) => t.trope) })),
        sessions: sessions.filter((s) => new Date(s.started_at) >= start),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [shelf, sessions]);

  if (!profile || !data || !now) return null;
  const month = monthName(now);
  const list = monthChallenges(profile.id, profile, now);
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();

  return (
    <Card className="mt-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold">{month} challenges</span>
        <span className="text-xs text-muted">{daysLeft === 0 ? "Last day" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`}</span>
      </div>
      <div className="mt-2">
        {list.map((c) => {
          const r = c.check(data);
          const done = r.done >= c.goal;
          return (
            <div key={c.key} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{c.title}</span>
                <span className="block text-xs text-muted">{done ? "Done. Nice reading." : c.sub}</span>
                {!done && (
                  <span className="relative mt-2 block h-1.5 rounded-full bg-soft">
                    <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${Math.min(100, (r.done / c.goal) * 100)}%` }} />
                  </span>
                )}
              </span>
              {done ? (
                <button
                  type="button"
                  className="pill"
                  onClick={() =>
                    openSheet(
                      <ShareSheet
                        title="Your badge"
                        filename={`${APP_SLUG}-${c.key}.png`}
                        make={() =>
                          badgeCard({
                            name: profile.name.split(" ")[0] || profile.username || "I",
                            title: c.title,
                            month,
                            year: now.getFullYear(),
                            covers: r.books.map((e) => ({ title: e.book.title, cover: e.book.cover_url })),
                          })
                        }
                      />,
                    )
                  }
                >
                  Share badge
                </button>
              ) : (
                <span className="text-xs whitespace-nowrap text-muted">
                  {Math.min(r.done, c.goal)} of {c.goal}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
