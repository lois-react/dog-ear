/*
 * Ebook files are kept on this device (IndexedDB), and up to 3 per person are
 * also saved privately to your account (Supabase storage, see
 * *_ebook_files.sql), so they follow you to a new phone. Your place, quotes
 * and notes sync through the database as usual. Everything on the device is
 * keyed by account, so two people sharing a phone stay apart.
 */

import { supabaseBrowser } from "./supabase/client";

export type EbookKind = "epub" | "pdf";

export type Ebook = {
  key: string; // `${userId}:${bookId}`
  userId: string;
  bookId: string;
  kind: EbookKind;
  name: string;
  size: number;
  added: string;
  blob: Blob;
};

/** Where you are in the file, for picking up exactly where you left off. */
export type Place = {
  key: string;
  cfi?: string; // EPUB position
  page?: number; // PDF page
  percent: number; // 0 to 100
  locations?: string; // EPUB page map, saved so it's only worked out once
  updated: string;
};

export const MAX_EBOOK_MB = 50;

const DB = "dogear-ebooks";
const FILES = "files"; // details of each file (small, quick to list)
const BYTES = "bytes"; // the file itself, kept apart so listing never loads whole books
const PLACES = "places";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: "key" }).createIndex("user", "userId");
      if (!db.objectStoreNames.contains(PLACES)) db.createObjectStore(PLACES, { keyPath: "key" });
      if (!db.objectStoreNames.contains(BYTES)) db.createObjectStore(BYTES, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Close Pagecove in your other tabs, then try again."));
  });
}

async function run<T>(store: string | string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => IDBRequest | void): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx);
    tx.oncomplete = () => {
      db.close();
      resolve((req ? req.result : undefined) as T);
    };
    // Safari can abort a save without an error event (for example when space runs out).
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error("The save didn't finish."));
    };
  });
}

export const ebookKey = (userId: string, bookId: string) => `${userId}:${bookId}`;

