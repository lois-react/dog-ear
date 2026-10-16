"use client";

import { useEffect, useRef, useState } from "react";
import { Cover } from "./cover";
import { IconSearch } from "./icons";
import { ResultRow, useBookSearch } from "./book-sheets";
import { useProfile } from "./profile-provider";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { GENRES, type Found } from "@/lib/books";
import { COMMON_TROPES, SPOTLIGHTS } from "@/lib/taste";
import { saveErrorText } from "@/lib/profile";

/** A favourite book: either already in Pagecove (id) or fresh from a search (found). */
export type FavPick = { key: string; id?: string; found?: Found; title: string; author: string; cover_url: string | null };

export type Prefs = { picks: FavPick[]; tropes: string[]; genres: string[]; spotlights: string[] };

/** Your saved preferences as an editable draft. Favourite books load by id. */
export function usePrefsDraft() {
  const { profile } = useProfile();
  const { loadBook } = useShelf();
  const [draft, setDraft] = useState<Prefs | null>(null);

  useEffect(() => {
    if (!profile || draft) return;
    let cancelled = false;
    (async () => {
      const books = await Promise.all(profile.favourite_books.map((id) => loadBook(id)));
      if (cancelled) return;
      setDraft({
        picks: books.flatMap((b) => (b ? [{ key: b.id, id: b.id, title: b.title, author: b.author, cover_url: b.cover_url }] : [])),
        tropes: profile.fav_tropes,
        genres: profile.fav_genres,
        spotlights: profile.spotlights,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [profile, draft, loadBook]);

  return [draft, setDraft] as const;
}

/** Saves preferences (and marks first-run setup done). Returns an error message or null. */
export function useSavePrefs() {
  const { updateProfile } = useProfile();
  const { saveFound } = useShelf();
  return async (p: Prefs) => {
    const ids: string[] = [];
    for (const pick of p.picks) {
      if (pick.id) ids.push(pick.id);
      else if (pick.found) {
        const res = await saveFound(pick.found);
        if ("id" in res) ids.push(res.id);
      }
    }
    const { error } = await updateProfile({
      favourite_books: ids.slice(0, 3),
      fav_tropes: p.tropes,
      fav_genres: p.genres,
      spotlights: p.spotlights,
      onboarded: true,
    });
    return error ? saveErrorText(error) : null;
  };
}

/** Three cover slots plus a search box to fill them. */
export function FavBooksPicker({ picks, onChange }: { picks: FavPick[]; onChange: (p: FavPick[]) => void }) {
  const [q, setQ] = useState("");
  const state = useBookSearch(q);
  const query = q.trim();
  const full = picks.length >= 3;
  const input = useRef<HTMLInputElement>(null);
  const { shelf } = useShelf();
  // Quick picks from your own shelf: finished books, best rated first.
  const fromShelf = (shelf ?? [])
    .filter((e) => e.status === "read" && !picks.some((p) => p.id === e.book.id))
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 8);

  function add(f: Found) {
    const key = `${f.source}:${f.source_id}`;
    if (full || picks.some((p) => p.key === key)) return;
    onChange([...picks, { key, found: f, title: f.title, author: f.author, cover_url: f.cover_url }]);
    setQ("");
  }

  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => {
          const p = picks[i];
          return p ? (
            <div key={p.key} className="relative">
              <Cover book={p} />
              <button
                type="button"
                aria-label={`Remove ${p.title}`}
                onClick={() => onChange(picks.filter((x) => x.key !== p.key))}
                className="absolute -top-2 -right-2 grid h-7 w-7 place-items-center rounded-full bg-ink text-inv shadow-card"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
              <div className="mt-1.5 line-clamp-2 text-[11px] leading-[1.25] font-semibold">{p.title}</div>
            </div>
          ) : (
            <button
              key={i}
              type="button"
              onClick={() => input.current?.focus()}
              className="flex aspect-[2/3] flex-col items-center justify-center gap-1.5 rounded-[6px] border-[1.5px] border-dashed border-line text-xs text-muted"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Add a book
            </button>
          );
        })}
      </div>

      {!full && fromShelf.length > 0 && (
        <>
          <div className="mt-4 mb-2 text-xs text-muted">From your shelf: tap one to pick it</div>
          <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1">
            {fromShelf.map((e) => (
              <button
                key={e.book.id}
                type="button"
                aria-label={`Pick ${e.book.title}`}
                className="w-[64px] flex-none text-left"
                onClick={() => onChange([...picks, { key: e.book.id, id: e.book.id, title: e.book.title, author: e.book.author ?? "", cover_url: e.book.cover_url }])}
              >
                <Cover book={e.book} thumb />
                <span className="mt-1 line-clamp-2 block text-[10.5px] leading-[1.2] font-medium">{e.book.title}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {!full && (
        <>
          <div className="mt-5 flex items-center gap-2.5 rounded-[14px] border border-line bg-card px-3.5">
            <IconSearch className="h-[18px] w-[18px] flex-none text-muted" />
            <input
              ref={input}
              type="text"
              enterKeyHint="search"
              aria-label="Search for a favourite book"
              autoComplete="off"
              placeholder="Search any book: title or author"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full border-0 bg-transparent py-[13px] text-base outline-none"
            />
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {state.kind === "loading" && query.length >= 2 && <p className="py-2 text-[13px] text-muted">Searching…</p>}
            {state.kind === "error" && query.length >= 2 && (
              <p className="py-2 text-[13px] text-muted">Search isn&apos;t responding right now. Try again in a moment.</p>
            )}
            {state.kind === "done" && query.length >= 2 && state.results.length === 0 && (
              <p className="py-2 text-[13px] text-muted">No matches. Try the author&apos;s name.</p>
            )}
            {state.kind === "done" &&
              query.length >= 2 &&
              [
                ...state.ours.filter((b) => !picks.some((p) => p.id === b.id)).map((b) => (
                  <ResultRow
                    key={b.id}
                    book={b}
                    pill="Pick"
                    onClick={() => {
                      if (full) return;
                      onChange([...picks, { key: b.id, id: b.id, title: b.title, author: b.author ?? "", cover_url: b.cover_url }]);
                      setQ("");
                    }}
                  />
                )),
                ...state.results.slice(0, 8).map((f) => <ResultRow key={`${f.source}:${f.source_id}`} book={f} pill="Pick" onClick={() => add(f)} />),
              ]}
          </div>
        </>
      )}
    </>
  );
}

/** Wrap-around chips you can toggle. */
export function ChipPicker({
  options,
  value,
  onChange,
  label,
}: {
  options: { key: string; label: string }[];
  value: string[];
  onChange: (v: string[]) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o.key);
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.key) : [...value, o.key].slice(-20))}
            className={`rounded-full border-[1.5px] px-3.5 py-2 text-[13px] font-medium ${on ? "border-ink bg-ink text-inv" : "border-line bg-card"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const TROPE_OPTIONS = COMMON_TROPES.map((t) => ({ key: t, label: t }));
export const GENRE_OPTIONS = GENRES.map((g) => ({ key: g, label: g }));
export const SPOTLIGHT_OPTIONS = SPOTLIGHTS.map(({ key, label }) => ({ key, label }));

/** You tab: change everything picked at first-run setup, in one sheet. */
export function ReadingPrefsSheet() {
  const [draft, setDraft] = usePrefsDraft();
  const save = useSavePrefs();
  const { closeSheet, toast } = useUi();
  const [busy, setBusy] = useState(false);

  if (!draft) return <div className="h-40" aria-hidden="true" />;
  const set = (patch: Partial<Prefs>) => setDraft({ ...draft, ...patch });

  return (
    <>
      <h3 className="text-xl">Reading preferences</h3>
      <div className="text-[13px] text-muted">Discover uses these to pick books for you.</div>

      <div className="mt-5 text-sm font-semibold">Your 3 favourite books</div>
      <div className="mb-2.5 text-xs text-muted">The ones you&apos;d press into a friend&apos;s hands. Discover finds more like them.</div>
      <FavBooksPicker picks={draft.picks} onChange={(picks) => set({ picks })} />

      <div className="mt-6 mb-2.5 text-sm font-semibold">Tropes you love</div>
      <ChipPicker label="Tropes" options={TROPE_OPTIONS} value={draft.tropes} onChange={(tropes) => set({ tropes })} />

      <div className="mt-6 mb-2.5 text-sm font-semibold">Genres</div>
      <ChipPicker label="Genres" options={GENRE_OPTIONS} value={draft.genres} onChange={(genres) => set({ genres })} />

      <div className="mt-6 mb-1 text-sm font-semibold">Spotlights</div>
      <div className="mb-2.5 text-xs text-muted">Discover shows a row for each one you pick, and none you don&apos;t.</div>
      <ChipPicker label="Spotlights" options={SPOTLIGHT_OPTIONS} value={draft.spotlights} onChange={(spotlights) => set({ spotlights })} />

      <button
        type="button"
        className="btn mt-7"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const error = await save(draft);
          setBusy(false);
          if (error) return toast(error);
          closeSheet();
          toast("Preferences saved");
        }}
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </>
  );
}
