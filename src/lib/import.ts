/*
 * Reading Goodreads and StoryGraph export files (CSV) in the browser.
 * Goodreads: My Books > Import and export > Export library.
 * StoryGraph: Manage account > Export StoryGraph library.
 */

export type ImportRow = {
  title: string;
  author: string;
  pages: number | null;
  isbn: string | null;
  cover_url: string | null;
  status: "reading" | "want" | "read" | "dnf";
  rating: number | null;
  finished_at: string | null;
};

/** A small CSV reader: quoted fields, commas and line breaks inside quotes, "" escapes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim()));
}

// Goodreads writes ISBNs like ="9780141439518".
const cleanIsbn = (s: string | undefined) => {
  const v = (s ?? "").replace(/[^0-9Xx]/g, "");
  return v.length === 10 || v.length === 13 ? v : null;
};

// "2024/03/02" or "2024-03-02" -> ISO date, or null.
const cleanDate = (s: string | undefined) => {
  const m = (s ?? "").match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
};

const STATUS: Record<string, ImportRow["status"]> = {
  read: "read",
  "currently-reading": "reading",
  "to-read": "want",
  "did-not-finish": "dnf",
  paused: "reading",
};

export function readExport(text: string): { app: "Goodreads" | "StoryGraph"; rows: ImportRow[] } | null {
  const table = parseCsv(text.replace(/^﻿/, ""));
  if (table.length < 2) return null;
  const head = table[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name.toLowerCase());
  const get = (r: string[], name: string) => {
    const i = col(name);
    return i >= 0 ? (r[i] ?? "").trim() : "";
  };

  const isGoodreads = col("exclusive shelf") >= 0;
  const isStoryGraph = col("read status") >= 0;
  if (!isGoodreads && !isStoryGraph) return null;

  const rows = table.slice(1).map((r): ImportRow => {
    const rating = Number(isGoodreads ? get(r, "My Rating") : get(r, "Star Rating"));
    const pages = Number(get(r, "Number of Pages"));
    return {
      title: get(r, "Title").slice(0, 300),
      author: (isGoodreads ? get(r, "Author") : get(r, "Authors").split(",")[0]).slice(0, 200),
      pages: pages > 0 && pages <= 20000 ? Math.round(pages) : null,
      isbn: isGoodreads ? (cleanIsbn(get(r, "ISBN13")) ?? cleanIsbn(get(r, "ISBN"))) : cleanIsbn(get(r, "ISBN/UID")),
      cover_url: null,
      status: STATUS[(isGoodreads ? get(r, "Exclusive Shelf") : get(r, "Read Status")).toLowerCase()] ?? "want",
      rating: rating > 0 ? Math.min(5, Math.round(rating * 2) / 2) : null,
      finished_at: cleanDate(isGoodreads ? get(r, "Date Read") : get(r, "Last Date Read")),
    };
  });
  return { app: isGoodreads ? "Goodreads" : "StoryGraph", rows: rows.filter((r) => r.title) };
}

/** Finds Open Library covers by ISBN, a few at a time. Books without one keep the plain cover. */
export async function findCovers(rows: ImportRow[], onProgress: (done: number) => void) {
  let done = 0;
  const queue = rows.filter((r) => r.isbn);
  const probe = (r: ImportRow) =>
    new Promise<void>((resolve) => {
      const url = `https://covers.openlibrary.org/b/isbn/${r.isbn}-L.jpg?default=false`;
      const img = new Image();
      const t = setTimeout(() => resolve(), 4000);
      img.onload = () => {
        if (img.naturalWidth > 10) r.cover_url = url;
        clearTimeout(t);
        resolve();
      };
      img.onerror = () => {
        clearTimeout(t);
        resolve();
      };
      img.src = url;
    }).then(() => onProgress(++done));
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) await probe(queue.shift()!);
  });
  await Promise.all(workers);
}
