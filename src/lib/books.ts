/*
 * Books: types, catalogue search (Open Library first, Google Books as backup)
 * and small helpers shared by the shelf, search and book screens.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type Status = "reading" | "want" | "read" | "dnf";
export type Source = "openlibrary" | "google" | "manual";

export type Book = {
  id: string;
  source: Source;
  source_id: string | null;
  title: string;
  author: string;
  pages: number | null;
  cover_url: string | null;
  genre: string | null;
  created_by: string | null;
};

export const BOOK_COLUMNS = "id, source, source_id, title, author, pages, cover_url, genre, created_by";

/** One of your books, as it sits on your shelf. */
export type ShelfEntry = {
  book: Book;
  status: Status;
  current_page: number;
  /** "pages", or "percent" for Kindle and ebooks. */
  progress_mode: "pages" | "percent";
  current_percent: number;
  /** Kept off friends' view of your shelf. */
  hidden: boolean;
  rating: number | null;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string;
};

/** A search result that may not be saved in Pagecove yet. */
export type Found = Omit<Book, "id" | "created_by"> & {
  /** Places and themes from the catalogue, used for spotlights. */
  subjects?: string[];
};

// Labels as written in the prototype.
export const STATUS_LABEL: Record<Status, string> = { reading: "Reading", want: "Up next", read: "Finished", dnf: "DNF" };
export const GROUP_LABEL: Record<Status, string> = { reading: "Reading", want: "Up next", read: "Finished", dnf: "Did not finish" };
export const STATUSES: Status[] = ["reading", "want", "read", "dnf"];

export const GENRES = [
  "Romance",
  "Fantasy",
  "Sci-fi",
  "Mystery",
  "Thriller",
  "Horror",
  "Historical",
  "Literary",
  "Classic",
  "Young adult",
  "Memoir",
  "Non-fiction",
  "Poetry",
];

/** Picks one genre from a catalogue's subject list. Order matters: most specific first. */
export function genreFrom(subjects: string[] | undefined): string | null {
  if (!subjects?.length) return null;
  const s = subjects.slice(0, 40).join(" | ").toLowerCase();
  const rules: [RegExp, string][] = [
    [/romance|love stories/, "Romance"],
    [/fantasy|magic|dragons/, "Fantasy"],
    [/science fiction|sci-fi|dystopia/, "Sci-fi"],
    [/horror|gothic|vampire|ghost/, "Horror"],
    [/thriller|suspense/, "Thriller"],
    [/mystery|detective|crime/, "Mystery"],
    [/young adult|teen/, "Young adult"],
    [/poetry|poems/, "Poetry"],
    [/biography|autobiography|memoir/, "Memoir"],
    [/historical fiction/, "Historical"],
    [/classic/, "Classic"],
    [/fiction|novel/, "Literary"],
    [/history|science|psychology|self-help|business|politics|philosophy|economics|religion|cooking|health/, "Non-fiction"],
  ];
  return rules.find(([re]) => re.test(s))?.[1] ?? null;
}

/** Up to 30 short, distinct subjects to keep with a book. */
function subjectsFrom(list: string[] | undefined) {
  return Array.from(new Set((list ?? []).map((x) => x.trim().slice(0, 80)).filter(Boolean))).slice(0, 30);
}

/** The English edition's cover when there is one, otherwise the work's own. */
const olCover = (d: OlDoc) => {
  const en = d.editions?.docs?.find((e) => e.cover_i && (!e.language || e.language.includes("eng")));
  return en?.cover_i ?? d.cover_i;
};
const OL_FIELDS = "editions,editions.cover_i,editions.language";

const clean = (s: string | undefined | null, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** Lowercase letters and digits only, accents removed (so "Adébáyọ̀" matches "Adebayo"). */
export const fold = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "");
const key = (b: { title: string; author: string }) => `${fold(b.title).replace(/ /g, "")}|${fold(b.author).split(" ").pop() ?? ""}`;

