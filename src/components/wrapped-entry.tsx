"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cover } from "./cover";
import { LogoMark } from "./logo";
import { useShelf } from "./shelf-provider";
import { freshWrapped, periodsFor, type Period } from "@/lib/wrapped";

/** Today's date, read only on the phone (never while the page is built). */
function useToday() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date());
  }, []);
  return now;
}

/** Covers of what you finished in a period, newest first. */
function useCovers(p: Period | null) {
  const { shelf } = useShelf();
  if (!p || !shelf) return [];
  return shelf
    .filter((e) => e.status === "read" && e.finished_at && new Date(e.finished_at) >= p.start && new Date(e.finished_at) < p.end)
    .sort((a, b) => b.finished_at!.localeCompare(a.finished_at!))
    .slice(0, 3);
}

/** The ink card with a fan of covers that opens a Wrapped. */
function WrappedTile({ period, title, sub }: { period: Period; title: string; sub: string }) {
  const covers = useCovers(period);
  return (
    <Link
      href={`/wrapped/${period.key}`}
      className="relative flex items-center gap-4 overflow-hidden rounded-[26px] border border-hair bg-[#141311] p-5 text-[#FFFDF9] shadow-card"
    >
      <span className="pointer-events-none absolute -top-16 -right-10 h-48 w-48 rounded-full bg-[#E4D7BE] opacity-[0.12] blur-2xl" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-[#E4D7BE] uppercase">
          <LogoMark size={18} className="text-[#FFFDF9]" />
          Wrapped
        </span>
        <span className="mt-2 block text-[21px] leading-[1.15] font-bold tracking-[-0.02em]">{title}</span>
        <span className="mt-1 block text-[13px] opacity-70">{sub}</span>
      </span>
      {covers.length > 0 ? (
        <span className="relative h-[86px] w-[92px] flex-none" aria-hidden="true">
          {covers.map((e, i) => (
            <span
              key={e.book.id}
              className="absolute bottom-0 w-[50px]"
              style={{ left: i * 21, transform: `rotate(${(i - 1) * 8}deg)`, zIndex: 3 - Math.abs(i - 1) }}
            >
              <Cover thumb book={e.book} className="w-full shadow-pop" style={{ borderRadius: 4, padding: 3, fontSize: 5 }} />
            </span>
          ))}
        </span>
      ) : (
        <svg
          viewBox="0 0 24 24"
          className="h-6 w-6 flex-none opacity-70"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 5l7 7-7 7" />
        </svg>
      )}
    </Link>
  );
}

/** You > Goals: this year so far, and a chip for each quarter. */
export function WrappedCard() {
  const now = useToday();
  if (!now) return <div className="mt-3 h-[128px] animate-pulse rounded-[26px] bg-soft" aria-hidden="true" />;
  const [main, ...rest] = periodsFor(now);
  const done = main.end <= now || now.getMonth() === 11;
  return (
    <div className="mt-3">
      <WrappedTile period={main} title={done ? `Your ${main.label} Wrapped` : `Your ${main.label} so far`} sub="Your books, hours and reading personality" />
      <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {rest
          .filter((p) => p.key !== main.key)
          .map((p) => (
            <Link key={p.key} href={`/wrapped/${p.key}`} className="pill flex-none">
              {p.label}
              {p.end > now ? " so far" : ""}
            </Link>
          ))}
      </div>
    </div>
  );
}

/** Home: shown while a Wrapped is new (December and January for the year, two weeks after each quarter). */
export function WrappedBanner() {
  const now = useToday();
  const fresh = now ? freshWrapped(now) : null;
  if (!fresh) return null;
  return (
    <div className="mt-3">
      <WrappedTile period={fresh} title={`Your ${fresh.label} Wrapped is here`} sub="Tap to see your reading, story by story" />
    </div>
  );
}
