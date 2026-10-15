/*
 * Ebook files live only on this device (IndexedDB), never on the server.
 * Your place, quotes and notes still sync through the database as usual.
 * Everything is keyed by account, so two people sharing a phone stay apart.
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
