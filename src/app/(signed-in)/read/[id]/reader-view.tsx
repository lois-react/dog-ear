"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useParams } from "next/navigation";
import { IconList, IconSearch, IconX } from "@/components/icons";
import { useGoBack } from "@/components/close-button";
import { NoteSheet } from "@/components/note-sheets";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { useFinishSheet } from "@/components/taste-sheets";
import { EpubView } from "@/components/reader/epub-view";
import { PdfView } from "@/components/reader/pdf-view";
import { AppearanceSheet, ContentsSheet, SearchBookSheet } from "@/components/reader/reader-sheets";
import type { ReaderApi, ReaderHandlers } from "@/components/reader/reader-bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { position, type Book } from "@/lib/books";
import { bookNotes } from "@/lib/notes";
import { THEMES, useReaderPrefs } from "@/lib/reader-prefs";
import { getEbook, getPlace, getServerPlace, savePlace, saveServerPlace, type Ebook, type Place } from "@/lib/ebooks";

/** Read an ebook stored on this device. Your place syncs as you go. */
export function ReaderView() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useProfile();
  const { loadBook, entry, setPage, setPercent, setStatus } = useShelf();
  const { openSheet, toast } = useUi();
  const finishSheet = useFinishSheet();
  const [prefs] = useReaderPrefs();
  const [book, setBook] = useState<Book | null>(null);
  const [file, setFile] = useState<Ebook | null | undefined>(undefined);
  const [place, setPlace] = useState<Place | null>(null);
  const [chrome, setChrome] = useState(true);
  const [ready, setReady] = useState(false);
  const [share, setShare] = useState<number | null>(null);
  const [pdfPage, setPdfPage] = useState<{ page: number; pages: number } | null>(null);
  const [chapter, setChapter] = useState<{ name: string | null; left: number | null }>({ name: null, left: null });
  const [atEnd, setAtEnd] = useState(false);
  const [picked, setPicked] = useState<{ text: string; clear: () => void } | null>(null);
  const [api, setApi] = useState<ReaderApi | null>(null);
  const userId = profile?.id;
  const close = useGoBack(`/book/${id}`);

  useEffect(() => {
    if (!userId) return;
    (async () => {
      const [b, f, p, server] = await Promise.all([
        loadBook(id),
        getEbook(userId, id),
        getPlace(userId, id),
        getServerPlace(id).catch(() => null),
      ]);
      setBook(b);
      // Pick up where you left off, on whichever device that was.
      const local = p ?? null;
      if (server && (!local?.cfi || server.updated > local.updated)) {
        setPlace({ key: local?.key ?? "", ...local, cfi: server.cfi, percent: server.percent ?? local?.percent ?? 0, updated: server.updated });
      } else setPlace(local);
      setFile(f ?? null);
    })();
  }, [id, userId, loadBook]);

  // Your place on the server only ever moves forward, so flipping back to
  // re-read a page never re-locks friends' notes.
  const pending = useRef<number | null>(null);
  const locked = useRef<Set<string> | null>(null);
  const exact = useRef<{ cfi: string; share: number | null } | null>(null);
  const savedCfi = useRef<string | null>(null);
  const sync = useCallback(async () => {
    // Your exact spot, for your other devices.
    const ex = exact.current;
    if (ex && userId && ex.cfi !== savedCfi.current) {
      savedCfi.current = ex.cfi;
      saveServerPlace(userId, id, ex.cfi, ex.share === null ? null : ex.share * 100).catch(() => {});
    }
    const s = pending.current;
    pending.current = null;
    if (s === null || !book) return;
    const e = entry(book.id);
    const now = e ? position(e, book.pages) : null;
    if (e?.status === "read" || (now !== null && s <= now + 0.002)) return;
    const capped = Math.min(s, 0.995); // finishing is your call, from the last page
    const r =
      e?.progress_mode !== "percent" && book.pages
        ? await setPage(book, Math.min(book.pages - 1, Math.round(capped * book.pages)))
        : await setPercent(book, Math.round(capped * 1000) / 10);
    if (r.error) return;
    // Friends' notes you've just reached.
    const notes = await bookNotes(supabaseBrowser(), book.id);
    if (!notes) return;
    const nowLocked = new Set(notes.filter((n) => n.locked).map((n) => n.id));
    if (locked.current) {
      const opened = [...locked.current].filter((n) => !nowLocked.has(n)).length;
      if (opened) toast(opened === 1 ? "You unlocked a friend's note" : `You unlocked ${opened} friends' notes`);
    }
    locked.current = nowLocked;
  }, [book, entry, setPage, setPercent, toast, userId, id]);

  useEffect(() => {
    if (!book) return;
    bookNotes(supabaseBrowser(), book.id).then((notes) => {
      if (notes && !locked.current) locked.current = new Set(notes.filter((n) => n.locked).map((n) => n.id));
    });
    const t = setInterval(sync, 4000);
    const flush = () => document.visibilityState === "hidden" && sync();
    document.addEventListener("visibilitychange", flush);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", flush);
      sync();
    };
  }, [book, sync]);

  const handlers: ReaderHandlers = {
    onReady: () => {
      setReady(true);
      if (file?.kind !== "epub") return;
      try {
        if (!localStorage.getItem("dogear-reader-hint-2")) {
          localStorage.setItem("dogear-reader-hint-2", "1");
          toast("Hold the right edge and drag to turn the page");
        }
      } catch {}
    },
    onMove: ({ cfi, page, pages, share: s, atEnd: end, pagesLeft, chapter: name }) => {
      setAtEnd(end);
      if (page && pages) setPdfPage({ page, pages });
      if (pagesLeft !== undefined || name !== undefined) setChapter({ name: name ?? null, left: pagesLeft ?? null });
      if (s !== null) {
        setShare(s);
        pending.current = s;
      }
      if (cfi) exact.current = { cfi, share: s };
      if (userId) savePlace(userId, id, s !== null ? { cfi, page, percent: s * 100 } : { cfi, page }).catch(() => {});
    },
    onSelect: (text, clear) => setPicked({ text: text.slice(0, 1000), clear }),
    onToggleChrome: () => setChrome((c) => !c),
    onControls: (a) => setApi(a),
    onLocations: (json) => userId && savePlace(userId, id, { locations: json }).catch(() => {}),
  };

  async function finish() {
    if (!book) return;
    const { error } = await setStatus(book, "read");
    if (error) return toast(error);
    finishSheet(book);
  }

  function saveQuote() {
    if (!book) return;
    const s = share ?? 0;
    const e = entry(book.id);
    const byPercent = e?.progress_mode === "percent" || !book.pages;
    openSheet(
      <NoteSheet
        book={book}
        page={pdfPage?.page ?? Math.max(1, Math.round(s * (book.pages ?? 0)))}
        percent={Math.max(1, Math.round(s * 100))}
        mode={byPercent ? "percent" : "pages"}
        initialQuote={picked?.text ?? ""}
        onSaved={() => {}}
      />,
    );
    picked?.clear();
    setPicked(null);
  }

  const where =
    share === null
      ? ""
      : pdfPage && !book?.pages
        ? `p. ${pdfPage.page} of ${pdfPage.pages}`
        : book?.pages && entry(book.id)?.progress_mode !== "percent"
          ? `p. ${Math.max(1, Math.round(share * book.pages))} of ${book.pages}`
          : `${Math.round(share * 100)}%`;
  const chapterLeft =
    file?.kind === "epub" && prefs?.turn !== "scroll" && chapter.left !== null
      ? chapter.left === 0
        ? "Last page of this chapter"
        : `${chapter.left} ${chapter.left === 1 ? "page" : "pages"} left in this chapter`
      : null;

  // The controls take the reading theme's colours too.
  const theme = prefs ? THEMES[prefs.theme] : null;
  const vars = theme
    ? ({
        "--bg": theme.colours.page,
        "--card": theme.colours.page,
        "--ink": theme.colours.ink,
        "--muted": theme.colours.muted,
        "--soft": theme.colours.soft,
        "--line": theme.colours.line,
        "--hl": theme.colours.hl,
        "--hair": theme.colours.hair,
        "--inv": theme.colours.page,
        colorScheme: theme.dark ? "dark" : "light",
      } as CSSProperties)
    : undefined;

  if (file === null)
    return (
      <main className="mx-auto max-w-[460px] px-5 pt-16 text-center">
        <h1 className="text-xl">This book isn&apos;t on this device</h1>
        <p className="mt-2 text-sm text-muted">
          Ebook files stay on the device you added them on. On iPhone and iPad, Safari and the home screen app also keep separate files. Add the
          file again from the book&apos;s page to read it here.
        </p>
        <Link href={`/book/${id}`} className="btn mt-6 block">
          Back to the book
        </Link>
      </main>
    );

  const round = "grid h-10 w-10 flex-none place-items-center rounded-full border border-hair bg-card shadow-card";
  const isEpub = file?.kind === "epub";

  return (
    <div className="fixed inset-0 z-[5] bg-card text-ink" style={vars}>
      {/* The book fonts, for the Aa panel's previews. They're copied into public/reader at build time. */}
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/reader/fonts.css" precedence="default" />
      {file && prefs && (
        <div className="absolute inset-0">
          {isEpub ? (
            <EpubView file={file.blob} startCfi={place?.cfi} savedLocations={place?.locations} prefs={prefs} handlers={handlers} />
          ) : (
            <div className="h-full pt-[max(env(safe-area-inset-top),12px)] pb-[max(env(safe-area-inset-bottom),12px)]">
              <PdfView file={file.blob} startPage={place?.page} handlers={handlers} />
            </div>
          )}
        </div>
      )}

      {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-muted">Opening your book…</div>}

      {/* Top: close, the book and chapter, contents, search, appearance */}
      <div
        className={`absolute inset-x-0 top-0 flex items-center gap-2 bg-card/90 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2 backdrop-blur-md transition-opacity ${chrome ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <button type="button" aria-label="Close the book" onClick={close} className={round}>
          <IconX className="h-[18px] w-[18px]" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{book?.title}</div>
          {isEpub && chapter.name && <div className="truncate text-xs text-muted">{chapter.name}</div>}
        </div>
        {isEpub && api && (
          <>
            <button
              type="button"
              aria-label="Contents"
              onClick={() => openSheet(<ContentsSheet api={api} current={chapter.name} />)}
              className={round}
            >
              <IconList className="h-[18px] w-[18px]" />
            </button>
            <button type="button" aria-label="Search this book" onClick={() => openSheet(<SearchBookSheet api={api} />)} className={round}>
              <IconSearch className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              aria-label="Appearance: theme, font, text size and page turning"
              onClick={() => openSheet(<AppearanceSheet />)}
              className={`${round} text-[15px] font-semibold`}
            >
              <span aria-hidden="true">
                <span className="text-[12px]">A</span>a
              </span>
            </button>
          </>
        )}
      </div>

      {/* Bottom: where you are, save a quote, the end */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-card/90 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur-md transition-opacity ${chrome || picked || atEnd ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        {atEnd && entry(id)?.status !== "read" && (
          <div className="mx-auto mb-2.5 flex max-w-[460px] items-center gap-3 rounded-[18px] border border-hair bg-card px-4 py-3 shadow-card">
            <span className="flex-1 text-sm font-semibold">You reached the end</span>
            <button type="button" className="pill" onClick={finish}>
              Mark as finished
            </button>
          </div>
        )}
        {picked ? (
          <div className="mx-auto flex max-w-[460px] items-center gap-2">
            <button type="button" className="btn flex-1 py-3" onClick={saveQuote}>
              Save as quote
            </button>
            <button
              type="button"
              aria-label="Cancel"
              className="grid h-12 w-12 flex-none place-items-center rounded-full border border-hair bg-card shadow-card"
              onClick={() => {
                picked.clear();
                setPicked(null);
              }}
            >
              <IconX className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-[560px]">
            <div
              className="relative h-1 rounded-full bg-soft"
              role="progressbar"
              aria-label="How far you are in the book"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((share ?? 0) * 100)}
            >
              <div className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${(share ?? 0) * 100}%` }} />
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
              <span className="flex min-w-0 items-center gap-1">
                {isEpub && prefs?.turn !== "scroll" && (
                  <button type="button" aria-label="Previous page" className="grid h-10 w-10 flex-none place-items-center" onClick={() => api?.prev()}>
                    <Chevron left />
                  </button>
                )}
                <span className="min-w-0">
                  <span className="block truncate">{where || "Working out pages…"}</span>
                  {chapterLeft && <span className="block truncate text-[11px]">{chapterLeft}</span>}
                </span>
                {isEpub && prefs?.turn !== "scroll" && (
                  <button type="button" aria-label="Next page" className="grid h-10 w-10 flex-none place-items-center" onClick={() => api?.next()}>
                    <Chevron />
                  </button>
                )}
              </span>
              <button type="button" className="linkbtn flex-none text-xs" onClick={saveQuote}>
                Save a quote
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Chevron({ left }: { left?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5 text-ink"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={left ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