export function kindOf(file: File): EbookKind | null {
  const n = file.name.toLowerCase();
  if (file.type === "application/epub+zip" || n.endsWith(".epub")) return "epub";
  if (file.type === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  return null;
}

export async function saveEbook(userId: string, bookId: string, file: File, kind: EbookKind) {
  // Ask the browser to keep these files even when space runs low.
  try {
    await navigator.storage?.persist?.();
  } catch {}
  const key = ebookKey(userId, bookId);
  // Keep the bytes themselves, not the picked file: on iPhone and iPad the picked
  // file can point at a temporary copy that Safari later throws away.
  const data = await file.arrayBuffer();
  const info: Omit<Ebook, "blob"> = { key, userId, bookId, kind, name: file.name, size: file.size, added: new Date().toISOString() };
  await run([FILES, BYTES], "readwrite", (tx) => {
    tx.objectStore(BYTES).put({ key, data, type: file.type || (kind === "pdf" ? "application/pdf" : "application/epub+zip") });
    tx.objectStore(FILES).put(info);
  });
  // Check it really landed before saying it's saved.
  const back = await run<number>(BYTES, "readonly", (tx) => tx.objectStore(BYTES).count(key));
  if (!back) throw new Error("The file didn't save on this device.");
}

type Stored = Omit<Ebook, "blob"> & { blob?: Blob };

export async function getEbook(userId: string, bookId: string): Promise<Ebook | undefined> {
  const key = ebookKey(userId, bookId);
  try {
    const [info, bytes] = await Promise.all([
      run<Stored | undefined>(FILES, "readonly", (tx) => tx.objectStore(FILES).get(key)),
      run<{ data: ArrayBuffer; type: string } | undefined>(BYTES, "readonly", (tx) => tx.objectStore(BYTES).get(key)),
    ]);
    if (!info) return undefined;
    // Files saved before this change kept the picked file itself.
    const blob = bytes ? new Blob([bytes.data], { type: bytes.type }) : info.blob;
    return blob ? { ...info, blob } : undefined;
  } catch (e) {
    console.error("Couldn't read the ebook", e);
    return undefined;
  }
}

/** Your files on this device. */
export async function listEbooks(userId: string): Promise<Omit<Ebook, "blob">[]> {
  try {
    const keys = await run<IDBValidKey[]>(FILES, "readonly", (tx) => tx.objectStore(FILES).index("user").getAllKeys(userId));
    const all = await Promise.all(keys.map((k) => run<Stored | undefined>(FILES, "readonly", (tx) => tx.objectStore(FILES).get(k))));
    return all
      .filter((e): e is Stored => !!e)
      .map((e) => ({ key: e.key, userId: e.userId, bookId: e.bookId, kind: e.kind, name: e.name, size: e.size, added: e.added }));
  } catch (e) {
    console.error("Couldn't list ebooks", e);
    return [];
  }
}

export async function removeEbook(userId: string, bookId: string) {
  const key = ebookKey(userId, bookId);
  await run([FILES, BYTES, PLACES], "readwrite", (tx) => {
    for (const s of [FILES, BYTES, PLACES]) tx.objectStore(s).delete(key);
  });
}

export const getPlace = (userId: string, bookId: string) =>
  run<Place | undefined>(PLACES, "readonly", (tx) => tx.objectStore(PLACES).get(ebookKey(userId, bookId))).catch(() => undefined);

// One save at a time, so quick page turns can't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

export function savePlace(userId: string, bookId: string, patch: Partial<Omit<Place, "key" | "updated">>) {
  const key = ebookKey(userId, bookId);
  const next = queue.then(async () => {
    const old = await getPlace(userId, bookId);
    await run(PLACES, "readwrite", (tx) => tx.objectStore(PLACES).put({ percent: 0, ...old, ...patch, key, updated: new Date().toISOString() }));
  });
  queue = next.catch(() => {});
  return next;
}

export const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** Title, author, cover and length from the file itself, to fill in the book's details. */
export async function readDetails(
  file: File,
  kind: EbookKind,
): Promise<{ title: string; author: string; pages: number | null; cover: Blob | null }> {
  const fallback = file.name
    .replace(/\.(epub|pdf)$/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  if (kind === "pdf") {
    const pdfjs = await loadPdfjs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const meta = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
    const pages = doc.numPages;
    await doc.destroy();
    return { title: meta?.Title?.trim() || fallback, author: meta?.Author?.trim() || "", pages, cover: null };
  }
  const ePub = (await import("epubjs")).default;
  const book = ePub(await file.arrayBuffer());
  try {
    const meta = await book.loaded.metadata;
    let cover: Blob | null = null;
    try {
      const url = await book.coverUrl();
      if (url) cover = await (await fetch(url)).blob();
    } catch {}
    return { title: meta.title?.trim() || fallback, author: meta.creator?.trim() || "", pages: null, cover };
  } finally {
    // Let it finish reading the rest (contents, display options) before closing it.
    book.ready.catch(() => {}).finally(() => book.destroy());
  }
}

export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/reader/pdf.worker.min.mjs";
  return pdfjs;
}

/** Your exact place in a book as saved to your account, so other devices can pick it up. */
export type ServerPlace = { cfi: string; percent: number | null; updated: string };

export async function getServerPlace(bookId: string): Promise<ServerPlace | null> {
  const { data } = await supabaseBrowser().from("reading_places").select("cfi, percent, updated_at").eq("book_id", bookId).maybeSingle();
  return data ? { cfi: data.cfi, percent: data.percent === null ? null : Number(data.percent), updated: data.updated_at } : null;
}

export async function saveServerPlace(userId: string, bookId: string, cfi: string, percent: number | null) {
  await supabaseBrowser()
    .from("reading_places")
    .upsert({ user_id: userId, book_id: bookId, cfi, percent: percent === null ? null : Math.round(percent * 100) / 100, updated_at: new Date().toISOString() });
}

/* ---------- Saved to your account ---------- */

export const ACCOUNT_BOOKS = 3;
export const ACCOUNT_MAX_MB = 25;
const BUCKET = "ebooks";

export type CloudEbook = { book_id: string; kind: EbookKind; name: string; size: number; path: string; created_at: string };

/** Why a book stayed on this device only (or "saved"). */
export type CloudResult = "saved" | "limit" | "full" | "too_big" | "unavailable" | "error";

export async function cloudList(): Promise<CloudEbook[] | null> {
  const { data, error } = await supabaseBrowser().from("ebook_files").select("book_id, kind, name, size, path, created_at").order("created_at");
  return error ? null : (data as CloudEbook[]);
}

/** Saves a copy of the file to your account, if there's room. Never throws. */
export async function cloudSave(userId: string, bookId: string, blob: Blob, kind: EbookKind, name: string): Promise<CloudResult> {
  if (blob.size > ACCOUNT_MAX_MB * 1024 * 1024) return "too_big";
  const supabase = supabaseBrowser();
  const path = `${userId}/${bookId}.${kind}`;
  // Reserve the slot first (the database checks the limits), then upload.
  const { error } = await supabase.from("ebook_files").insert({ book_id: bookId, kind, name: name.slice(0, 300) || "book", size: blob.size, path });
  if (error) {
    if (error.code === "23505") return "saved"; // already in your account
    if (/ebook_limit/.test(error.message)) return "limit";
    if (/ebook_storage_full/.test(error.message)) return "full";
    if (/relation|schema cache|does not exist/i.test(error.message)) return "unavailable";
    return "error";
  }
  const up = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { upsert: true, contentType: kind === "pdf" ? "application/pdf" : "application/epub+zip" });
  if (up.error) {
    await supabase.from("ebook_files").delete().eq("book_id", bookId);
    return "error";
  }
  return "saved";
}

