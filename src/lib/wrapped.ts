/*
 * Wrapped: a year or a quarter of your reading, worked out on the phone from
 * your own shelf, sessions, notes and vibes.
 */
import type { Session } from "./stats";
import type { ShelfEntry } from "./books";

export type Period = {
  key: string;
  label: string;
  short: string;
  start: Date;
  end: Date;
  year: number;
  quarter: number | null;
};

/** "2026" for the whole year, "2026-q3" for July to September. */
export function parsePeriod(key: string): Period | null {
  const m = /^(\d{4})(?:-q([1-4]))?$/i.exec(key);
  if (!m) return null;
  const year = Number(m[1]);
  const quarter = m[2] ? Number(m[2]) : null;
  const start = new Date(year, quarter ? (quarter - 1) * 3 : 0, 1);
  const end = new Date(year, quarter ? quarter * 3 : 12, 1);
  return {
    key: quarter ? `${year}-q${quarter}` : String(year),
    label: quarter ? `Q${quarter} ${year}` : String(year),
    short: quarter ? `Q${quarter}` : String(year),
    start,
    end,
    year,
    quarter,
  };
}

/** The periods worth offering today: this year so far, and each quarter that has started. */
export function periodsFor(now: Date) {
  const year = now.getFullYear();
  const q = Math.floor(now.getMonth() / 3) + 1;
  const list = [parsePeriod(String(year))!];
  for (let i = q; i >= 1; i--) list.push(parsePeriod(`${year}-q${i}`)!);
  // Early in the year, last year's Wrapped is still the exciting one.
  if (now.getMonth() === 0) list.unshift(parsePeriod(String(year - 1))!);
  return list;
}

/** Is a Wrapped "fresh"? December and January for the year; the first two weeks after a quarter ends. */
export function freshWrapped(now: Date): Period | null {
  const m = now.getMonth();
  if (m === 11) return parsePeriod(String(now.getFullYear()));
  if (m === 0) return parsePeriod(String(now.getFullYear() - 1));
  if (m % 3 === 0 && now.getDate() <= 14) {
    const q = m / 3; // the quarter that just ended
    return parsePeriod(`${now.getFullYear()}-q${q}`);
  }
  return null;
}

export type VibeRow = {
  book_id: string;
  swoon: number;
  spice: number;
  laughs: number;
  tears: number;
};
export type Line = {
  id: string;
  quote: string | null;
  likes: number;
  book_title: string;
  book_author: string;
  created_at: string;
};
export type Twin = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  shared: ShelfEntry[];
};

export type WrappedInput = {
  period: Period;
  shelf: ShelfEntry[];
  sessions: Session[];
  vibes: VibeRow[];
  tropes: { book_id: string; trope: string }[];
  lines: Line[];
  notes: number;
  twin: Twin | null;
};

const TIME = [
  { key: "morning", from: 5, to: 12, word: "Sunrise", say: "before noon" },
  {
    key: "afternoon",
    from: 12,
    to: 17,
    word: "Afternoon",
    say: "in the afternoon",
  },
  {
    key: "evening",
    from: 17,
    to: 21,
    word: "Golden hour",
    say: "in the early evening",
  },
  { key: "night", from: 21, to: 29, word: "Midnight", say: "after 9pm" },
] as const;

const GENRE_WORD: Record<string, string> = {
  Romance: "Romantic",
  Fantasy: "Dreamer",
  "Sci-fi": "Explorer",
  Mystery: "Detective",
  Thriller: "Thrill seeker",
  Horror: "Brave heart",
  Historical: "Time traveller",
  Literary: "Deep thinker",
  Classic: "Old soul",
  "Young adult": "Free spirit",
  Memoir: "Listener",
  "Non-fiction": "Learner",
  Poetry: "Poet",
};

export const VIBES = [
  { key: "swoon", label: "Swoon" },
  { key: "spice", label: "Spice" },
  { key: "laughs", label: "Laughs" },
  { key: "tears", label: "Tears" },
] as const;

const DAY = 24 * 3600e3;
const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

function top<T>(counts: Map<T, number>) {
  let best: T | null = null;
  let n = 0;
  for (const [k, v] of counts) if (v > n) [best, n] = [k, v];
  return best === null ? null : { key: best, n };
}

