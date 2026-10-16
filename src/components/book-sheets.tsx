"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Cover } from "./cover";
import { FormError } from "./form";
import { IconSearch } from "./icons";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { GENRES, STATUS_LABEL, matchesQuery, searchBooks, searchPagecove, type Book, type Found, type ShelfEntry } from "@/lib/books";
import { supabaseBrowser } from "@/lib/supabase/client";
import { shrinkCover } from "@/lib/image";
import { useFinishSheet } from "./taste-sheets";
import { UploadEbookSheet } from "./ebook-sheets";
import { APP_NAME } from "@/config/app";

/* ---------- Find a book (prototype searchSheet) ---------- */

/** `ours`: books already in Pagecove that match (often ones the catalogues miss). */
type SearchState = { kind: "idle" } | { kind: "loading" } | { kind: "error" } | { kind: "done"; results: Found[]; ours: Book[] };

/** Searches the catalogues a moment after typing stops; a newer search cancels the older one. */
export function useBookSearch(q: string) {
  const [state, setState] = useState<SearchState>({ kind: "idle" });
  useEffect(() => {
    const query = q.trim();
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      if (query.length < 2) return setState({ kind: "idle" });
      setState({ kind: "loading" });
      const ours = searchPagecove(supabaseBrowser(), query).catch(() => [] as Book[]);
      try {
        const [results, mine] = await Promise.all([searchBooks(query, ctrl.signal), ours]);
        if (ctrl.signal.aborted) return;
        // Don't list a book twice when it's both ours and in a catalogue.
        const ids = new Set(mine.map((b) => `${b.source}:${b.source_id}`));
        setState({ kind: "done", results: results.filter((f) => !ids.has(`${f.source}:${f.source_id}`)), ours: mine });
      } catch {
        if (ctrl.signal.aborted) return;
        const mine = await ours;
        setState(mine.length ? { kind: "done", results: [], ours: mine } : { kind: "error" });
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);
  return state;
}

export function SearchSheet() {
  const { shelf, saveFound } = useShelf();
  const { openSheet, closeSheet, toast } = useUi();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 350);
    return () => clearTimeout(t);
  }, []);

  const state = useBookSearch(q);

  const onShelf = (f: Found) => shelf?.find((e) => e.book.source === f.source && e.book.source_id === f.source_id);

  function go(id: string) {
    closeSheet();
    router.push(`/book/${id}`);
  }

  async function open(f: Found) {
    const mine = onShelf(f);
    if (mine) return go(mine.book.id);
    setOpening(`${f.source}:${f.source_id}`);
    const res = await saveFound(f);
    setOpening(null);
    if ("id" in res) go(res.id);
    else toast(`Couldn't open that book (${res.error.slice(0, 120)})`);
  }

  const query = q.trim();

  return (
    <>
      <h3 className="text-xl">Find a book</h3>
      <div className="mt-3 flex items-center gap-2.5 rounded-[14px] border border-line bg-card px-3.5">
        <IconSearch className="h-[18px] w-[18px] flex-none text-muted" />
        <input
          ref={inputRef}
          type="text"
          enterKeyHint="search"
          aria-label="Search"
          autoComplete="off"
          placeholder="Title or author"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full border-0 bg-transparent py-[13px] text-base outline-none"
        />
      </div>

      {query.length < 2 && (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => openSheet(<UploadEbookSheet />)}
            className="flex flex-col items-start gap-1.5 rounded-2xl border border-hair bg-card p-3.5 text-left shadow-card"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v5h14v-5" />
            </svg>
            <b className="text-sm font-semibold">Upload an ebook</b>
            <span className="text-[11.5px] leading-snug text-muted">EPUB or PDF, read it here</span>
          </button>
          <button
            type="button"
            onClick={() => openSheet(<AddBookSheet title="" />)}
            className="flex flex-col items-start gap-1.5 rounded-2xl border border-hair bg-card p-3.5 text-left shadow-card"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            <b className="text-sm font-semibold">Add by hand</b>
            <span className="text-[11.5px] leading-snug text-muted">With a photo of the cover</span>
          </button>
        </div>
      )}

      <div className="mt-3.5 flex flex-col gap-2">
        {query.length < 2 &&
          (shelf ?? []).slice(0, 8).map((e) => (
            <ResultRow key={e.book.id} book={e.book} pill={STATUS_LABEL[e.status]} onClick={() => go(e.book.id)} />
          ))}
        {state.kind === "loading" && query.length >= 2 && <p className="py-2 text-[13px] text-muted">Searching…</p>}
        {state.kind === "error" && query.length >= 2 && (
          <p className="py-2 text-[13px] text-muted">Search isn&apos;t responding right now. Try again, or add the book yourself.</p>
        )}
        {state.kind === "done" && query.length >= 2 && !state.ours.some((b) => matchesQuery(b, query)) && !state.results.some((f) => matchesQuery(f, query)) && (
          <button
            type="button"
            onClick={() => openSheet(<AddBookSheet title={query} />)}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-line bg-card p-3 text-left"
          >
            <span className="grid h-[58px] w-[42px] flex-none place-items-center rounded-[4px] bg-soft text-muted">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-sm font-semibold">Not seeing it? Add it with a cover photo</b>
              <span className="block text-xs text-muted">Many Nigerian and African books aren&apos;t in the catalogues yet. Once you add one, everyone on {APP_NAME} can find it.</span>
            </span>
          </button>
        )}
        {state.kind === "done" &&
          query.length >= 2 &&
          state.ours.map((b) => {
            const mine = shelf?.find((e) => e.book.id === b.id);
            return <ResultRow key={b.id} book={b} pill={mine ? STATUS_LABEL[mine.status] : "Open"} onClick={() => go(b.id)} disabled={opening !== null} />;
          })}
        {state.kind === "done" &&
          query.length >= 2 &&
          state.results.map((f) => {
            const mine = onShelf(f);
            const k = `${f.source}:${f.source_id}`;
            return (
              <ResultRow
                key={k}
                book={f}
                pill={opening === k ? "Opening…" : mine ? STATUS_LABEL[mine.status] : "Add"}
                onClick={() => open(f)}
                disabled={opening !== null}
              />
            );
          })}
      </div>

      {query.length >= 2 && (
        <>
          <button type="button" className="linkbtn" onClick={() => openSheet(<AddBookSheet title={query} />)}>
            Can&apos;t find it? Add it yourself
          </button>
          <div>
            <button type="button" className="linkbtn mt-1 text-muted" onClick={() => openSheet(<UploadEbookSheet />)}>
              Have an ebook file? Read it in {APP_NAME}
            </button>
          </div>
        </>
      )}
    </>
  );
}

