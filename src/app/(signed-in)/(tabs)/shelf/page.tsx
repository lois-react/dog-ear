"use client";

import Link from "next/link";
import { useState } from "react";
import { TopBar } from "@/components/top-bar";
import { PageTitle } from "@/components/bits";
import { Cover } from "@/components/cover";
import { SearchSheet } from "@/components/book-sheets";
import { PickSheet } from "@/components/pick-sheet";
import { IconShuffle } from "@/components/icons";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { GROUP_LABEL, STATUSES } from "@/lib/books";
import { APP_NAME } from "@/config/app";

export default function ShelfPage() {
  const { shelf } = useShelf();
  const { openSheet } = useUi();
  const [genre, setGenre] = useState("All");
  const mine = shelf ?? [];
  const genres = ["All", ...Array.from(new Set(mine.map((e) => e.book.genre).filter((g): g is string => !!g))).sort()];
  const active = genres.includes(genre) ? genre : "All";
  const inGenre = (g: string | null) => active === "All" || g === active;
  const upNext = mine.filter((e) => e.status === "want" && inGenre(e.book.genre));

  return (
    <>
      <TopBar />
      <PageTitle title="My shelf" sub={shelf ? `${mine.length} ${mine.length === 1 ? "book" : "books"}` : " "} />

      <div className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pt-0.5 pb-1">
        {genres.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={g === active}
            onClick={() => setGenre(g)}
            className={`flex-none rounded-full border-[1.5px] px-3.5 py-2 text-[13px] font-medium ${g === active ? "border-ink bg-ink text-inv" : "border-line bg-card"}`}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-x-3.5 gap-y-[26px] md:grid-cols-4">
        {STATUSES.map((status) => {
          const books = mine.filter((e) => e.status === status && inGenre(e.book.genre));
          return (
            <Link key={status} href={`/shelf/${status}${active === "All" ? "" : `?genre=${encodeURIComponent(active)}`}`} className="block text-left">
              <div className="pk">
                {books.slice(0, 3).map((e) => (
                  <Cover key={e.book.id} book={e.book} />
                ))}
                <div className="glass">
                  <i />
                </div>
                {shelf && !books.length && (
                  <span className="absolute inset-x-0 bottom-[30px] z-3 text-center text-xs text-muted">Empty for now</span>
                )}
              </div>
              <div className="mt-2.5 flex items-baseline justify-between px-1">
                <b className="text-[15px] font-semibold">{GROUP_LABEL[status]}</b>
                <span className="text-xs text-muted">{books.length}</span>
              </div>
            </Link>
          );
        })}
      </div>

      <button
          type="button"
          onClick={() => openSheet(upNext.length > 1 ? <PickSheet pile={upNext} /> : <SearchSheet />)}
          className="mt-[26px] flex w-full items-center gap-3.5 rounded-[22px] border border-hair bg-card p-4 text-left shadow-card"
        >
          <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-hl">
            <IconShuffle className="h-5 w-5" />
          </span>
          <span>
            <b className="block text-[15px] font-semibold">Can&apos;t decide?</b>
            <span className="text-xs text-muted">
              {upNext.length > 1
                ? `Let ${APP_NAME} pick from your Up next pile`
                : `Put 2 or more books in Up next and ${APP_NAME} will pick your next read`}
            </span>
          </span>
        </button>

      <button type="button" className="btn mt-3.5" onClick={() => openSheet(<SearchSheet />)}>
        Add a book
      </button>
    </>
  );
}
