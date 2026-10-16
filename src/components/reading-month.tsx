"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "./bits";
import { Cover } from "./cover";
import { useShelf } from "./shelf-provider";
import { useStats } from "./stats-provider";
import { useUi } from "./ui";
import { dayKey, type Session } from "@/lib/stats";
import type { Book } from "@/lib/books";

type Day = {
  minutes: number;
  pages: number;
  books: { id: string; minutes: number; pages: number }[];
};

/**
 * Your reading month: a calendar where each day you read shows the cover of
 * the book you spent longest with, so a month becomes a little collage of your
 * books. Tap a day for what you read and for how long; flip back through months.
 */
export function ReadingMonth() {
  const { sessions } = useStats();
  const { shelf, loadBook } = useShelf();
  const { openSheet } = useUi();
  const [month, setMonth] = useState<Date | null>(null);
  const [extra, setExtra] = useState<Map<string, Book>>(new Map());

  useEffect(() => {
    // The clock is only read on the phone, never while the page is being built.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  }, []);

  // Each day's reading, from your sessions.
  const days = useMemo(() => {
    const out = new Map<string, Day>();
    for (const s of (sessions ?? []) as Session[]) {
      const k = dayKey(s.started_at);
      const d = out.get(k) ?? { minutes: 0, pages: 0, books: [] };
      d.minutes += s.minutes;
      d.pages += s.pages || 0;
      const b = d.books.find((x) => x.id === s.book_id);
      if (b) {
        b.minutes += s.minutes;
        b.pages += s.pages || 0;
      } else
        d.books.push({
          id: s.book_id,
          minutes: s.minutes,
          pages: s.pages || 0,
        });
      out.set(k, d);
    }
    for (const d of out.values()) d.books.sort((a, b) => b.minutes - a.minutes);
    return out;
  }, [sessions]);

  const books = useMemo(
    () => new Map((shelf ?? []).map((e) => [e.book.id, e.book])),
    [shelf],
  );
  // Books you read but have since taken off your shelf still get their cover.
  useEffect(() => {
    const missing = [
      ...new Set([...days.values()].flatMap((d) => d.books.map((b) => b.id))),
    ].filter((id) => !books.has(id) && !extra.has(id));
    if (!missing.length || !shelf) return;
    Promise.all(missing.slice(0, 20).map((id) => loadBook(id))).then((list) =>
      setExtra(
        (m) =>
          new Map([
            ...m,
            ...list
              .filter((b): b is Book => !!b)
              .map((b) => [b.id, b] as const),
          ]),
      ),
    );
  }, [days, books, extra, shelf, loadBook]);
  const bookOf = (id: string) => books.get(id) ?? extra.get(id);

  if (!month || !sessions)
    return (
      <div
        className="col-span-2 h-[420px] animate-pulse rounded-[22px] bg-soft"
        aria-hidden="true"
      />
    );

  const today = new Date();
  const year = month.getFullYear();
  const m = month.getMonth();
  const inMonth = new Date(year, m + 1, 0).getDate();
  const lead = (new Date(year, m, 1).getDay() + 6) % 7; // Monday first
  const cells = Array.from(
    { length: Math.ceil((lead + inMonth) / 7) * 7 },
    (_, i) => {
      const date = i - lead + 1;
      return date >= 1 && date <= inMonth ? new Date(year, m, date) : null;
    },
  );
  const monthDays = cells
    .filter((d): d is Date => !!d)
    .map((d) => days.get(dayKey(d)))
    .filter((d): d is Day => !!d);
  const total = monthDays.reduce((n, d) => n + d.minutes, 0);
  const bookCount = new Set(monthDays.flatMap((d) => d.books.map((b) => b.id)))
    .size;
  const isThisMonth = year === today.getFullYear() && m === today.getMonth();
  const earliest = (sessions ?? []).reduce(
    (t, s) => Math.min(t, new Date(s.started_at).getTime()),
    Infinity,
  );
  const canBack = new Date(year, m, 1).getTime() > earliest;

  const label = month.toLocaleDateString(undefined, {
    month: "long",
    year: year === today.getFullYear() ? undefined : "numeric",
  });
  const hours =
    total >= 60
      ? `${Math.floor(total / 60)} h ${total % 60} min`
      : `${total} min`;

  return (
    <Card className="col-span-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-bold tracking-[-0.01em]">
            {label}
          </span>
          <span className="block text-xs text-muted">
            {monthDays.length
              ? `${hours} · ${monthDays.length} ${monthDays.length === 1 ? "day" : "days"} · ${bookCount} ${bookCount === 1 ? "book" : "books"}`
              : isThisMonth
                ? "Start a reading session and your books fill this month."
                : "No reading logged this month."}
          </span>
        </span>
        <button
          type="button"
          aria-label="Previous month"
          disabled={!canBack}
          onClick={() => setMonth(new Date(year, m - 1, 1))}
          className="grid h-9 w-9 place-items-center rounded-full bg-soft disabled:opacity-30"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Next month"
          disabled={isThisMonth}
          onClick={() => setMonth(new Date(year, m + 1, 1))}
          className="grid h-9 w-9 place-items-center rounded-full bg-soft disabled:opacity-30"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      <div
        className="mt-3.5 grid grid-cols-7 gap-1.5 text-center text-[10.5px] font-semibold text-muted"
        aria-hidden="true"
      >
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-7 gap-1.5">
        {cells.map((date, i) => {
          if (!date) return <span key={i} />;
          const k = dayKey(date);
          const d = days.get(k);
          const top = d?.books[0] ? bookOf(d.books[0].id) : undefined;
          const isToday = k === dayKey(today);
          const future = date > today;
          const n = date.getDate();
          if (!d)
            return (
              <span
                key={i}
                className={`relative aspect-[2/3] rounded-[5px] bg-soft ${future ? "opacity-40" : ""} ${isToday ? "ring-2 ring-ink ring-offset-2 ring-offset-card" : ""}`}
              >
                <span className="absolute top-1 left-1.5 text-[10px] font-semibold text-muted">
                  {n}
                </span>
              </span>
            );
          return (
            <button
              key={i}
              type="button"
              aria-label={`${date.toLocaleDateString(undefined, { day: "numeric", month: "long" })}: ${d.minutes} minutes${top ? `, ${top.title}` : ""}`}
              onClick={() =>
                openSheet(<DaySheet date={date} day={d} bookOf={bookOf} />)
              }
              className={`relative aspect-[2/3] overflow-hidden rounded-[5px] shadow-card ${isToday ? "ring-2 ring-ink ring-offset-2 ring-offset-card" : ""}`}
            >
              {top ? (
                <Cover
                  thumb
                  book={top}
                  className="absolute inset-0 h-full w-full"
                  style={{ borderRadius: 5, padding: 3, fontSize: 6 }}
                />
              ) : (
                <span className="absolute inset-0 bg-ink" />
              )}
              <span className="absolute top-0.5 left-0.5 rounded-full bg-ink/75 px-1 text-[9.5px] font-bold text-inv">
                {n}
              </span>
              {d.books.length > 1 && (
                <span className="absolute right-0.5 bottom-0.5 rounded-full bg-card px-1 text-[9px] font-bold text-ink">
                  +{d.books.length - 1}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function DaySheet({
  date,
  day,
  bookOf,
}: {
  date: Date;
  day: Day;
  bookOf: (id: string) => Book | undefined;
}) {
  const router = useRouter();
  const { closeSheet } = useUi();
  return (
    <>
      <h3 className="text-xl">
        {date.toLocaleDateString(undefined, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      </h3>
      <div className="text-[13px] text-muted">
        {day.minutes} min{day.pages ? ` · ${day.pages} pages` : ""}
      </div>
      <div className="mt-4 flex flex-col gap-2.5">
        {day.books.map((b) => {
          const book = bookOf(b.id);
          return (
            <button
              key={b.id}
              type="button"
              className="flex items-center gap-3 rounded-2xl border border-hair bg-card p-2.5 text-left"
              onClick={() => {
                closeSheet();
                router.push(`/book/${b.id}`);
              }}
            >
              {book && (
                <Cover
                  thumb
                  book={book}
                  className="w-[42px] flex-none"
                  style={{ borderRadius: 4, padding: 4 }}
                />
              )}
              <span className="min-w-0 flex-1">
                <b className="line-clamp-2 block text-sm leading-[1.25] font-semibold">
                  {book?.title ?? "A book"}
                </b>
                <span className="block text-xs text-muted">
                  {b.minutes} min{b.pages ? ` · ${b.pages} pages` : ""}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