/** Is this the same book (ignoring subtitles, accents and punctuation)? Used so an uploaded ebook joins your copy. */
export function sameBook(a: { title: string; author: string | null }, b: { title: string; author: string | null }) {
  const main = (t: string) => fold(t.split(/[:(]/)[0]).replace(/^(the|a|an) /, "").replace(/ /g, "");
  const ta = main(a.title);
  const tb = main(b.title);
  if (!ta || !tb) return false;
  const titles = ta === tb || (Math.min(ta.length, tb.length) >= 6 && (ta.startsWith(tb) || tb.startsWith(ta)));
  if (!titles) return false;
  const surname = (x: string | null) => fold(x).split(" ").filter(Boolean).pop() ?? "";
  const sa = surname(a.author);
  const sb = surname(b.author);
  return !sa || !sb || fold(b.author).includes(sa) || fold(a.author).includes(sb);
}

/** Does this result really match what was typed? Every word appears in its title or author. */
export function matchesQuery(b: { title: string; author: string | null }, q: string) {
  const hay = fold(`${b.title} ${b.author ?? ""}`);
  const words = fold(q).split(" ").filter((w) => w.length >= 2);
  return words.length > 0 && words.every((w) => hay.includes(w));
}

type OlDoc = {
  key: string;
  title?: string;
  author_name?: string[];
  cover_i?: number;
  /** With lang=en, the best English edition (its cover beats a translation's). */
  editions?: { docs?: { cover_i?: number; language?: string[] }[] };
  number_of_pages_median?: number;
  subject?: string[];
};

type GVolume = {
  id: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    pageCount?: number;
    categories?: string[];
    imageLinks?: { thumbnail?: string; smallThumbnail?: string };
  };
};

async function searchOpenLibrary(q: string, signal: AbortSignal): Promise<Found[]> {
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "15");
  url.searchParams.set("lang", "en");
  url.searchParams.set("fields", `key,title,author_name,cover_i,number_of_pages_median,subject,${OL_FIELDS}`);
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Open Library ${res.status}`);
  const data: { docs?: OlDoc[] } = await res.json();
  return (data.docs ?? [])
    .filter((d) => d.title)
    .map((d) => ({
      source: "openlibrary" as const,
      source_id: d.key.replace("/works/", ""),
      title: clean(d.title, 300),
      author: clean(d.author_name?.slice(0, 2).join(", "), 200),
      pages: d.number_of_pages_median && d.number_of_pages_median < 20000 ? d.number_of_pages_median : null,
      cover_url: olCover(d) ? `https://covers.openlibrary.org/b/id/${olCover(d)}-L.jpg` : null,
      genre: genreFrom(d.subject),
      subjects: subjectsFrom(d.subject),
    }));
}

/**
 * Discover's catalogue rows: recent, popular books in English. Open Library
 * is asked for books first published since 2010, most read first; only if
 * there aren't enough does it widen to older ones. Study guides, summaries
 * and box sets are left out, and no author fills the row on their own.
 */
