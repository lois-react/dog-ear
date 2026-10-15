"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { TopBar } from "@/components/top-bar";
import { PageTitle, Section } from "@/components/bits";
import { Cover } from "@/components/cover";
import { IconBolt, IconCozy, IconLaughs, IconMoon, IconSearch, IconSwoon, IconTears } from "@/components/icons";
import { useUi } from "@/components/ui";
import { SearchSheet } from "@/components/book-sheets";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import {
  buildTopped,
  cachedRow,
  lovedRow,
  moodSpec,
  orderTropes,
  pickedSpec,
  shared,
  spotlightSpecs,
  tropeList,
  tropeSpec,
  type Tile,
  type ToppedSpec,
} from "@/lib/discover-data";
import { MOODS, type TastedBook } from "@/lib/taste";

const MOOD_ICON = {
  swoony: IconSwoon,
  funny: IconLaughs,
  cry: IconTears,
  dark: IconMoon,
  cozy: IconCozy,
  short: IconBolt,
};

/** Discover (prototype renderDiscover): by mood, by trope, and what friends loved. */
export default function DiscoverPage() {
  const { openSheet } = useUi();
  const { profile } = useProfile();
  const [mood, setMood] = useState<string>("swoony");
  const [trope, setTrope] = useState<string | null>(null);
  const moodBooks = useTopped(moodSpec(mood));
  const tropes = useRow<string[]>("tropes", tropeList) ?? [];
  const loved = useRow<TastedBook[]>("loved", lovedRow);
  const ordered = orderTropes(tropes, profile?.fav_tropes ?? []);
  const activeTrope = trope && tropes.includes(trope) ? trope : (ordered[0] ?? null);
  const tropeBooks = useTopped(activeTrope ? tropeSpec(activeTrope) : null);
  const picked = useMemo(() => pickedSpec(profile), [profile]);
  const spotlights = useMemo(() => spotlightSpecs(profile), [profile]);

  return (
    <>
      <TopBar search />
      <PageTitle title="Discover" sub="Find your next read by how you want to feel." />

      <button
        type="button"
        onClick={() => openSheet(<SearchSheet />)}
        className="mt-4 flex w-full items-center gap-2.5 rounded-2xl border border-hair bg-card px-4 py-3.5 text-left text-sm text-muted shadow-card"
      >
        <IconSearch className="h-[18px] w-[18px]" />
        Search title or author
      </button>

      {picked && <ToppedRow spec={picked} title="Picked for you" note="from your favourites" first />}
      {spotlights.map((sp, i) => (
        <ToppedRow key={sp.key} spec={sp} title={sp.label} note="spotlight" first={!picked && i === 0} />
      ))}

      <Section title="What's your mood?" />
      <div className="grid grid-cols-3 gap-2.5 md:grid-cols-6">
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
            {ordered.map((t) => (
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
      <Row books={loved} empty="When friends finish and love a book you haven't read, it shows up here." />
    </>
  );
}

/**
 * A Discover row: shown at once from the phone (often prepared while you were
 * on Home), then refreshed. A refresh already under way is joined, not repeated.
 */
function useRow<T>(key: string | null, load: (() => Promise<T | null>) | null) {
  const { userId } = useProfile();
  const [value, setValue] = useState<{ key: string; v: T } | null>(null);
  useEffect(() => {
    if (!key || !userId || !load) return;
    let live = true;
    const cached = cachedRow<T>(userId, key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- showing the remembered row, then refreshing it
    if (cached) setValue({ key, v: cached });
    shared(userId, key, load).then((v) => {
      if (live && v !== null) setValue({ key, v });
    });
    return () => {
      live = false;
    };
    // The loader is rebuilt every render; the key says when it really changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, userId]);
  return value && value.key === key ? value.v : null;
}

/** Picked for you and spotlight rows: Pagecove's own matches, topped up from the catalogues. */
/**
 * A row of Pagecove's own matches, topped up from the catalogues when there
 * are few: shown at once from the phone if remembered, then refreshed.
 */
function useTopped(spec: ToppedSpec | null) {
  const { userId, profile } = useProfile();
  const { shelf } = useShelf();
  const [books, setBooks] = useState<{ key: string; v: Tile[] } | null>(null);
  useEffect(() => {
    if (!userId || !spec) return;
    let live = true;
    const key = spec.key;
    const cached = cachedRow<Tile[]>(userId, key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- showing the remembered row, then refreshing it
    if (cached) setBooks({ key, v: cached });
    const ctx = { userId, favIds: profile?.favourite_books ?? [], shelf };
    shared(userId, key, () => buildTopped(spec, ctx, (own) => live && !cached && setBooks({ key, v: own }))).then((row) => {
      if (live && row) setBooks({ key, v: row });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec?.key, userId, shelf === null]);
  return books && spec && books.key === spec.key ? books.v : null;
}

/** Picked for you and spotlight rows. */
function ToppedRow({ spec, title, note, first = false }: { spec: ToppedSpec; title: string; note: string; first?: boolean }) {
  const books = useTopped(spec);
  return (
    <>
      <Section title={title} note={note} />
      <Row books={books} eager={first} />
    </>
  );
}

/** A sideways-scrolling row of covers (prototype rowOf). */
function Row({ books, eager = false, empty = "Nothing here yet." }: { books: Tile[] | null; eager?: boolean; empty?: string }) {
  const { saveFound } = useShelf();
  const { toast } = useUi();
  const router = useRouter();
  if (!books)
    return (
      <div className="-mx-5 mt-3.5 flex gap-3.5 overflow-hidden px-5 pt-1 pb-2.5" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="w-[112px] flex-none">
            <div className="aspect-[2/3] animate-pulse rounded-[6px] bg-soft" />
            <div className="mt-2 h-3 w-4/5 rounded bg-soft" />
            <div className="mt-1.5 h-2.5 w-1/2 rounded bg-soft" />
          </div>
        ))}
      </div>
    );
  if (!books.length) return <p className="py-2.5 text-[13px] text-muted">{empty}</p>;
  return (
    <div className="no-scrollbar -mx-5 mt-3.5 flex gap-3.5 overflow-x-auto px-5 pt-1 pb-2.5">
      {books.map((b, i) =>
        b.id ? (
          <Link key={b.id} href={`/book/${b.id}`} className="block w-[112px] min-w-0 flex-none text-left">
            <Cover thumb eager={eager && i < 4} book={b} />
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
        ) : (
          <button
            key={`${b.source}:${b.source_id}`}
            type="button"
            className="block w-[112px] min-w-0 flex-none text-left"
            onClick={async () => {
              const res = await saveFound(b);
              if ("id" in res) router.push(`/book/${res.id}`);
              else toast("Couldn't open that book. Try again.");
            }}
          >
            <Cover thumb eager={eager && i < 4} book={b} />
            <div className="mt-2 line-clamp-2 text-xs leading-[1.25] font-semibold">{b.title}</div>
            <div className="truncate text-[11px] text-muted">{b.author}</div>
          </button>
        ),
      )}
    </div>
  );
}
