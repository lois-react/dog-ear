"use client";

import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { BOOK_COLUMNS, type Book, type Found, type ShelfEntry, type Status } from "@/lib/books";
import { useProfile } from "./profile-provider";
import { readCache, writeCache } from "@/lib/cache";

type Result = { error: string | null };

type Ctx = {
  /** Your shelf, newest change first. null while loading. */
  shelf: ShelfEntry[] | null;
  entry: (bookId: string) => ShelfEntry | undefined;
  /** Saves a search result into Pagecove (once) and returns its id. */
  saveFound: (found: Found) => Promise<{ id: string } | { error: string }>;
  /** Loads any book by id, from the shelf or the catalogue. */
  loadBook: (bookId: string) => Promise<Book | null>;
  setStatus: (book: Book, status: Status) => Promise<Result>;
  /** Moves your page. Reaching the last page marks the book Finished. */
  setPage: (book: Book, page: number) => Promise<Result & { finished: boolean }>;
  setPages: (book: Book, pages: number) => Promise<Result>;
  addManual: (b: { title: string; author: string; pages: number | null; genre: string | null; cover: Blob | null; status?: Status }) => Promise<string | null>;
  remove: (bookId: string) => Promise<Result>;
  setRating: (book: Book, rating: number | null) => Promise<Result>;
  /** Moves your percent (Kindle and ebooks). 100% marks the book Finished. */
  setPercent: (book: Book, percent: number) => Promise<Result & { finished: boolean }>;
  /** Switch between tracking by pages and by percent, keeping your place. */
  setMode: (book: Book, mode: "pages" | "percent") => Promise<Result>;
  setHidden: (book: Book, hidden: boolean) => Promise<Result>;
  /** Fetch your shelf again (after an import). */
  reload: () => Promise<void>;
};

const ShelfContext = createContext<Ctx | null>(null);

export function useShelf() {
  const ctx = use(ShelfContext);
  if (!ctx) throw new Error("useShelf must be used inside ShelfProvider");
  return ctx;
}

const ENTRY_COLUMNS = `status, current_page, progress_mode, current_percent, hidden, rating, started_at, finished_at, updated_at, book:books(${BOOK_COLUMNS})`;
const SAVE_FAILED = "Couldn't save. Check your connection and try again.";

