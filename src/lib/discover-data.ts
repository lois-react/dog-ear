/*
 * Everything Discover shows, in one place, so it can be prepared ahead of time.
 * Home calls warmDiscover() once things are quiet; the Discover page then finds
 * its rows already on the phone, or joins requests that are still under way.
 */

import { supabaseBrowser } from "./supabase/client";
import { readCache, readFresh, writeCache, writeFresh } from "./cache";
import type { Found, ShelfEntry } from "./books";
import type { Profile } from "./profile";
import { MOODS, SPOTLIGHTS, type TastedBook } from "./taste";
import { prefetchCovers } from "@/components/cover";

export type Tile = TastedBook | (Found & { id?: undefined });
export type Ctx = { userId: string; favIds: string[]; shelf: ShelfEntry[] | null };

// Remembered rows on the phone. Bumped when the rows change, so older picks don't show.
const ROWS = "discover-v3";

// Requests under way, shared by Home's warm-up and the Discover page.
const inFlight = new Map<string, Promise<unknown>>();

/** Runs `load` once per key at a time, keeps the result on the phone, and returns it. */
export function shared<T>(userId: string, key: string, load: () => Promise<T | null>): Promise<T | null> {
  const id = `${userId}:${key}`;
  const running = inFlight.get(id) as Promise<T | null> | undefined;
  if (running) return running;
  const p = load()
    .then((v) => {
      if (v !== null) writeCache(`${ROWS}:${key}`, userId, v);
      return v;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(id));
  inFlight.set(id, p);
  return p;
}

export const cachedRow = <T>(userId: string, key: string) => readCache<T>(`${ROWS}:${key}`, userId);

const rpc = <T>(name: string, args?: Record<string, unknown>): Promise<T | null> =>
  Promise.resolve(
    supabaseBrowser()
      .rpc(name, args)
      .then(({ data, error }) => (error ? null : (data as T))),
  );

export const moodRow = (mood: string) => () => rpc<TastedBook[]>("discover_books", { p_mood: mood });
export const tropeRow = (trope: string) => () => rpc<TastedBook[]>("discover_books", { p_trope: trope });
export const lovedRow = () => rpc<TastedBook[]>("friends_loved");
export const tropeList = () => rpc<{ trope: string }[]>("popular_tropes").then((d) => (d ? d.map((t) => t.trope) : null));

/** Your favourite tropes first. */
export function orderTropes(tropes: string[], favTropes: string[]) {
  const fav = new Set(favTropes.map((t) => t.toLowerCase()));
  return [...tropes].sort((a, b) => Number(fav.has(b.toLowerCase())) - Number(fav.has(a.toLowerCase())));
}

const GENRE_QUERY: Record<string, string> = {
  "Sci-fi": "science fiction",
  "Young adult": "young adult fiction",
  Literary: "literary fiction",
  Classic: "classics",
};

/** A row built from Pagecove's own matches, topped up from the catalogues. */
export type ToppedSpec = { key: string; rpc: () => Promise<TastedBook[] | null>; query: string | null };

/**
 * What each mood searches the catalogues for. Pagecove's own vibe checks come
 * first; while few readers have rated books, these keep every mood full.
 */
const MOOD_QUERY: Record<string, string> = {
  swoony: `subject:"love stories"`,
  funny: `subject:"humorous fiction"`,
  cry: `subject:"grief" fiction`,
  dark: `subject:"horror tales"`,
  cozy: `subject:"cozy mysteries"`,
  short: `subject:"novellas"`,
};

export const moodSpec = (mood: string): ToppedSpec => ({ key: `mood:${mood}`, rpc: moodRow(mood), query: MOOD_QUERY[mood] ?? null });
export const tropeSpec = (trope: string): ToppedSpec => ({
  key: `trope:${trope}`,
  rpc: tropeRow(trope),
  query: `subject:"${trope.toLowerCase().replace(/"/g, "")}"`,
});

export function pickedSpec(p: Profile | null): ToppedSpec | null {
  if (!p || !(p.fav_tropes.length || p.fav_genres.length || p.favourite_books.length)) return null;
  const genre = p.fav_genres[0];
  return {
    key: `picked:${p.fav_tropes.join()}|${p.fav_genres.join()}|${p.favourite_books.join()}`,
    rpc: () => rpc<TastedBook[]>("for_you"),
    query: genre ? `subject:"${GENRE_QUERY[genre] ?? genre.toLowerCase()}"` : null,
  };
}

export function spotlightSpecs(p: Profile | null): (ToppedSpec & { label: string })[] {
  return SPOTLIGHTS.filter((sp) => p?.spotlights.includes(sp.key)).map((sp) => ({
    key: `spot:${sp.key}`,
    label: sp.label,
    rpc: () => rpc<TastedBook[]>("spotlight_books", { p_words: sp.words, p_genre: sp.key === "classics" ? "Classic" : null }),
    query: sp.query,
  }));
}

// Favourites' catalogue ids, looked up once per set of favourites.
const favKeys = new Map<string, Promise<string[]>>();
function favouriteKeys(favIds: string[]) {
  const id = favIds.join();
  if (!favIds.length) return Promise.resolve([]);
  if (!favKeys.has(id))
    favKeys.set(
      id,
      Promise.resolve(
        supabaseBrowser()
          .from("books")
          .select("source, source_id")
          .in("id", favIds)
          .then(({ data }) => ((data as { source: string; source_id: string | null }[]) ?? []).map((b) => `${b.source}:${b.source_id}`)),
      ),
    );
  return favKeys.get(id)!;
}

const bookKey = (b: { source: string; source_id: string | null }) => `${b.source}:${b.source_id}`;

/**
 * Pagecove's own matches first, topped up from the shared catalogue search when
 * there are few. Never suggests your favourites or books already on your shelf.
 * `onEarly` gets Pagecove's own matches as soon as they arrive.
 */
export async function buildTopped(spec: ToppedSpec, ctx: Ctx, onEarly?: (own: Tile[]) => void): Promise<Tile[]> {
  const catKey = `catalogue-v3:${spec.query}`;
  const saved = spec.query ? readFresh<Found[]>(catKey, ctx.userId, 24 * 3600e3) : null;
  const search =
    spec.query && !saved
      ? fetch(`/api/catalogue?v=3&q=${encodeURIComponent(spec.query)}`)
          .then((r) => (r.ok ? (r.json() as Promise<Found[]>) : []))
          .then((found) => {
            if (found.length) writeFresh(catKey, ctx.userId, found);
            return found;
          })
          .catch(() => [] as Found[])
      : Promise.resolve(saved ?? []);
  const [mine, favs] = await Promise.all([spec.rpc(), favouriteKeys(ctx.favIds)]);
  const skip = new Set([...(ctx.shelf ?? []).map((e) => bookKey(e.book)), ...favs]);
  const own = (mine ?? []).filter((b) => !skip.has(bookKey(b)));
  if (own.length) onEarly?.(own);
  const more = own.length < 6 ? await search : [];
  own.forEach((b) => skip.add(bookKey(b)));
  return [...own, ...more.filter((f) => !skip.has(bookKey(f))).slice(0, 12 - own.length)];
}

let warmedAt = 0;

/** Prepares every Discover row in the background (at most every few minutes). */
export async function warmDiscover(ctx: Ctx, profile: Profile) {
  if (Date.now() - warmedAt < 5 * 60e3) return;
  warmedAt = Date.now();
  const u = ctx.userId;
  const topped = [pickedSpec(profile), ...spotlightSpecs(profile)].filter((s): s is ToppedSpec => !!s);
  let tropes: string[] = [];
  const topUp = (spec: ToppedSpec) => shared(u, spec.key, () => buildTopped(spec, ctx));
  const rows = await Promise.all([
    topUp(moodSpec("swoony")),
    shared(u, "loved", lovedRow),
    shared(u, "tropes", tropeList).then((t) => {
      tropes = orderTropes(t ?? [], profile.fav_tropes);
      return tropes[0] ? topUp(tropeSpec(tropes[0])) : null;
    }),
    ...topped.map((s) => shared(u, s.key, () => buildTopped(s, ctx))),
  ]);
  // The first covers of each row, so Discover opens with its pictures ready.
  prefetchCovers(rows.flatMap((r) => (Array.isArray(r) ? (r as { cover_url?: string | null }[]).slice(0, 5).map((b) => b.cover_url) : [])));
  // Then, gently, the other moods and the next few tropes, so tapping them is instant.
  for (const m of MOODS.map((x) => x.key).filter((k) => k !== "swoony")) await topUp(moodSpec(m));
  for (const t of tropes.slice(1, 4)) await topUp(tropeSpec(t));
}