export function computeWrapped(i: WrappedInput) {
  const { period } = i;
  const inside = (t: string | null) => !!t && new Date(t) >= period.start && new Date(t) < period.end;

  const finished = i.shelf.filter((e) => e.status === "read" && inside(e.finished_at)).sort((a, b) => a.finished_at!.localeCompare(b.finished_at!));
  const sessions = i.sessions.filter((s) => inside(s.started_at));
  const minutes = sessions.reduce((n, s) => n + s.minutes, 0);
  const pages = finished.reduce((n, e) => n + (e.book.pages ?? 0), 0) || sessions.reduce((n, s) => n + (s.pages || 0), 0);
  const authors = new Set(finished.map((e) => e.book.author).filter(Boolean)).size;

  // Days read and the longest run of days in a row (local midnights, so time zones and clock changes don't matter).
  const midnight = (t: string) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = [...new Set(sessions.map((s) => midnight(s.started_at)))].sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  let prev = 0;
  for (const t of days) {
    run = prev && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = t;
  }

  // Best month: most minutes (or most books finished when nothing was timed).
  const byMonth = new Map<number, number>();
  for (const s of sessions) byMonth.set(new Date(s.started_at).getMonth(), (byMonth.get(new Date(s.started_at).getMonth()) ?? 0) + s.minutes);
  if (!byMonth.size) for (const e of finished) byMonth.set(new Date(e.finished_at!).getMonth(), (byMonth.get(new Date(e.finished_at!).getMonth()) ?? 0) + 1);
  const bestMonthIdx = top(byMonth)?.key ?? null;
  const bestMonth =
    bestMonthIdx === null
      ? null
      : {
          name: new Date(period.year, bestMonthIdx, 1).toLocaleDateString(undefined, { month: "long" }),
          minutes: sessions.filter((s) => new Date(s.started_at).getMonth() === bestMonthIdx).reduce((n, s) => n + s.minutes, 0),
          books: [
            ...new Map(
              [
                ...finished.filter((e) => new Date(e.finished_at!).getMonth() === bestMonthIdx),
                ...sessions
                  .filter((s) => new Date(s.started_at).getMonth() === bestMonthIdx)
                  .map((s) => i.shelf.find((e) => e.book.id === s.book_id))
                  .filter((e): e is ShelfEntry => !!e),
              ].map((e) => [e.book.id, e]),
            ).values(),
          ].slice(0, 5),
        };

  // When and which day you read most.
  const byTime = new Map<(typeof TIME)[number]["key"], number>();
  const byWeekday = new Map<number, number>();
  for (const s of sessions) {
    const d = new Date(s.started_at);
    const h = d.getHours() < 5 ? d.getHours() + 24 : d.getHours();
    const slot = TIME.find((t) => h >= t.from && h < t.to)!;
    byTime.set(slot.key, (byTime.get(slot.key) ?? 0) + s.minutes);
    byWeekday.set(d.getDay(), (byWeekday.get(d.getDay()) ?? 0) + s.minutes);
  }
  const time = TIME.find((t) => t.key === top(byTime)?.key) ?? null;
  const weekday = top(byWeekday);

  // Genres and tropes of what you finished.
  const genres = new Map<string, number>();
  for (const e of finished) if (e.book.genre) genres.set(e.book.genre, (genres.get(e.book.genre) ?? 0) + 1);
  const genre = top(genres)?.key ?? null;
  const finishedIds = new Set(finished.map((e) => e.book.id));
  const tropeCounts = new Map<string, number>();
  for (const t of i.tropes) if (finishedIds.has(t.book_id)) tropeCounts.set(t.trope, (tropeCounts.get(t.trope) ?? 0) + 1);
  const tropes = [...tropeCounts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([t]) => t);

  // Your vibe: the average of each feeling across books you rated.
  const vibeRows = i.vibes.filter((v) => finishedIds.has(v.book_id));
  const vibes = vibeRows.length
    ? VIBES.map((v) => ({
        ...v,
        value: vibeRows.reduce((n, r) => n + Number(r[v.key] ?? 0), 0) / vibeRows.length,
      }))
    : null;
  const mainVibe = vibes ? [...vibes].sort((a, b) => b.value - a.value)[0] : null;

  // Favourite, fastest, longest.
  const favourite =
    [...finished].filter((e) => e.rating).sort((a, b) => Number(b.rating) - Number(a.rating) || b.finished_at!.localeCompare(a.finished_at!))[0] ?? null;
  const timed = finished
    .filter((e) => e.started_at && e.finished_at && e.book.pages)
    .map((e) => ({
      e,
      days: Math.max(1, Math.round((new Date(e.finished_at!).getTime() - new Date(e.started_at!).getTime()) / DAY)),
    }))
    .filter((x) => x.days < 400);
  const fastest = timed.sort((a, b) => a.days - b.days)[0] ?? null;
  const longestBook = [...finished].filter((e) => e.book.pages).sort((a, b) => b.book.pages! - a.book.pages!)[0] ?? null;

  // Your most loved line from this period.
  const line = i.lines.filter((l) => l.quote && inside(l.created_at)).sort((a, b) => b.likes - a.likes || b.created_at.localeCompare(a.created_at))[0] ?? null;

  // A name for how you read.
  const personality = {
    title: `The ${time?.word ?? "Everyday"} ${genre ? (GENRE_WORD[genre] ?? "Bookworm") : "Bookworm"}`,
    why:
      [time ? `Most of your reading happened ${time.say}` : null, genre ? `${genre.toLowerCase()} won your heart` : null].filter(Boolean).join(", and ") + ".",
  };

  return {
    period,
    finished,
    pages,
    minutes,
    hours: Math.round(minutes / 60),
    daysRead: days.length,
    longestStreak: longest,
    authors,
    bestMonth,
    weekday: weekday ? WEEKDAYS[weekday.key] : null,
    personality,
    genre,
    tropes,
    vibes,
    mainVibe,
    favourite,
    fastest,
    longestBook,
    line,
    notes: i.notes,
    twin: i.twin,
    empty: !finished.length && !minutes,
  };
}

export type Wrapped = ReturnType<typeof computeWrapped>;