export async function discoverBooks(q: string, signal: AbortSignal): Promise<Found[]> {
  const ask = async (since: number | null) => {
    const url = new URL("https://openlibrary.org/search.json");
    url.searchParams.set("q", `${q} language:eng${since ? ` first_publish_year:[${since} TO *]` : ""}`);
    url.searchParams.set("sort", "readinglog");
    url.searchParams.set("limit", "40");
    url.searchParams.set("lang", "en");
    url.searchParams.set("fields", `key,title,author_name,cover_i,number_of_pages_median,subject,first_publish_year,${OL_FIELDS}`);
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Open Library ${res.status}`);
    const data: { docs?: (OlDoc & { first_publish_year?: number })[] } = await res.json();
    return data.docs ?? [];
  };
  const skip = /study guide|summary|sparknotes|cliffsnotes|workbook|box set|boxed set|collection set|teacher|analysis of/i;
  const pick = (docs: (OlDoc & { first_publish_year?: number })[]) => {
    const perAuthor = new Map<string, number>();
    const out: Found[] = [];
    for (const d of docs) {
      if (!d.title || !d.cover_i || skip.test(d.title)) continue;
      const who = d.author_name?.[0] ?? "";
      const n = perAuthor.get(who) ?? 0;
      if (who && n >= 2) continue;
      perAuthor.set(who, n + 1);
      out.push({
        source: "openlibrary",
        source_id: d.key.replace("/works/", ""),
        title: clean(d.title, 300),
        author: clean(d.author_name?.slice(0, 2).join(", "), 200),
        pages: d.number_of_pages_median && d.number_of_pages_median < 20000 ? d.number_of_pages_median : null,
        cover_url: `https://covers.openlibrary.org/b/id/${olCover(d)}-L.jpg`,
        genre: genreFrom(d.subject),
        subjects: subjectsFrom(d.subject),
      });
    }
    return out;
  };
  let found = pick(await ask(2010));
  if (found.length < 8) {
    const seen = new Set(found.map(key));
    found = [...found, ...pick(await ask(1995)).filter((b) => !seen.has(key(b)))];
  }
  return found.slice(0, 15);
}

/** Google's cover links: force https, drop the page-curl effect, ask for a sharper size. */
function googleCover(link?: string) {
  if (!link) return null;
  return link.replace(/^http:/, "https:").replace("&edge=curl", "").replace("zoom=5", "zoom=1");
}

