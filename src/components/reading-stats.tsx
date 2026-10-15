"use client";

import { useEffect, useState } from "react";
import { Card } from "./bits";
import { NoteCard } from "./note-card";
import { ReplySheet } from "./note-sheets";
import { noteMoreSheet } from "./safety-sheets";
import { Section, Empty } from "./bits";
import { useStats } from "./stats-provider";
import { useUi } from "./ui";
import { toggleLike } from "./use-notes";
import { ShareSheet, useShareQuote } from "./share-sheet";
import { Cover } from "./cover";
import { recapCard } from "@/lib/cards";
import { useShelf } from "./shelf-provider";
import { useProfile } from "./profile-provider";
import { calendar, dayKey, last7, streak } from "@/lib/stats";
import { savedLines, type Note } from "@/lib/notes";
import { supabaseBrowser } from "@/lib/supabase/client";
import { APP_SLUG } from "@/config/app";

/** Streak with this week's days, last-7-day minutes and pages, and the 12-week calendar (prototype renderYou). */
export function ReadingStats() {
  const { sessions } = useStats();
  const s = sessions ?? [];
  const w = last7(s);
  const today = dayKey(w.from + 6 * 24 * 3600e3); // last of the 7 days
  const days = Array.from({ length: 7 }, (_, i) => {
    const t = w.from + i * 24 * 3600e3;
    return { key: dayKey(t), letter: "SMTWTFS"[new Date(t).getDay()] };
  });
  const cal = calendar(s);

  return (
    <div className="mt-3 grid grid-cols-2 gap-3">
      <Card className="col-span-2">
        <div className="text-xs text-muted">Reading streak</div>
        <div className="mt-1 text-[28px] leading-[1.1] font-bold tracking-[-0.02em]">
          {streak(s)}
          <small className="ml-1 text-[13px] font-medium tracking-normal text-muted">days</small>
        </div>
        <div className="mt-3 flex justify-between">
          {days.map((d) => {
            const on = w.days.has(d.key);
            return (
              <span key={d.key} className="flex flex-col items-center gap-[5px] text-[11px] text-muted">
                <i
                  className={`grid h-6 w-6 place-items-center rounded-full ${on ? "bg-ink" : "bg-soft"} ${d.key === today ? "shadow-[0_0_0_2px_var(--bg),0_0_0_3.5px_var(--ink)]" : ""}`}
                >
                  {on && <span className="h-2 w-2 rounded-full bg-inv" />}
                </i>
                {d.letter}
              </span>
            );
          })}
        </div>
      </Card>
      <Card>
        <div className="text-xs text-muted">Minutes, last 7 days</div>
        <div className="mt-1 text-[28px] leading-[1.1] font-bold tracking-[-0.02em]">{w.minutes}</div>
      </Card>
      <Card>
        <div className="text-xs text-muted">Pages, last 7 days</div>
        <div className="mt-1 text-[28px] leading-[1.1] font-bold tracking-[-0.02em]">{w.pages}</div>
      </Card>
      <Card className="col-span-2">
        <div className="text-xs text-muted">Your reading calendar</div>
        <div className="mt-3 grid auto-cols-fr grid-flow-col grid-rows-[repeat(7,13px)] gap-1" role="img" aria-label="Minutes read each day for the last 12 weeks">
          {cal.map((d) => (
            <i
              key={d.t}
              title={d.minutes === null ? "" : `${d.minutes} min`}
              className="rounded-[3px]"
              style={{
                opacity: d.minutes === null ? 0 : 1,
                background:
                  !d.minutes
                    ? "var(--soft)"
                    : d.minutes > 40
                      ? "var(--ink)"
                      : d.minutes > 20
                        ? "color-mix(in srgb, var(--ink) 60%, var(--soft))"
                        : "color-mix(in srgb, var(--ink) 30%, var(--soft))",
              }}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-muted">
          <span>12 weeks ago</span>
          <span>Today</span>
        </div>
      </Card>
    </div>
  );
}

/** Your own quotes and quotes you liked (prototype "Lines you saved"). */
export function SavedLines() {
  const { openSheet } = useUi();
  const { profile } = useProfile();
  const shareQuote = useShareQuote();
  const [lines, setLines] = useState<Note[] | null>(null);
  const load = () => savedLines(supabaseBrowser()).then((x) => x && setLines(x));

  useEffect(() => {
    savedLines(supabaseBrowser()).then((x) => x && setLines(x));
  }, []);

  async function like(n: Note) {
    const u = await toggleLike(n);
    setLines((ls) => ls?.map((x) => (x.id === n.id ? u : x)) ?? ls);
  }

  return (
    <>
      <Section title="Lines you saved" note={lines?.length ?? ""} />
      {lines && !lines.length && <Empty>Quotes you write or like show up here.</Empty>}
      {lines?.map((n) => (
        <NoteCard
          key={n.id}
          note={n}
          showBook
          className="mb-3"
          onLike={like}
          onReply={(x) => openSheet(<ReplySheet note={x} bookTitle={x.book_title ?? ""} onChanged={load} />)}
          onShare={(x) => shareQuote(x)}
          onMore={(x) => openSheet(noteMoreSheet(x, profile?.id, load))}
        />
      ))}
    </>
  );
}

/** "Your reading recap": a shareable card of your books and stats (prototype .recap). */
export function RecapButton() {
  const { shelf } = useShelf();
  const { sessions } = useStats();
  const { profile } = useProfile();
  const { openSheet } = useUi();
  const finished = (shelf ?? [])
    .filter((e) => e.status === "read")
    .sort((a, b) => (b.finished_at ?? "").localeCompare(a.finished_at ?? ""));

  function open() {
    const s = sessions ?? [];
    openSheet(
      <ShareSheet
        title="Your reading recap"
        filename={`${APP_SLUG}-recap.png`}
        make={() =>
          recapCard({
            name: (profile?.name || profile?.username || "You").split(" ")[0],
            finished: finished.map((e) => ({ title: e.book.title, cover: e.book.cover_url, rating: e.rating ? Number(e.rating) : null })),
            pages: finished.reduce((a, e) => a + (e.book.pages ?? 0), 0),
            minutes: s.reduce((a, x) => a + x.minutes, 0),
            streak: streak(s),
          })
        }
      />,
    );
  }

  return (
    <button
      type="button"
      onClick={open}
      className="mt-3 flex w-full items-center gap-3.5 rounded-[22px] border border-hair bg-card p-3.5 text-left shadow-card"
    >
      <span className="relative h-[60px] w-[76px] flex-none">
        {finished.slice(0, 3).map((e, i) => (
          <Cover thumb
            key={e.book.id}
            book={e.book}
            className="absolute! top-0 w-[38px]"
            style={{ left: i * 18, zIndex: i === 1 ? 1 : 0, transform: ["rotate(-8deg)", "none", "rotate(8deg)"][i], padding: 3 }}
          />
        ))}
      </span>
      <span>
        <b className="block text-[15px] font-semibold">Your reading recap</b>
        <span className="text-xs text-muted">A shareable card of your books and stats</span>
      </span>
    </button>
  );
}
