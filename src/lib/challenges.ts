import type { ShelfEntry } from "./books";
import type { Session } from "./stats";
import { SPOTLIGHTS } from "./taste";

/** What a challenge can look at: this month's finished books and sessions. */
export type MonthData = {
  finished: (ShelfEntry & { subjects: string[]; tropes: string[] })[];
  sessions: Session[];
};

/** What kind of challenge it is: picks its badge icon and colour. */
export type ChallengeKind =
  | "books"
  | "days"
  | "pages"
  | "short"
  | "spot"
  | "genre"
  | "trope";

/** A book on your shelf with what we know about it, to suggest one that fits. */
export type Candidate = ShelfEntry & { subjects: string[]; tropes: string[] };

export type Challenge = {
  key: string;
  kind: ChallengeKind;
  title: string;
  sub: string;
  goal: number;
  /** Progress so far, and the finished books that counted (for the badge). */
  check: (d: MonthData) => { done: number; books: ShelfEntry[] };
  /** Would finishing this book count? (Challenges about time and pages leave it out.) */
  fits?: (e: Candidate) => boolean;
};

/** "a" or "an", by sound for the usual cases ("an enemies to lovers book", "a romance book"). */
export function article(word: string) {
  return /^[aeiou]/i.test(word) && !/^(uni|use|eu|one)/i.test(word)
    ? "an"
    : "a";
}

type Prefs = {
  fav_genres: string[];
  fav_tropes: string[];
  spotlights: string[];
};

const lower = (s: string) => s.toLowerCase();

function books(goal: number): Challenge {
  return {
    key: `books-${goal}`,
    kind: "books",
    title: `Finish ${goal} books`,
    sub: "Any books at all",
    goal,
    check: (d) => ({ done: d.finished.length, books: d.finished }),
    fits: () => true,
  };
}

const short = (e: ShelfEntry) => !!e.book.pages && e.book.pages < 250;

const GENERAL: Challenge[] = [
  books(2),
  {
    key: "days-10",
    kind: "days",
    title: "Read on 10 different days",
    sub: "Start a reading session, even a short one",
    goal: 10,
    check: (d) => ({
      done: new Set(d.sessions.map((s) => s.started_at.slice(0, 10))).size,
      books: [],
    }),
  },
  {
    key: "pages-500",
    kind: "pages",
    title: "Read 500 pages",
    sub: "Pages logged in reading sessions",
    goal: 500,
    check: (d) => ({
      done: d.sessions.reduce((n, s) => n + (s.pages || 0), 0),
      books: [],
    }),
  },
  {
    key: "short",
    kind: "short",
    title: "Finish a short read",
    sub: "Any book under 250 pages",
    goal: 1,
    check: (d) => {
      const b = d.finished.filter(short);
      return { done: b.length, books: b };
    },
    fits: short,
  },
];

/** Challenges built from your own choices at setup. */
function personal(p: Prefs): Challenge[] {
  const out: Challenge[] = [];
  for (const key of p.spotlights) {
    const s = SPOTLIGHTS.find((x) => x.key === key);
    if (!s) continue;
    const fits = (e: Candidate) =>
      [...e.subjects, ...e.tropes].some((t) =>
        s.words.some((w) => lower(t).includes(w)),
      );
    out.push({
      key: `spot-${s.key}`,
      kind: "spot",
      title: `Read from ${s.label}`,
      sub: "From your spotlight picks",
      goal: 1,
      check: (d) => {
        const b = d.finished.filter(fits);
        return { done: b.length, books: b };
      },
      fits,
    });
  }
  for (const g of p.fav_genres) {
    const fits = (e: ShelfEntry) => e.book.genre === g;
    out.push({
      key: `genre-${g}`,
      kind: "genre",
      title: `Finish ${article(g)} ${g.toLowerCase()} book`,
      sub: "One of your favourite genres",
      goal: 1,
      check: (d) => {
        const b = d.finished.filter(fits);
        return { done: b.length, books: b };
      },
      fits,
    });
  }
  for (const t of p.fav_tropes) {
    const fits = (e: Candidate) => e.tropes.some((x) => lower(x) === lower(t));
    out.push({
      key: `trope-${t}`,
      kind: "trope",
      title: `Read ${article(t)} ${t.toLowerCase()} book`,
      sub: "One of your favourite tropes",
      goal: 1,
      check: (d) => {
        const b = d.finished.filter(fits);
        return { done: b.length, books: b };
      },
      fits,
    });
  }
  return out;
}

/** A small, stable shuffle: the same person gets the same picks all month. */
function seeded<T>(list: T[], seed: number) {
  const a = [...list];
  let s = seed || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 100_000;
  return h;
}

/** This month's three challenges: up to two from your preferences, the rest general. */
export function monthChallenges(
  userId: string,
  prefs: Prefs,
  month: Date,
): Challenge[] {
  const seed = hash(userId) + month.getFullYear() * 12 + month.getMonth();
  const mine = seeded(personal(prefs), seed).slice(0, 2);
  const general = seeded(GENERAL, seed + 7).slice(0, 3 - mine.length);
  return [...mine, ...general];
}

export function monthName(d: Date) {
  return d.toLocaleDateString(undefined, { month: "long" });
}
