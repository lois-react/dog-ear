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

/**
 * Spotlights people can choose in setup. Discover only shows the ones each
 * person picked. Matching uses catalogue subjects and readers' tropes, so it
 * covers books by and about these places and communities.
 */
/**
 * Spotlights people can choose at setup. Discover shows a row only for the ones
 * each person picked. `words` match catalogue subjects and tropes in Pagecove;
 * `query` searches the catalogues when Pagecove doesn't have enough books yet.
 */
export const SPOTLIGHTS: { key: string; label: string; words: string[]; query: string }[] = [
  {
    key: "african",
    label: "African writers & stories",
    words: ["africa", "nigeria", "ghana", "kenya", "south africa", "zimbabwe", "uganda", "senegal", "cameroon", "ethiopia", "somali", "sudan", "rwanda", "tanzania", "igbo", "yoruba", "hausa", "lagos", "biafra", "congo", "malawi", "zambia", "sierra leone", "liberia"], query: `subject:"african fiction"`,
  },
  { key: "caribbean", label: "Caribbean writers & stories", words: ["caribbean", "jamaica", "trinidad", "barbados", "haiti", "cuba", "dominican", "antigua", "grenada", "guyana"], query: `subject:"caribbean fiction"` },
  { key: "black-diaspora", label: "Black diaspora stories", words: ["african american", "black british", "diaspora", "harlem", "civil rights", "windrush"], query: `subject:"african american fiction"` },
  { key: "south-asian", label: "South Asian writers & stories", words: ["india", "pakistan", "bangladesh", "sri lanka", "south asia", "punjab", "bengal", "nepal"], query: `subject:"indic fiction"` },
  { key: "east-asian", label: "East Asian writers & stories", words: ["china", "japan", "korea", "taiwan", "hong kong", "chinese", "japanese", "korean"], query: `subject:"japanese fiction"` },
  { key: "latin-american", label: "Latin American writers & stories", words: ["latin america", "mexico", "brazil", "argentina", "colombia", "chile", "peru", "venezuela", "cuba"], query: `subject:"latin american fiction"` },
  { key: "middle-eastern", label: "Middle Eastern writers & stories", words: ["middle east", "iran", "lebanon", "syria", "egypt", "palestin", "iraq", "arab", "turkey", "persian"], query: `subject:"arabic fiction"` },
  { key: "translated", label: "Translated fiction", words: ["translated", "translation", "translations into english"], query: `subject:"translations into english" fiction` },
  { key: "lgbtq", label: "LGBTQ+ stories", words: ["lgbt", "gay", "lesbian", "queer", "transgender", "bisexual", "nonbinary"], query: `subject:"lgbtq fiction"` },
  { key: "classics", label: "Classics", words: ["classic"], query: `subject:classics fiction` },
];
