"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
import { searchBooks, type Found } from "@/lib/books";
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

  // Your favourite tropes come first.
  const fav = new Set(favTropes.map((t) => t.toLowerCase()));
  const ordered = [...tropes].sort((a, b) => Number(fav.has(b.toLowerCase())) - Number(fav.has(a.toLowerCase())));
  const activeTrope = trope && tropes.includes(trope) ? trope : (ordered[0] ?? null);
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

      <PickedForYou />
      {SPOTLIGHTS.filter((sp) => profile?.spotlights.includes(sp.key)).map((sp) => (
        <Spotlight key={sp.key} spotlight={sp} />
      ))}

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

type Tile = TastedBook | (Found & { id?: undefined });

/** Dog-ear's own matches first, topped up from the catalogues when there are few. */
function useTopped(rpc: (() => PromiseLike<{ data: unknown }>) | null, query: string | null, deps: string) {
  const [books, setBooks] = useState<Tile[] | null>(null);
  const { shelf } = useShelf();
  const { profile } = useProfile();
  const favIds = profile?.favourite_books ?? [];
  useEffect(() => {
    if (!rpc) return;
    const ctrl = new AbortController();
    (async () => {
      const { data } = await rpc();
      // Never suggest your favourites or books already on your shelf.
      const { data: favs } = favIds.length
        ? await supabaseBrowser().from("books").select("source, source_id").in("id", favIds)
        : { data: [] };
      const key = (b: { source: string; source_id: string | null }) => `${b.source}:${b.source_id}`;
      const skip = new Set([
        ...(shelf ?? []).map((e) => key(e.book)),
        ...((favs as { source: string; source_id: string | null }[]) ?? []).map(key),
      ]);
      const own = ((data as TastedBook[] | null) ?? []).filter((b) => !skip.has(key(b)));
      let more: Found[] = [];
      if (own.length < 6 && query) {
        try {
          more = (await searchBooks(query, ctrl.signal)).filter((f) => f.cover_url);
        } catch {}
      }
      if (ctrl.signal.aborted) return;
      own.forEach((b) => skip.add(key(b)));
      setBooks([...own, ...more.filter((f) => !skip.has(key(f))).slice(0, 12 - own.length)]);
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps, shelf === null]);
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
  if (!books) return <div className="mt-3.5 h-[220px]" aria-hidden="true" />;
  if (!books.length) return <p className="py-2.5 text-[13px] text-muted">Nothing here yet.</p>;
  return (
    <div className="no-scrollbar -mx-5 mt-3.5 flex gap-3.5 overflow-x-auto px-5 pt-1 pb-2.5">
      {books.map((b) =>
        b.id ? (
          <Link key={b.id} href={`/book/${b.id}`} className="block w-[112px] min-w-0 flex-none text-left">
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
            <Cover book={b} />
            <div className="mt-2 line-clamp-2 text-xs leading-[1.25] font-semibold">{b.title}</div>
            <div className="truncate text-[11px] text-muted">{b.author}</div>
          </button>
        ),
      )}
    </div>
  );
}
