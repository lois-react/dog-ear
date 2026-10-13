/*
 * Ebook files live only on this phone (IndexedDB), never on the server.
 * Your place, quotes and notes still sync through the database as usual.
 * Everything is keyed by account, so two people sharing a phone stay apart.
 */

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
const FILES = "files";
const PLACES = "places";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: "key" }).createIndex("user", "userId");
      if (!db.objectStoreNames.contains(PLACES)) db.createObjectStore(PLACES, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => {
      db.close();
      resolve(req.result as T);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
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
  const e: Ebook = {
    key: ebookKey(userId, bookId),
    userId,
    bookId,
    kind,
    name: file.name,
    size: file.size,
    added: new Date().toISOString(),
    blob: file,
  };
  await run(FILES, "readwrite", (s) => s.put(e));
}

export const getEbook = (userId: string, bookId: string) =>
  run<Ebook | undefined>(FILES, "readonly", (s) => s.get(ebookKey(userId, bookId))).catch(() => undefined);

/** Your files on this phone. */
export async function listEbooks(userId: string): Promise<Omit<Ebook, "blob">[]> {
  try {
    const all = await run<Ebook[]>(FILES, "readonly", (s) => s.index("user").getAll(userId));
    return all.map((e) => ({ key: e.key, userId: e.userId, bookId: e.bookId, kind: e.kind, name: e.name, size: e.size, added: e.added }));
  } catch {
    return [];
  }
}

export async function removeEbook(userId: string, bookId: string) {
  const key = ebookKey(userId, bookId);
  await run(FILES, "readwrite", (s) => s.delete(key));
  await run(PLACES, "readwrite", (s) => s.delete(key));
}

export const getPlace = (userId: string, bookId: string) =>
  run<Place | undefined>(PLACES, "readonly", (s) => s.get(ebookKey(userId, bookId))).catch(() => undefined);

// One save at a time, so quick page turns can't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

export function savePlace(userId: string, bookId: string, patch: Partial<Omit<Place, "key" | "updated">>) {
  const key = ebookKey(userId, bookId);
  const next = queue.then(async () => {
    const old = await getPlace(userId, bookId);
    await run(PLACES, "readwrite", (s) => s.put({ percent: 0, ...old, ...patch, key, updated: new Date().toISOString() }));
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
    book.destroy();
  }
}

export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/reader/pdf.worker.min.mjs";
  return pdfjs;
}
