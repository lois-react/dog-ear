import type { SupabaseClient } from "@supabase/supabase-js";
import type { Book } from "./books";

export type VibeKey = "swoon" | "spice" | "laughs" | "tears";
export const VIBES: [VibeKey, string][] = [
  ["swoon", "Swoon"],
  ["spice", "Spice"],
  ["laughs", "Laughs"],
  ["tears", "Tears"],
];

export type Vibes = Record<VibeKey, number>;
export type VibeAverage = Vibes & { readers: number };

/** A book with its average vibes, as Discover rows get them. */
export type TastedBook = Book & { readers: number; swoon: number | null; spice: number | null; laughs: number | null; tears: number | null };

export const MOODS = [
  { key: "swoony", label: "Swoony" },
  { key: "funny", label: "Funny" },
  { key: "cry", label: "A good cry" },
  { key: "dark", label: "Dark and spooky" },
  { key: "cozy", label: "Cozy" },
  { key: "short", label: "Short reads" },
] as const;

/** Suggestions when adding a trope. People can also type their own. */
export const COMMON_TROPES = [
  "Enemies to lovers",
  "Friends to lovers",
  "Slow burn",
  "Second chance",
  "Forbidden love",
  "Found family",
  "Small town",
  "Fake dating",
  "Grumpy and sunshine",
  "Coming of age",
  "Family saga",
  "Dark academia",
  "Unreliable narrator",
  "Love triangle",
  "Marriage of convenience",
  "Diaspora",
  "Polygamy",
  "Political intrigue",
  "Magical realism",
  "Cozy",
];

export async function bookVibes(supabase: SupabaseClient, bookId: string): Promise<VibeAverage | null> {
  const { data } = await supabase.rpc("book_vibes", { p_book: bookId });
  const row = (data as (VibeAverage | null)[] | null)?.[0];
  if (!row || !row.readers) return null;
  return { readers: row.readers, swoon: Number(row.swoon), spice: Number(row.spice), laughs: Number(row.laughs), tears: Number(row.tears) };
}

export const starsText = (r: number) => "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "");
