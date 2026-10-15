/*
 * The demo account ("Lulu") for showing Pagecove off. The admin's phone looks
 * up each book in the catalogues (so the covers are real), then the database
 * builds the account around them: see supabase/migrations/*_demo_account.sql.
 */

import { searchBooks, type Found } from "./books";
import { supabaseBrowser } from "./supabase/client";

/** The books the demo uses. The keys are the ones the database expects. */
export const DEMO_BOOKS: Record<string, { title: string; author: string; pages: number; genre: string }> = {
  fw: { title: "Fourth Wing", author: "Rebecca Yarros", pages: 528, genre: "Fantasy" },
  am: { title: "Americanah", author: "Chimamanda Ngozi Adichie", pages: 588, genre: "Literary" },
  fs: { title: "Funny Story", author: "Emily Henry", pages: 400, genre: "Romance" },
  os: { title: "Onyx Storm", author: "Rebecca Yarros", pages: 544, genre: "Fantasy" },
  wo: { title: "The Women", author: "Kristin Hannah", pages: 480, genre: "Historical" },
  ba: { title: "Babel", author: "R. F. Kuang", pages: 560, genre: "Fantasy" },
  ja: { title: "James", author: "Percival Everett", pages: 320, genre: "Literary" },
  yf: { title: "Yellowface", author: "R. F. Kuang", pages: 336, genre: "Literary" },
  rb: { title: "Remarkably Bright Creatures", author: "Shelby Van Pelt", pages: 368, genre: "Literary" },
  bl: { title: "Book Lovers", author: "Emily Henry", pages: 384, genre: "Romance" },
  tt: { title: "Tomorrow, and Tomorrow, and Tomorrow", author: "Gabrielle Zevin", pages: 416, genre: "Literary" },
  eh: { title: "The Seven Husbands of Evelyn Hugo", author: "Taylor Jenkins Reid", pages: 400, genre: "Historical" },
  sw: { title: "Stay With Me", author: "Ayobami Adebayo", pages: 304, genre: "Literary" },
  ms: { title: "My Sister, the Serial Killer", author: "Oyinkan Braithwaite", pages: 240, genre: "Thriller" },
  cb: { title: "Children of Blood and Bone", author: "Tomi Adeyemi", pages: 544, genre: "Fantasy" },
  lc: { title: "Lessons in Chemistry", author: "Bonnie Garmus", pages: 400, genre: "Historical" },
  lh: { title: "The Love Hypothesis", author: "Ali Hazelwood", pages: 384, genre: "Romance" },
  hy: { title: "Half of a Yellow Sun", author: "Chimamanda Ngozi Adichie", pages: 448, genre: "Historical" },
  hm: { title: "The Housemaid", author: "Freida McFadden", pages: 336, genre: "Thriller" },
  np: { title: "Normal People", author: "Sally Rooney", pages: 288, genre: "Literary" },
  sp: { title: "The Silent Patient", author: "Alex Michaelides", pages: 336, genre: "Thriller" },
  ek: { title: "Everything I Know About Love", author: "Dolly Alderton", pages: 352, genre: "Memoir" },
  tf: { title: "Things Fall Apart", author: "Chinua Achebe", pages: 209, genre: "Classic" },
  if: { title: "Iron Flame", author: "Rebecca Yarros", pages: 640, genre: "Fantasy" },
  hp: { title: "Happy Place", author: "Emily Henry", pages: 400, genre: "Romance" },
  ac: { title: "A Court of Thorns and Roses", author: "Sarah J. Maas", pages: 432, genre: "Fantasy" },
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Picks the catalogue entry that is really this book, with a cover. */
function pick(found: Found[], want: { title: string; author: string }): Found | null {
  const t = norm(want.title);
  const surname = norm(want.author.split(" ").pop() ?? "");
  const same = (f: Found) => norm(f.title).startsWith(t) && norm(f.author ?? "").includes(surname);
  return found.find((f) => same(f) && f.cover_url) ?? found.find(same) ?? null;
}

/**
 * Looks up every demo book (a few at a time, so the catalogues don't mind),
 * then asks the database to build the account. Returns Lulu's email, or an error.
 */
export async function createDemo(password: string, onProgress: (done: number, total: number) => void): Promise<{ email?: string; covers?: number; total?: number; error?: string }> {
  const keys = Object.keys(DEMO_BOOKS);
  const books: Record<string, unknown> = {};
  let done = 0;
  for (let i = 0; i < keys.length; i += 4) {
    await Promise.all(
      keys.slice(i, i + 4).map(async (k) => {
        const want = DEMO_BOOKS[k];
        let f: Found | null = null;
        try {
          const ctl = new AbortController();
          const t = setTimeout(() => ctl.abort(), 15000);
          f = pick(await searchBooks(`${want.title} ${want.author}`, ctl.signal), want);
          // No cover that time: try the title alone, which finds other editions.
          if (!f?.cover_url) {
            const again = pick(await searchBooks(want.title, ctl.signal), want);
            if (again?.cover_url) f = again;
          }
          clearTimeout(t);
        } catch {}
        books[k] = f
          ? { ...f, title: f.title || want.title, author: f.author || want.author, pages: f.pages ?? want.pages, genre: f.genre ?? want.genre }
          : { source: "manual", title: want.title, author: want.author, pages: want.pages, genre: want.genre };
        onProgress(++done, keys.length);
      }),
    );
  }
  const { data, error } = await supabaseBrowser().rpc("admin_demo_create", { p_books: books, p_password: password });
  if (error)
    return {
      error: /function|schema cache/i.test(error.message)
        ? "The database needs the demo account step first (demo-account.sql)."
        : error.message.includes("8 characters")
          ? "The password needs at least 8 characters."
          : "Couldn't make the demo. Try again.",
    };
  const covers = Object.values(books).filter((b) => (b as { cover_url?: string | null }).cover_url).length;
  return { email: data as string, covers, total: keys.length };
}

export async function removeDemo() {
  const { error } = await supabaseBrowser().rpc("admin_demo_remove");
  return error ? "Couldn't remove the demo. Try again." : null;
}

export async function demoStatus(): Promise<{ email: string; username: string } | null | "missing"> {
  const { data, error } = await supabaseBrowser().rpc("admin_demo_status");
  if (error) return "missing";
  return ((data as { email: string; username: string }[] | null) ?? [])[0] ?? null;
}
