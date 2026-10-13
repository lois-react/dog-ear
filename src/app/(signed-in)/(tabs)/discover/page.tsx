"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TopBar } from "@/components/top-bar";
import { PageTitle, Section } from "@/components/bits";
import { Cover } from "@/components/cover";
import { IconBolt, IconCozy, IconLaughs, IconMoon, IconSearch, IconSwoon, IconTears } from "@/components/icons";
import { useUi } from "@/components/ui";
import { SearchSheet } from "@/components/book-sheets";
import { supabaseBrowser } from "@/lib/supabase/client";
import { MOODS, type TastedBook } from "@/lib/taste";

const MOOD_ICON = { swoony: IconSwoon, funny: IconLaughs, cry: IconTears, dark: IconMoon, cozy: IconCozy, short: IconBolt };

/** Discover (prototype renderDiscover): by mood, by trope, and what friends loved. */
export default function DiscoverPage() {
  const { openSheet } = useUi();
  const [mood, setMood] = useState<string>("swoony");
  const [moodBooks, setMoodBooks] = useState<TastedBook[] | null>(null);
  const [tropes, setTropes] = useState<string[]>([]);
  const [trope, setTrope] = useState<string | null>(null);
  const [tropeBooks, setTropeBooks] = useState<TastedBook[] | null>(null);
  const [loved, setLoved] = useState<TastedBook[] | null>(null);

  useEffect(() => {
    const supabase = supabaseBrowser();
    supabase.rpc("popular_tropes").then(({ data }) => setTropes(((data as { trope: string }[]) ?? []).map((t) => t.trope)));
    supabase.rpc("friends_loved").then(({ data }) => setLoved((data as TastedBook[]) ?? []));
  }, []);

  useEffect(() => {
    supabaseBrowser()
      .rpc("discover_books", { p_mood: mood })
      .then(({ data }) => setMoodBooks((data as TastedBook[]) ?? []));
  }, [mood]);

  const activeTrope = trope && tropes.includes(trope) ? trope : (tropes[0] ?? null);
  useEffect(() => {
    if (!activeTrope) return;
    supabaseBrowser()
      .rpc("discover_books", { p_trope: activeTrope })
      .then(({ data }) => setTropeBooks((data as TastedBook[]) ?? []));
  }, [activeTrope]);

  return (
    <>
      <TopBar />
      <PageTitle title="Discover" sub="Find your next read by how you want to feel." />

      <button
        type="button"
        onClick={() => openSheet(<SearchSheet />)}
        className="mt-4 flex w-full items-center gap-2.5 rounded-2xl border border-hair bg-card px-4 py-3.5 text-left text-sm text-muted shadow-card"
      >
        <IconSearch className="h-[18px] w-[18px]" />
        Search title or author
      </button>

      <Section title="What's your mood?" />
      <div className="grid grid-cols-3 gap-2.5">
        {MOODS.map(({ key, label }) => {
          const on = key === mood;
          const Icon = MOOD_ICON[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => setMood(key)}
              className={`flex flex-col items-start gap-2 rounded-[18px] px-2.5 py-3.5 text-left text-[13px] font-semibold shadow-card ${on ? "border border-transparent bg-ink text-inv" : "border border-hair bg-card"}`}
            >
              <Icon className="h-5 w-5" />
              {label}
            </button>
          );
        })}
      </div>
      <Row books={moodBooks} />

      {tropes.length > 0 && (
        <>
          <Section title="By trope" />
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pt-0.5 pb-1">
            {tropes.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === activeTrope}
                onClick={() => setTrope(t)}
                className={`flex-none rounded-full border-[1.5px] px-3.5 py-2 text-[13px] font-medium ${t === activeTrope ? "border-ink bg-ink text-inv" : "border-line bg-card"}`}
              >
                {t}
              </button>
            ))}
          </div>
          <Row books={tropeBooks} />
        </>
      )}

      <Section title="Your friends loved" note="not on your shelf" />
      <Row books={loved} />
    </>
  );
}

/** A sideways-scrolling row of covers (prototype rowOf). */
function Row({ books }: { books: TastedBook[] | null }) {
  if (!books) return <div className="mt-3.5 h-[220px]" aria-hidden="true" />;
  if (!books.length) return <p className="py-2.5 text-[13px] text-muted">Nothing here yet.</p>;
  return (
    <div className="no-scrollbar -mx-5 mt-3.5 flex gap-3.5 overflow-x-auto px-5 pt-1 pb-2.5">
      {books.map((b) => (
        <Link key={b.id} href={`/book/${b.id}`} className="block flex-[0_0_112px] text-left">
          <Cover book={b} />
          <div className="mt-2 line-clamp-2 text-xs leading-[1.25] font-semibold">{b.title}</div>
          {b.readers > 0 ? (
            <div className="mt-1 flex gap-1.5 text-[11px] text-muted">
              <span className="flex items-center gap-0.5">
                <IconSwoon className="h-3 w-3" />
                {Number(b.swoon).toFixed(1)}
              </span>
              <span className="flex items-center gap-0.5">
                <IconLaughs className="h-3 w-3" />
                {Number(b.laughs).toFixed(1)}
              </span>
            </div>
          ) : (
            <div className="truncate text-[11px] text-muted">{b.author}</div>
          )}
        </Link>
      ))}
    </div>
  );
}
