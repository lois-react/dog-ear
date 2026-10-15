"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TopBar } from "@/components/top-bar";
import { PageTitle, Section } from "@/components/bits";
import { Cover } from "@/components/cover";
import { IconBolt, IconCozy, IconLaughs, IconMoon, IconSearch, IconSwoon, IconTears } from "@/components/icons";
import { useUi } from "@/components/ui";
import { SearchSheet } from "@/components/book-sheets";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { readCache, readFresh, writeCache, writeFresh } from "@/lib/cache";
import type { Found } from "@/lib/books";
import { MOODS, SPOTLIGHTS, type TastedBook } from "@/lib/taste";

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
  const favTropes = profile?.fav_tropes ?? [];
  const [mood, setMood] = useState<string>("swoony");
  const [trope, setTrope] = useState<string | null>(null);
  const moodBooks = useRemembered<TastedBook[]>(`mood:${mood}`, () =>
    supabaseBrowser()
      .rpc("discover_books", { p_mood: mood })
      .then(({ data }) => data as TastedBook[] | null),
  );
  const tropes =
    useRemembered<string[]>("tropes", () =>
      supabaseBrowser()
        .rpc("popular_tropes")
        .then(({ data }) => (data ? (data as { trope: string }[]).map((t) => t.trope) : null)),
    ) ?? [];
  const loved = useRemembered<TastedBook[]>("loved", () =>
    supabaseBrowser()
      .rpc("friends_loved")
      .then(({ data }) => data as TastedBook[] | null),
  );

  // Your favourite tropes come first.
  const fav = new Set(favTropes.map((t) => t.toLowerCase()));
  const ordered = [...tropes].sort((a, b) => Number(fav.has(b.toLowerCase())) - Number(fav.has(a.toLowerCase())));
  const activeTrope = trope && tropes.includes(trope) ? trope : (ordered[0] ?? null);
  const tropeBooks = useRemembered<TastedBook[]>(activeTrope ? `trope:${activeTrope}` : null, () =>
    supabaseBrowser()
      .rpc("discover_books", { p_trope: activeTrope })
      .then(({ data }) => data as TastedBook[] | null),
  );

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

      <PickedForYou />
      {SPOTLIGHTS.filter((sp) => profile?.spotlights.includes(sp.key)).map((sp) => (
        <Spotlight key={sp.key} spotlight={sp} />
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
      <Row books={loved} />
    </>
  );
}

/** A Discover row's data: what was shown last time at once, then fresh from the server. */
function useRemembered<T>(key: string | null, load: () => PromiseLike<T | null>) {
  const { userId } = useProfile();
  const [value, setValue] = useState<{ key: string; v: T } | null>(null);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  useEffect(() => {
    if (!key || !userId) return;
    let live = true;
    const cached = readCache<T>(`discover:${key}`, userId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- showing the remembered row, then refreshing it
    if (cached) setValue({ key, v: cached });
    loader.current().then((v) => {
      if (!live || v === null) return;
      setValue({ key, v });
      writeCache(`discover:${key}`, userId, v);
    });
    return () => {
      live = false;
    };
  }, [key, userId]);
  return value && value.key === key ? value.v : null;
}

type Tile = TastedBook | (Found & { id?: undefined });

/**
 * Pagecove's own matches first, topped up from the catalogues when there are few.
 * The last result shows at once; Pagecove's own picks appear as soon as they
 * arrive; catalogue searches are remembered for a day because they're slow.
 */
function useTopped(rpc: (() => PromiseLike<{ data: unknown }>) | null, query: string | null, deps: string) {
  const [books, setBooks] = useState<Tile[] | null>(null);
  const { shelf } = useShelf();
  const { profile, userId } = useProfile();
  const favIds = profile?.favourite_books ?? [];
  useEffect(() => {
    if (!rpc || !userId) return;
    const ctrl = new AbortController();
    const rowKey = `discover:${deps}`;
    const shown = readCache<Tile[]>(rowKey, userId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- showing the remembered row, then refreshing it
    if (shown) setBooks(shown);
    (async () => {
      const catKey = `catalogue:${query}`;
      const saved = query ? readFresh<Found[]>(catKey, userId, 24 * 3600e3) : null;
      // Everything at once rather than one after another.
      const search =
        query && !saved
          ? fetch(`/api/catalogue?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
              .then((r) => (r.ok ? (r.json() as Promise<Found[]>) : []))
              .then((found) => {
                if (found.length) writeFresh(catKey, userId, found);
                return found;
              })
              .catch(() => [] as Found[])
          : Promise.resolve(saved ?? []);
      const [{ data }, { data: favs }] = await Promise.all([
        rpc(),
        favIds.length ? supabaseBrowser().from("books").select("source, source_id").in("id", favIds) : Promise.resolve({ data: [] }),
      ]);
      // Never suggest your favourites or books already on your shelf.
      const key = (b: { source: string; source_id: string | null }) => `${b.source}:${b.source_id}`;
      const skip = new Set([
        ...(shelf ?? []).map((e) => key(e.book)),
        ...((favs as { source: string; source_id: string | null }[]) ?? []).map(key),
      ]);
      const own = ((data as TastedBook[] | null) ?? []).filter((b) => !skip.has(key(b)));
      if (ctrl.signal.aborted) return;
      if (own.length && !shown) setBooks(own);
      const more = own.length < 6 ? await search : [];
      if (ctrl.signal.aborted) return;
      own.forEach((b) => skip.add(key(b)));
      const row = [...own, ...more.filter((f) => !skip.has(key(f))).slice(0, 12 - own.length)];
      setBooks(row);
      writeCache(rowKey, userId, row);
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps, shelf === null, userId]);
  return books;
}

const GENRE_QUERY: Record<string, string> = {
  "Sci-fi": "science fiction",
  "Young adult": "young adult fiction",
  Literary: "literary fiction",
  Classic: "classics",
};

/** Books that share your favourite tropes and genres (from first-run setup). */
function PickedForYou() {
  const { profile } = useProfile();
  const genre = profile?.fav_genres[0];
  const has = !!profile && (profile.fav_tropes.length > 0 || profile.fav_genres.length > 0 || profile.favourite_books.length > 0);
  const books = useTopped(
    has ? () => supabaseBrowser().rpc("for_you") : null,
    genre ? `subject:"${GENRE_QUERY[genre] ?? genre.toLowerCase()}"` : null,
    has ? `${profile!.fav_tropes.join()}|${profile!.fav_genres.join()}|${profile!.favourite_books.join()}` : "",
  );
  if (!has) return null;
  return (
    <>
      <Section title="Picked for you" note="from your favourites" />
      <Row books={books} />
    </>
  );
}

/** One row per spotlight the person chose. Never shown unless picked. */
function Spotlight({ spotlight }: { spotlight: (typeof SPOTLIGHTS)[number] }) {
  const books = useTopped(
    () =>
      supabaseBrowser().rpc("spotlight_books", {
        p_words: spotlight.words,
        p_genre: spotlight.key === "classics" ? "Classic" : null,
      }),
    spotlight.query,
    spotlight.key,
  );
  return (
    <>
      <Section title={spotlight.label} note="spotlight" />
      <Row books={books} />
    </>
  );
}

/** A sideways-scrolling row of covers (prototype rowOf). */
function Row({ books }: { books: Tile[] | null }) {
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
  if (!books.length) return <p className="py-2.5 text-[13px] text-muted">Nothing here yet.</p>;
  return (
    <div className="no-scrollbar -mx-5 mt-3.5 flex gap-3.5 overflow-x-auto px-5 pt-1 pb-2.5">
      {books.map((b) =>
        b.id ? (
          <Link key={b.id} href={`/book/${b.id}`} className="block w-[112px] min-w-0 flex-none text-left">
            <Cover thumb book={b} />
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
            <Cover thumb book={b} />
            <div className="mt-2 line-clamp-2 text-xs leading-[1.25] font-semibold">{b.title}</div>
            <div className="truncate text-[11px] text-muted">{b.author}</div>
          </button>
        ),
      )}
    </div>
  );
}