export function ResultRow({
  book,
  pill,
  onClick,
  disabled,
}: {
  book: { title: string; author: string; cover_url: string | null };
  pill: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-3 rounded-2xl border border-hair bg-card p-2.5 text-left"
    >
      <Cover thumb book={book} className="w-[42px] flex-none" style={{ borderRadius: 4, padding: 4 }} />
      <span className="min-w-0 flex-1">
        <b className="line-clamp-2 block text-sm leading-[1.25] font-semibold">{book.title}</b>
        <span className="block truncate text-xs text-muted">{book.author || "Unknown author"}</span>
      </span>
      <span className="rounded-full bg-soft px-[9px] py-1 text-[11px] font-semibold whitespace-nowrap">{pill}</span>
    </button>
  );
}

/* ---------- Add a book yourself (prototype bookSheet) ---------- */

export function AddBookSheet({ title: initialTitle = "" }: { title?: string }) {
  const { addManual } = useShelf();
  const { closeSheet, toast } = useUi();
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");
  const [genre, setGenre] = useState<string | null>(null);
  const [cover, setCover] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      const blob = await shrinkCover(file);
      setCover(blob);
      setPreview(URL.createObjectURL(blob));
      setError(null);
    } catch {
      setError("That photo couldn't be opened. Try a different one.");
    }
  }

  async function save() {
    if (!title.trim()) return setError("Add the title first.");
    const n = Math.round(Number(pages));
    setSaving(true);
    setError(null);
    const id = await addManual({
      title: title.trim().slice(0, 300),
      author: author.trim().slice(0, 200),
      pages: n >= 1 && n <= 20000 ? n : null,
      genre,
      cover,
    });
    setSaving(false);
    if (!id) return setError("Couldn't add the book. Check your connection and try again.");
    closeSheet();
    router.push(`/book/${id}`);
    toast("Added to Up next");
  }

  return (
    <>
      <h3 className="text-xl">Add a book</h3>

      <span className="field-label">Cover</span>
      <label className="flex cursor-pointer items-center gap-3.5 rounded-[14px] border border-dashed border-muted bg-card p-3 text-sm text-muted">
        <Cover thumb
          book={{ title: preview ? title : "", author: "", cover_url: preview }}
          className="w-11 flex-none"
          style={preview ? undefined : ({ "--c": "#D9CDB4", "--a": "#111" } as React.CSSProperties)}
        />
        <span>{preview ? "Tap to choose a different photo" : "Take a photo of the cover or pick one"}</span>
        <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </label>

      <label className="field-label" htmlFor="bt">
        Title
      </label>
      <input id="bt" className="field" type="text" placeholder="The book's title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="field-label" htmlFor="ba">
        Author
      </label>
      <input id="ba" className="field" type="text" placeholder="Who wrote it" value={author} onChange={(e) => setAuthor(e.target.value)} />
      <label className="field-label" htmlFor="bp">
        Pages
      </label>
      <input
        id="bp"
        className="field"
        type="number"
        inputMode="numeric"
        min={1}
        placeholder="e.g. 300"
        value={pages}
        onChange={(e) => setPages(e.target.value)}
      />

      <span className="field-label">Genre (optional)</span>
      <div className="flex flex-wrap gap-2">
        {GENRES.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={genre === g}
            onClick={() => setGenre(genre === g ? null : g)}
            className={`rounded-full border-[1.5px] px-3.5 py-2 text-[13px] font-medium ${genre === g ? "border-ink bg-ink text-inv" : "border-line bg-card"}`}
          >
            {g}
          </button>
        ))}
      </div>

      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={saving} onClick={save}>
        {saving ? "Adding…" : "Add to Up next"}
      </button>
    </>
  );
}