async function searchGoogle(q: string, signal: AbortSignal): Promise<Found[]> {
  const url = new URL("https://www.googleapis.com/books/v1/volumes");
  url.searchParams.set("q", q);
  url.searchParams.set("maxResults", "15");
  url.searchParams.set("printType", "books");
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_BOOKS_KEY;
  if (apiKey) url.searchParams.set("key", apiKey);
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Google Books ${res.status}`);
  const data: { items?: GVolume[] } = await res.json();
  return (data.items ?? [])
    .filter((v) => v.volumeInfo?.title)
    .map((v) => {
      const i = v.volumeInfo!;
      return {
        source: "google" as const,
        source_id: v.id,
        title: clean(i.title, 300),
        author: clean(i.authors?.slice(0, 2).join(", "), 200),
        pages: i.pageCount && i.pageCount < 20000 ? i.pageCount : null,
        cover_url: googleCover(i.imageLinks?.thumbnail ?? i.imageLinks?.smallThumbnail),
        genre: genreFrom(i.categories),
        subjects: subjectsFrom(i.categories),
      };
    });
}

/**
 * Searches Open Library first. Google Books fills the gaps: when Open Library
 * finds little, or finds books without a cover, Google's matches and covers
 * are used. Either catalogue failing on its own is fine; both failing throws.
 */
export async function searchBooks(q: string, signal: AbortSignal): Promise<Found[]> {
  let ol: Found[] = [];
  let olFailed = false;
  try {
    ol = await searchOpenLibrary(q, signal);
  } catch (e) {
    if (signal.aborted) throw e;
    olFailed = true;
  }

  const coverless = ol.filter((b) => !b.cover_url).length;
  // Open Library misses many Nigerian and African titles and returns lookalikes
  // instead, so ask Google too whenever few results really match.
  const close = ol.filter((b) => matchesQuery(b, q)).length;
  const needGoogle = olFailed || ol.length < 5 || coverless > ol.length / 3 || close < 3;
  let gb: Found[] = [];
  if (needGoogle) {
    try {
      gb = await searchGoogle(q, signal);
    } catch (e) {
      if (signal.aborted) throw e;
      if (olFailed) throw new Error("Both catalogues failed");
    }
  }

  // Borrow Google's cover (and page count) for Open Library books that lack one.
  const gbByKey = new Map(gb.map((b) => [key(b), b]));
  const merged = ol.map((b) => {
    const g = gbByKey.get(key(b));
    return g
      ? { ...b, cover_url: b.cover_url ?? g.cover_url, pages: b.pages ?? g.pages, genre: b.genre ?? g.genre, subjects: [...(b.subjects ?? []), ...(g.subjects ?? [])].slice(0, 30) }
      : b;
  });
  const seen = new Set(merged.map(key));
  for (const g of gb) {
    if (seen.has(key(g))) continue;
    seen.add(key(g));
    merged.push(g);
  }

  // Real matches first, then books with covers, keeping each catalogue's own ranking otherwise.
  return merged
    .map((b, i) => ({ b, i, m: matchesQuery(b, q) }))
    .sort((x, y) => Number(y.m) - Number(x.m) || Number(!x.b.cover_url) - Number(!y.b.cover_url) || x.i - y.i)
    .map((x) => x.b)
    .slice(0, 20);
}

/**
 * Books people have already added to Pagecove that match (including ones added
 * by hand with a cover photo, which the catalogues often miss). Shown first.
 */
export async function searchPagecove(supabase: SupabaseClient, q: string): Promise<Book[]> {
  const safe = q.replace(/[,()*%\\]/g, " ").trim();
  if (safe.length < 2) return [];
  const { data } = await supabase
    .from("books")
    .select(BOOK_COLUMNS)
    .or(`title.ilike.%${safe}%,author.ilike.%${safe}%`)
    .limit(12);
  const found = ((data as Book[] | null) ?? []).filter((b) => matchesQuery(b, q));
  // Catalogue books will show up from the search anyway; ours that they miss matter most.
  return found.sort((a, b) => Number(b.source === "manual") - Number(a.source === "manual") || Number(!a.cover_url) - Number(!b.cover_url)).slice(0, 6);
}

export const pct = (page: number, pages: number | null) => (pages ? Math.min(100, Math.round((page / pages) * 100)) : 0);

/** Books finished this calendar year, for the goal. */
export function finishedThisYear(shelf: ShelfEntry[] | null) {
  if (!shelf?.length) return 0; // also keeps the clock out of the pre-built page
  const y = new Date().getFullYear();
  return shelf.filter((e) => e.status === "read" && e.finished_at && new Date(e.finished_at).getFullYear() === y).length;
}

/** Where you are in a book as a share from 0 to 1, or null if it can't be known. */
export function position(e: Pick<ShelfEntry, "status" | "current_page" | "progress_mode" | "current_percent">, pages: number | null) {
  if (e.status === "read") return 1;
  if (e.progress_mode === "percent") return Number(e.current_percent) / 100;
  return pages ? e.current_page / pages : null;
}

/** 0 to 100 for progress bars. */
export function progressPct(e: ShelfEntry) {
  return Math.round((position(e, e.book.pages) ?? 0) * 100);
}

/** "p. 96 of 280", "p. 96" or "45%". */
export function progressLabel(e: ShelfEntry, withTotal = true) {
  if (e.progress_mode === "percent") return `${Math.round(Number(e.current_percent))}%`;
  return `p. ${e.current_page}${withTotal && e.book.pages ? ` of ${e.book.pages}` : ""}`;
}

/** A note's or reply's place in a book, as a share from 0 to 1 (or null). */
export function pointPosition(page: number | null | undefined, percent: number | null | undefined, pages: number | null) {
  if (percent !== null && percent !== undefined) return Number(percent) / 100;
  return page && pages ? page / pages : null;
}

/** "p. 200" or "45%": a note's place, shown in the reader's own units when we can convert. */
export function pointLabel(page: number | null | undefined, percent: number | null | undefined, pages: number | null, mode: "pages" | "percent" = "pages") {
  if (mode === "percent" && page && pages && (percent === null || percent === undefined)) return `${Math.max(1, Math.round((page / pages) * 100))}%`;
  if (mode === "pages" && percent !== null && percent !== undefined && pages) return `p. ${Math.max(1, Math.round((Number(percent) / 100) * pages))}`;
  if (percent !== null && percent !== undefined) return `${Math.round(Number(percent))}%`;
  return `p. ${page}`;
}
