"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Cover } from "./cover";
import { Section } from "./bits";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { CreateClubSheet } from "./together-sheets";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Book } from "@/lib/books";
import { checkpoints, currentWeek, myTogether, shortDate, type TogetherItem } from "@/lib/together";

/** Home: your buddy reads and book clubs, with invites first. */
export function TogetherHome() {
  const { loadBook } = useShelf();
  // loadBook changes as the shelf loads; this list only needs loading once.
  const load = useRef(loadBook);
  useEffect(() => {
    load.current = loadBook;
  });
  const { openSheet } = useUi();
  const [items, setItems] = useState<TogetherItem[] | null>(null);
  const [books, setBooks] = useState<Record<string, Book>>({});
  const [today, setToday] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = await myTogether(supabaseBrowser());
      const ids = [...new Set(list.map((i) => i.book_id).filter((b): b is string => !!b))];
      const loaded = await Promise.all(ids.map((id) => load.current(id)));
      if (cancelled) return;
      setBooks(Object.fromEntries(loaded.filter((b): b is Book => !!b).map((b) => [b.id, b])));
      setToday(new Date());
      setItems(list.sort((a, b) => Number(a.joined) - Number(b.joined)));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!items || !today) return null;

  return (
    <>
      <Section
        title="Reading together"
        note={
          <button type="button" className="linkbtn text-[13px]" onClick={() => openSheet(<CreateClubSheet />)}>
            Start a club
          </button>
        }
      />
      {items.length ? (
        <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pt-1 pb-2.5">
          {items.map((i) => {
            const book = i.book_id ? books[i.book_id] : undefined;
            let line = "";
            if (!i.joined) line = "You're invited";
            else if (i.kind === "club") line = `${i.members} ${i.members === 1 ? "member" : "members"}`;
            else if (i.starts_on && i.weeks) {
              const week = currentWeek(i.starts_on, i.weeks, today);
              const stop = checkpoints(i.starts_on, i.weeks, book?.pages ?? null)[week - 1];
              line = week === 0 ? "Starts soon" : stop ? `Reach ${stop.label} by ${shortDate(stop.due)}` : "Schedule done";
            }
            return (
              <Link
                key={i.id}
                href={`/${i.kind}/${i.id}`}
                className="flex w-[250px] flex-none items-center gap-3 rounded-[22px] border border-hair bg-card p-3 shadow-card"
              >
                {book ? (
                  <Cover thumb book={book} className="w-[46px] flex-none" style={{ borderRadius: 4, padding: 4 }} />
                ) : (
                  <span className="grid aspect-[2/3] w-[46px] flex-none place-items-center rounded bg-soft text-[10px] text-muted">
                    Club
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] text-muted">{i.kind === "buddy" ? "Buddy read" : "Book club"}</span>
                  <b className="block truncate text-sm font-semibold">{i.kind === "club" ? i.name : (book?.title ?? "A book")}</b>
                  <span className={`block truncate text-xs ${i.joined ? "text-muted" : "font-semibold"}`}>{line}</span>
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[22px] border border-hair bg-card p-4 text-[13px] text-muted shadow-card">
          Read with friends on a schedule: open any book and tap <b className="font-semibold text-ink">Buddy read</b>. Or start a small book
          club for up to 10 friends.
        </div>
      )}
    </>
  );
}