/* ---------- Update your page (prototype logSheet) ---------- */

export function UpdatePageSheet({ book, entry }: { book: Book; entry: ShelfEntry }) {
  const { setPage, setPages, setPercent } = useShelf();
  const finishSheet = useFinishSheet();
  const { closeSheet, toast } = useUi();
  const byPercent = entry.progress_mode === "percent";
  const [value, setValue] = useState(String(byPercent ? Math.round(Number(entry.current_percent)) : entry.current_page));
  const [total, setTotal] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const max = byPercent ? 100 : (book.pages ?? (Math.round(Number(total)) || 20000));
  const n = Math.max(0, Math.min(max, Math.round(Number(value) || 0)));

  async function save() {
    setSaving(true);
    setError(null);
    if (byPercent) {
      const r = await setPercent(book, n);
      setSaving(false);
      if (r.error) return setError(r.error);
      closeSheet();
      if (r.finished) finishSheet(book);
      else toast("Progress updated");
      return;
    }
    let b = book;
    if (!book.pages) {
      const t = Math.round(Number(total));
      if (t >= 1) {
        const r = await setPages(book, t);
        if (r.error) return (setSaving(false), setError(r.error));
        b = { ...book, pages: t };
      }
    }
    const r = await setPage(b, n);
    setSaving(false);
    if (r.error) return setError(r.error);
    closeSheet();
    if (r.finished) finishSheet(b);
    else toast("Page updated");
  }

  return (
    <>
      <div className="flex items-center gap-3.5">
        <Cover thumb book={book} className="w-12 flex-none" />
        <div className="min-w-0">
          <h3 className="text-xl">{byPercent ? "Update your progress" : "Update your page"}</h3>
          <div className="truncate text-[13px] text-muted">
            {book.title}
            {book.pages ? `, ${book.pages} pages` : ""}
          </div>
        </div>
      </div>

      <div className="mt-[18px] flex items-center justify-center gap-[18px]">
        <Step label={byPercent ? "One percent back" : "One page back"} onClick={() => setValue(String(Math.max(0, n - 1)))}>
          −
        </Step>
        <input
          type="number"
          inputMode="numeric"
          aria-label={byPercent ? "Percent" : "Page"}
          min={0}
          max={max}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-[130px] border-0 bg-transparent p-0 text-center text-[42px] font-bold tracking-[-0.02em] outline-none"
        />
        <Step label={byPercent ? "One percent forward" : "One page forward"} onClick={() => setValue(String(Math.min(max, n + 1)))}>
          +
        </Step>
      </div>

      <div className="mt-3.5 flex justify-center gap-2">
        {(byPercent ? [1, 5, 10, 25] : [5, 10, 25, 50]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setValue(String(Math.min(max, n + k)))}
            className="rounded-full border-[1.5px] border-line bg-card px-3.5 py-2 text-[13px] font-semibold"
          >
            +{k}
            {byPercent ? "%" : ""}
          </button>
        ))}
      </div>

      {byPercent && <p className="mt-3 text-center text-xs text-muted">Tracking by percent, for Kindle and ebooks.</p>}
      {!book.pages && !byPercent && (
        <>
          <label className="field-label" htmlFor="total">
            How many pages does it have?
          </label>
          <input
            id="total"
            className="field"
            type="number"
            inputMode="numeric"
            min={1}
            placeholder="So we can show your progress"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </>
      )}

      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={saving} onClick={save}>
        {saving ? "Saving…" : "Save"}
      </button>
    </>
  );
}

function Step({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="h-[50px] w-[50px] rounded-full border border-hair bg-card text-2xl shadow-card"
    >
      {children}
    </button>
  );
}