/** Fetches a book saved to your account and keeps it on this device too. */
export async function cloudFetch(userId: string, bookId: string): Promise<Ebook | undefined> {
  const supabase = supabaseBrowser();
  const { data: row } = await supabase.from("ebook_files").select("kind, name, size, path").eq("book_id", bookId).maybeSingle();
  if (!row) return undefined;
  const { data: blob, error } = await supabase.storage.from(BUCKET).download(row.path);
  if (error || !blob) return undefined;
  const file = new File([blob], row.name, { type: row.kind === "pdf" ? "application/pdf" : "application/epub+zip" });
  try {
    await saveEbook(userId, bookId, file, row.kind as EbookKind);
  } catch {} // reading still works this time even if the device is out of space
  return { key: ebookKey(userId, bookId), userId, bookId, kind: row.kind as EbookKind, name: row.name, size: row.size, added: new Date().toISOString(), blob: file };
}

/** Removes a book's file from your account (frees a slot). The book, your place and notes stay. */
export async function cloudRemove(bookId: string) {
  const supabase = supabaseBrowser();
  const { data: row } = await supabase.from("ebook_files").select("path").eq("book_id", bookId).maybeSingle();
  if (!row) return null;
  await supabase.storage.from(BUCKET).remove([row.path]);
  const { error } = await supabase.from("ebook_files").delete().eq("book_id", bookId);
  return error ? "Couldn't remove it from your account. Try again." : null;
}

/** A short, friendly line about where the book was saved. */
export function cloudMessage(r: CloudResult, used?: number) {
  switch (r) {
    case "saved":
      return used ? `Saved to your account (${used} of ${ACCOUNT_BOOKS}).` : "Saved to your account.";
    case "limit":
      return `Kept on this device. Your account holds ${ACCOUNT_BOOKS} books: remove one in Settings > Your ebooks to save this one too.`;
    case "too_big":
      return `Kept on this device (books over ${ACCOUNT_MAX_MB} MB stay on the device).`;
    case "full":
      return "Kept on this device (account storage is full for now).";
    default:
      return "Kept on this device.";
  }
}