/** Loads your shelf once and keeps every screen in step when it changes. */
export function ShelfProvider({ children }: { children: ReactNode }) {
  const supabase = supabaseBrowser();
  const { userId } = useProfile();
  const [shelf, setShelf] = useState<ShelfEntry[] | null>(null);
  const [extra, setExtra] = useState<Record<string, Book>>({}); // books opened but not on the shelf

  const reload = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("user_books").select(ENTRY_COLUMNS).eq("user_id", userId).order("updated_at", { ascending: false });
    // Offline or a hiccup: keep what we have rather than showing an empty shelf.
    if (error) setShelf((s) => s ?? []);
    else setShelf((data as unknown as ShelfEntry[]) ?? []);
  }, [supabase, userId]);

  useEffect(() => {
    if (!userId) return;
    // Show the shelf remembered on this phone at once, then refresh it.
    const cached = readCache<ShelfEntry[]>("shelf", userId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the phone, then the server
    if (cached) setShelf(cached);
    reload();
  }, [userId, reload]);

  useEffect(() => {
    if (userId && shelf) writeCache("shelf", userId, shelf);
  }, [userId, shelf]);

  const byId = useMemo(() => new Map((shelf ?? []).map((e) => [e.book.id, e])), [shelf]);
  const entry = useCallback((id: string) => byId.get(id), [byId]);

  // Replace (or add) one entry, moving it to the front like the database order.
  const put = (e: ShelfEntry) => setShelf((s) => [e, ...(s ?? []).filter((x) => x.book.id !== e.book.id)]);

  // Updates the entry if the book is already on your shelf, otherwise adds it.
  const write = useCallback(
    async (book: Book, patch: Partial<Omit<ShelfEntry, "book">>): Promise<Result> => {
      const exists = byId.has(book.id);
      const { data, error } = exists
        ? await supabase.from("user_books").update(patch).eq("user_id", userId).eq("book_id", book.id).select(ENTRY_COLUMNS).single()
        : await supabase
            .from("user_books")
            .insert({ user_id: userId, book_id: book.id, status: "want", ...patch })
            .select(ENTRY_COLUMNS)
            .single();
      if (error || !data) return { error: SAVE_FAILED };
      put(data as unknown as ShelfEntry);
      return { error: null };
    },
    [supabase, userId, byId],
  );

  const saveFound = useCallback<Ctx["saveFound"]>(
    async (f) => {
      const find = () =>
        supabase.from("books").select(BOOK_COLUMNS).eq("source", f.source).eq("source_id", f.source_id!).maybeSingle();
      const keep = (b: Book) => {
        setExtra((x) => ({ ...x, [b.id]: b }));
        return { id: b.id };
      };
      // Someone may already have added it.
      const found = await find();
      if (found.data) return keep(found.data as Book);
      let row: Partial<Found> = f;
      let res = await supabase.from("books").insert(row).select(BOOK_COLUMNS).single();
      // A database that hasn't had the latest setup step yet has no subjects column.
      if (res.error && /subjects/.test(res.error.message)) {
        row = { ...f };
        delete row.subjects;
        res = await supabase.from("books").insert(row).select(BOOK_COLUMNS).single();
      }
      if (res.data) return keep(res.data as Book);
      // Added by someone else at the same moment.
      if (res.error?.code === "23505") {
        const again = await find();
        if (again.data) return keep(again.data as Book);
      }
      console.error("Couldn't save book", res.error ?? found.error);
      return { error: (res.error ?? found.error)?.message ?? "Unknown error" };
    },
    [supabase],
  );

  const loadBook = useCallback<Ctx["loadBook"]>(
    async (id) => {
      const known = byId.get(id)?.book ?? extra[id];
      if (known) return known;
      const { data } = await supabase.from("books").select(BOOK_COLUMNS).eq("id", id).maybeSingle();
      if (data) setExtra((x) => ({ ...x, [id]: data as Book }));
      return (data as Book) ?? null;
    },
    [supabase, byId, extra],
  );

  const setStatus = useCallback<Ctx["setStatus"]>(
    async (book, status) => {
      const now = new Date().toISOString();
      const cur = byId.get(book.id);
      const patch: Partial<ShelfEntry> = { status };
      if (status === "read") {
        patch.current_page = book.pages ?? cur?.current_page ?? 0;
        patch.current_percent = 100;
        patch.finished_at = now;
      } else {
        patch.finished_at = null;
      }
      if (status === "want") {
        patch.current_page = 0;
        patch.current_percent = 0;
      }
      if (status === "reading") {
        if (!cur?.started_at) patch.started_at = now;
        if (book.pages && (cur?.current_page ?? 0) >= book.pages) patch.current_page = 0;
        if (Number(cur?.current_percent ?? 0) >= 100) patch.current_percent = 0;
      }
      return write(book, patch);
    },
    [byId, write],
  );

  const setPage = useCallback<Ctx["setPage"]>(
    async (book, page) => {
      const p = Math.max(0, Math.min(book.pages ?? 20000, Math.round(page)));
      const finished = !!book.pages && p >= book.pages;
      const cur = byId.get(book.id);
      const patch: Partial<ShelfEntry> = { current_page: p };
      if (book.pages) patch.current_percent = Math.min(100, Math.round((p / book.pages) * 10000) / 100);
      if (finished) Object.assign(patch, { status: "read", finished_at: new Date().toISOString() });
      else if (!cur || cur.status !== "reading") Object.assign(patch, { status: "reading", started_at: cur?.started_at ?? new Date().toISOString() });
      const r = await write(book, patch);
      return { ...r, finished: finished && !r.error };
    },
    [byId, write],
  );

  const setPages = useCallback<Ctx["setPages"]>(
    async (book, pages) => {
      const { error } = await supabase.rpc("set_book_pages", { p_book: book.id, p_pages: pages });
      if (error) return { error: SAVE_FAILED };
      const updated = { ...book, pages: book.pages ?? pages };
      setShelf((s) => (s ?? []).map((e) => (e.book.id === book.id ? { ...e, book: updated } : e)));
      setExtra((x) => (x[book.id] ? { ...x, [book.id]: updated } : x));
      return { error: null };
    },
    [supabase],
  );

  const addManual = useCallback<Ctx["addManual"]>(
    async ({ title, author, pages, genre, cover, status = "want" }) => {
      if (!userId) return null;
      let cover_url: string | null = null;
      if (cover) {
        const path = `${userId}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from("covers").upload(path, cover, { contentType: "image/jpeg" });
        if (error) return null;
        cover_url = supabase.storage.from("covers").getPublicUrl(path).data.publicUrl;
      }
      const { data, error } = await supabase
        .from("books")
        .insert({ source: "manual", title, author, pages, genre, cover_url })
        .select(BOOK_COLUMNS)
        .single();
      if (error || !data) return null;
      const r = await write(data as Book, { status, current_page: 0, ...(status === "reading" ? { started_at: new Date().toISOString() } : {}) });
      return r.error ? null : (data.id as string);
    },
    [supabase, userId, write],
  );

  const remove = useCallback<Ctx["remove"]>(
    async (bookId) => {
      const { error } = await supabase.from("user_books").delete().eq("user_id", userId).eq("book_id", bookId);
      if (error) return { error: SAVE_FAILED };
      const gone = byId.get(bookId)?.book;
      if (gone) setExtra((x) => ({ ...x, [bookId]: gone }));
      setShelf((s) => (s ?? []).filter((e) => e.book.id !== bookId));
      return { error: null };
    },
    [supabase, userId, byId],
  );

  const setRating = useCallback<Ctx["setRating"]>((book, rating) => write(book, { rating }), [write]);

  const setPercent = useCallback<Ctx["setPercent"]>(
    async (book, percent) => {
      const v = Math.max(0, Math.min(100, Math.round(percent * 100) / 100));
      const finished = v >= 100;
      const cur = byId.get(book.id);
      const patch: Partial<ShelfEntry> = { current_percent: v, progress_mode: "percent" };
      if (book.pages) patch.current_page = Math.round((v / 100) * book.pages);
      if (finished) Object.assign(patch, { status: "read", finished_at: new Date().toISOString() });
      else if (!cur || cur.status !== "reading") Object.assign(patch, { status: "reading", started_at: cur?.started_at ?? new Date().toISOString() });
      const r = await write(book, patch);
      return { ...r, finished: finished && !r.error };
    },
    [byId, write],
  );

  const setMode = useCallback<Ctx["setMode"]>(
    (book, mode) => {
      const cur = byId.get(book.id);
      const patch: Partial<ShelfEntry> = { progress_mode: mode };
      if (cur && book.pages) {
        if (mode === "percent") patch.current_percent = Math.min(100, Math.round((cur.current_page / book.pages) * 10000) / 100);
        else patch.current_page = Math.round((Number(cur.current_percent) / 100) * book.pages);
      }
      return write(book, patch);
    },
    [byId, write],
  );

  const setHidden = useCallback<Ctx["setHidden"]>((book, hidden) => write(book, { hidden }), [write]);

  return (
    <ShelfContext value={{ shelf, entry, saveFound, loadBook, setStatus, setPage, setPages, addManual, remove, setRating, setPercent, setMode, setHidden, reload }}>
      {children}
    </ShelfContext>
  );
}
