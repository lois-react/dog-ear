"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useParams } from "next/navigation";
import { IconList, IconMic, IconPen, IconSearch, IconShare, IconX } from "@/components/icons";
import { useGoBack } from "@/components/close-button";
import { NoteSheet } from "@/components/note-sheets";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { useFinishSheet } from "@/components/taste-sheets";
import { EpubView } from "@/components/reader/epub-view";
import { PdfView } from "@/components/reader/pdf-view";
import { AppearanceSheet, ContentsSheet, SearchBookSheet } from "@/components/reader/reader-sheets";
import type { MarkSpec, ReaderApi, ReaderHandlers } from "@/components/reader/reader-bits";
import {
  AnnotationSheet,
  DefineSheet,
  FriendNoteSheet,
  InkLayer,
  MarginLayer,
  MarginNoteSheet,
  MyNotesSheet,
  TabPicker,
  Tool,
  ToolIcons,
  VoiceAnnotationSheet,
  type InkControls,
} from "@/components/reader/annotate";
import { ShareSheet, useShareQuote } from "@/components/share-sheet";
import { DogEarCorner } from "@/components/reader/dog-ear";
import { useStats } from "@/components/stats-provider";
import { foldPage, listDogEars, unfoldPage, type DogEar } from "@/lib/dog-ears";
import { streak, dayKey } from "@/lib/stats";
import { tabMapCard } from "@/lib/cards";
import { APP_SLUG } from "@/config/app";
import { INK_COLOURS, TABS, handwritingOf, saveAnnotation, useHandwriting, type HandKey, type TabKey } from "@/lib/annotations";
import type { Note } from "@/lib/notes";
import { supabaseBrowser } from "@/lib/supabase/client";
import { position, type Book } from "@/lib/books";
import { bookNotes } from "@/lib/notes";
import { THEMES, useReaderPrefs } from "@/lib/reader-prefs";
import { cloudFetch, getEbook, getPlace, getServerPlace, savePlace, saveServerPlace, type Ebook, type Place } from "@/lib/ebooks";

/** Read an ebook stored on this device. Your place syncs as you go. */
export function ReaderView() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useProfile();
  const { loadBook, entry, setPage, setPercent, setStatus } = useShelf();
  const { openSheet, closeSheet, toast } = useUi();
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
  const [picked, setPicked] = useState<{ text: string; clear: () => void; cfi?: string } | null>(null);
  const [marking, setMarking] = useState<"highlight" | "underline" | null>(null);
  const [hint, setHint] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [hands, setHands] = useState<Record<string, HandKey>>({});
  const [tick, setTick] = useState(0);
  const [pen, setPen] = useState<{ on: boolean; colour: string; erasing: boolean }>({ on: false, colour: "currentColor", erasing: false });
  const ink = useRef<InkControls | null>(null);
  const [ears, setEars] = useState<DogEar[]>([]);
  const { sessions, log } = useStats();
  const shareQuote = useShareQuote();
  const [api, setApi] = useState<ReaderApi | null>(null);
  const userId = profile?.id;
  const close = useGoBack(`/book/${id}`);
  const [myHand] = useHandwriting(userId);

  // Everyone's notes in this book that you may see (yours, and friends' you've reached).
  const loadNotes = useCallback(async () => {
    const n = await bookNotes(supabaseBrowser(), id);
    if (!n) return;
    setNotes(n);
    const others = [...new Set(n.filter((x) => x.user_id !== userId && !x.locked && x.cfi).map((x) => x.user_id))];
    if (others.length) handwritingOf(others).then((h) => setHands((old) => ({ ...old, ...h })));
  }, [id, userId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the book's notes when it opens
    if (userId) loadNotes();
  }, [userId, loadNotes]);
  useEffect(() => {
    if (userId) listDogEars(id).then((e) => e && setEars(e));
  }, [userId, id]);

  /* ---------- A quiet reading timer: time with the book open and in use ---------- */
  const reading = useRef({ ms: 0, last: 0, since: "", startShare: null as number | null });
  const [minutesNow, setMinutesNow] = useState(0);
  const flushSession = useCallback(async () => {
    const r = reading.current;
    const minutes = Math.round(r.ms / 60000);
    if (minutes < 1 || !book) return;
    const s0 = r.startShare;
    const s1 = pending.current ?? exact.current?.share ?? null;
    const pages = book.pages && s0 !== null && s1 !== null ? Math.max(0, Math.round((s1 - s0) * book.pages)) : 0;
    const started = r.since;
    r.ms = 0;
    r.since = "";
    r.startShare = s1;
    await log({ book_id: book.id, minutes: Math.min(720, minutes), pages: Math.min(5000, pages), started_at: started || new Date().toISOString() });
  }, [book, log]);
  useEffect(() => {
    if (!ready) return;
    const r = reading.current;
    const busy = () => (r.last = Date.now());
    busy();
    window.addEventListener("pointerdown", busy);
    const t = setInterval(() => {
      // Counts only while the book is on screen and you've touched it in the last 3 minutes.
      if (document.visibilityState !== "visible" || Date.now() - r.last > 3 * 60e3) return;
      if (!r.since) r.since = new Date().toISOString();
      if (r.startShare === null) r.startShare = exact.current?.share ?? null;
      r.ms += 15000;
      setMinutesNow(Math.floor(r.ms / 60000));
    }, 15000);
    const hide = () => document.visibilityState === "hidden" && flushSession();
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearInterval(t);
      window.removeEventListener("pointerdown", busy);
      document.removeEventListener("visibilitychange", hide);
      flushSession();
    };
  }, [ready, flushSession]);
  // Turning pages counts as reading too.
  useEffect(() => {
    reading.current.last = Date.now();
  }, [tick]);
  const allHands = useMemo(() => (userId ? { ...hands, [userId]: myHand } : hands), [hands, userId, myHand]);
  const mine = useMemo(() => notes.filter((n) => n.user_id === userId), [notes, userId]);
  const marks: MarkSpec[] = useMemo(
    () =>
      mine
        .filter((n) => n.cfi && n.kind !== "ink")
        .map((n) => ({
          id: n.id,
          cfi: n.cfi!,
          type: n.kind === "quote" ? (n.mark ?? "highlight") : "underline",
          colour: n.tab ? TABS[n.tab].colour : n.kind === "quote" ? TABS.quotable.colour : "#9A9286",
        })),
    [mine],
  );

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
      // Not on this device: fetch it from your account if it's saved there.
      setFile(f ?? (await cloudFetch(userId, id).catch(() => undefined)) ?? null);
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
      if (opened) {
        toast(opened === 1 ? "You unlocked a friend's note" : `You unlocked ${opened} friends' notes`);
        loadNotes();
      }
    }
    locked.current = nowLocked;
  }, [book, entry, setPage, setPercent, toast, userId, id, loadNotes]);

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
    onSelect: (text, clear, cfi) => {
      setMarking(null);
      setHint(false);
      setPicked({ text: text.slice(0, 1000), clear, cfi });
    },
    onMarkTap: (noteId) => {
      const n = notes.find((x) => x.id === noteId);
      if (n) openNote(n);
    },
    onView: () => setTick((t) => t + 1),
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

  /** Where a new note goes: the page (or percent) you're on. */
  function here() {
    const s = share ?? 0;
    const byPercent = !book?.pages || entry(id)?.progress_mode === "percent";
    return byPercent
      ? { page: null, percent: Math.max(0.1, Math.round(s * 1000) / 10) }
      : { page: Math.max(1, Math.round(s * (book?.pages ?? 0))), percent: null };
  }

  function clearPick() {
    picked?.clear();
    setPicked(null);
    setMarking(null);
  }

  async function mark(type: "highlight" | "underline", tab: TabKey) {
    if (!book || !picked?.cfi) return;
    const r = await saveAnnotation({ book_id: book.id, ...here(), kind: "quote", cfi: picked.cfi, quote: picked.text, tab, mark: type });
    if (r.error) return toast(r.error);
    toast(`${TABS[tab].label} · only you can see it`);
    clearPick();
    loadNotes();
  }

  function base() {
    return { book_id: id, ...here(), cfi: picked!.cfi!, quote: picked!.text };
  }

  async function fold() {
    const h = api?.here();
    if (!h) return;
    if (ears.some((e) => api!.onPage(e.cfi))) return toast("This page is already dog-eared");
    const r = await foldPage({ book_id: id, cfi: h.cfi, percent: h.share === null ? null : h.share * 100, chapter: h.chapter, excerpt: h.excerpt });
    if ("error" in r) return toast(r.error!);
    setEars((e) => [...e, r.ear!].sort((a, b) => Number(a.percent ?? 0) - Number(b.percent ?? 0)));
    toast("Page dog-eared");
  }

  async function unfold(earId: string) {
    const err = await unfoldPage(earId);
    if (err) return toast(err);
    setEars((e) => e.filter((x) => x.id !== earId));
    toast("Page unfolded");
  }

  function tabMap() {
    if (!book) return;
    const at = (n: Note) =>
      n.percent !== null && n.percent !== undefined ? Number(n.percent) / 100 : n.page && book.pages ? n.page / book.pages : 0;
    const tabbed = mine.filter((n) => n.tab);
    openSheet(
      <ShareSheet
        title="Your tab map"
        filename={`${APP_SLUG}-tab-map.png`}
        make={() =>
          tabMapCard({
            title: book.title,
            author: book.author,
            cover: book.cover_url,
            tabs: tabbed.map((n) => ({ at: at(n), colour: TABS[n.tab!].colour })),
            legend: (Object.keys(TABS) as TabKey[]).map((k) => ({ label: TABS[k].label, colour: TABS[k].colour, count: tabbed.filter((n) => n.tab === k).length })),
          })
        }
      />,
    );
  }

  function openNote(n: Note) {
    if (n.user_id !== userId) return openSheet(<FriendNoteSheet note={n} bookTitle={book?.title ?? ""} onChanged={loadNotes} />);
    openSheet(
      <AnnotationSheet
        note={n}
        bookTitle={book?.title ?? ""}
        onChanged={loadNotes}
        onCard={(quote) => book && shareQuote({ quote } as Note, book)}
      />,
    );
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

  // Today's reading, gently: minutes today and a streak once there is one.
  // (Only once your sessions have loaded on the phone: the clock isn't read while the page is being built.)
  // Is this page dog-eared? (Worked out again each time the page turns.)
  const earHere = api ? ears.find((e) => api.onPage(e.cfi)) : undefined;
  let todayLine: string | null = null;
  if (sessions && ready) {
    const today = dayKey(Date.now());
    const total = sessions.filter((x) => dayKey(x.started_at) === today).reduce((a, x) => a + x.minutes, 0) + minutesNow;
    const days = streak(sessions);
    if (total > 0) todayLine = `${total} min today${days >= 2 ? ` · ${days}-day streak` : ""}`;
  }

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
          Up to 3 books are saved to your account and open on any device; this one was kept on the device you added it on. Add the file again
          from the book&apos;s page to read it here (and to save it to your account if you have room).
        </p>
        <Link href={`/book/${id}`} className="btn mt-6 block">
          Back to the book
        </Link>
      </main>
    );

  const round = "grid h-9 w-9 flex-none place-items-center rounded-full border border-hair bg-card shadow-card md:h-10 md:w-10";
  const isEpub = file?.kind === "epub";

  return (
    <div className="fixed inset-0 z-[5] bg-card text-ink" style={vars}>
      {/* The book fonts, for the Aa panel's previews. They're copied into public/reader at build time. */}
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/reader/fonts.css" precedence="default" />
      {file && prefs && (
        <div className="absolute inset-0">
          {isEpub ? (
            <EpubView
              file={file.blob}
              startCfi={place?.cfi}
              savedLocations={place?.locations}
              prefs={prefs}
              handlers={handlers}
              marks={marks}
              penMode={pen.on}
            >
              {api && userId && (
                <>
                  <MarginLayer api={api} notes={notes} myId={userId} hands={allHands} tick={tick} onOpen={openNote} />
                  {!pen.on && prefs.turn !== "scroll" && theme && (
                    <DogEarCorner
                      api={api}
                      ears={ears}
                      tick={tick}
                      colours={{ page: theme.colours.page, ink: theme.colours.ink, dark: theme.dark }}
                      onFold={fold}
                      onUnfold={unfold}
                    />
                  )}
                  <InkLayer
                    api={api}
                    inks={mine.filter((n) => n.kind === "ink")}
                    penMode={pen.on}
                    colour={pen.colour}
                    erasing={pen.erasing}
                    width={2.4}
                    tick={tick}
                    where={here}
                    bookId={id}
                    inkColour={theme?.colours.ink ?? "#111"}
                    onControls={(c) => (ink.current = c)}
                    onSaved={loadNotes}
                  />
                </>
              )}
            </EpubView>
          ) : (
            <div className="h-full pt-[max(env(safe-area-inset-top),12px)] pb-[max(env(safe-area-inset-bottom),12px)]">
              <PdfView file={file.blob} startPage={place?.page} handlers={handlers} marks={marks} />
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
              onClick={() => openSheet(<ContentsSheet api={api} current={chapter.name} ears={ears} onUnfold={(eid) => (unfold(eid), closeSheet())} />)}
              className={round}
            >
              <IconList className="h-[18px] w-[18px]" />
            </button>
            <button type="button" aria-label="Search this book" onClick={() => openSheet(<SearchBookSheet api={api} />)} className={round}>
              <IconSearch className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              aria-label="All my notes in this book"
              onClick={() =>
                openSheet(
                  <MyNotesSheet
                    notes={mine}
                    book={{ title: book?.title ?? "", author: book?.author ?? "" }}
                    onJump={async (n) => {
                      await api.goTo(n.cfi!);
                      api.flash(n.cfi!);
                    }}
                    onTabMap={tabMap}
                  />,
                )
              }
              className={round}
            >
              {ToolIcons.notes}
            </button>
            <button
              type="button"
              aria-label={pen.on ? "Stop drawing" : "Draw with Apple Pencil"}
              aria-pressed={pen.on}
              onClick={() => (pen.on ? ink.current?.finish().then(() => setPen((p) => ({ ...p, on: false }))) : (clearPick(), setPen((p) => ({ ...p, on: true, erasing: false }))))}
              className={`${round} ${pen.on ? "!bg-ink text-inv" : ""}`}
            >
              <IconPen className="h-[18px] w-[18px]" />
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
        className={`absolute inset-x-0 bottom-0 bg-card/90 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur-md transition-opacity ${chrome || picked || atEnd || pen.on ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        {atEnd && entry(id)?.status !== "read" && (
          <div className="mx-auto mb-2.5 flex max-w-[460px] items-center gap-3 rounded-[18px] border border-hair bg-card px-4 py-3 shadow-card">
            <span className="flex-1 text-sm font-semibold">You reached the end</span>
            <button type="button" className="pill" onClick={finish}>
              Mark as finished
            </button>
          </div>
        )}
        {pen.on ? (
          <div className="mx-auto flex max-w-[560px] items-center gap-1.5" role="toolbar" aria-label="Pencil">
            {INK_COLOURS.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-label={`${c.label} ink`}
                aria-pressed={!pen.erasing && pen.colour === c.colour}
                onClick={() => setPen((p) => ({ ...p, colour: c.colour, erasing: false }))}
                className={`grid h-11 w-11 flex-none place-items-center rounded-full ${!pen.erasing && pen.colour === c.colour ? "ring-2 ring-ink" : ""}`}
              >
                <span className="h-6 w-6 rounded-full" style={{ background: c.colour === "currentColor" ? "var(--ink)" : c.colour }} />
              </button>
            ))}
            <button
              type="button"
              aria-label="Eraser"
              aria-pressed={pen.erasing}
              onClick={() => setPen((p) => ({ ...p, erasing: !p.erasing }))}
              className={`grid h-11 w-11 flex-none place-items-center rounded-full ${pen.erasing ? "bg-ink text-inv" : ""}`}
            >
              {ToolIcons.eraser}
            </button>
            <button type="button" aria-label="Undo" onClick={() => ink.current?.undo()} className="grid h-11 w-11 flex-none place-items-center rounded-full">
              {ToolIcons.undo}
            </button>
            <button
              type="button"
              className="btn ml-auto w-auto flex-none px-5 py-2.5"
              onClick={async () => {
                await ink.current?.finish();
                setPen((p) => ({ ...p, on: false }));
              }}
            >
              Done
            </button>
          </div>
        ) : picked && marking ? (
          <div className="mx-auto max-w-[560px]">
            <div className="mb-2 flex items-center text-xs text-muted">
              <span className="flex-1">{marking === "highlight" ? "Highlight" : "Underline"} with which tab?</span>
              <button type="button" className="linkbtn text-xs" onClick={() => setMarking(null)}>
                Back
              </button>
            </div>
            <TabPicker onPick={(t) => mark(marking, t)} />
          </div>
        ) : picked ? (
          <div className="mx-auto max-w-[560px]">
            {/* What you selected, and a way out, above the tools so each tool has room. */}
            <div className="mb-1 flex items-center gap-3 px-1 text-xs text-muted">
              <span className="min-w-0 flex-1 truncate">“{picked.text}”</span>
              <button type="button" className="linkbtn flex-none text-xs" onClick={clearPick}>
                Cancel
              </button>
            </div>
            <div className="flex items-center gap-1" role="toolbar" aria-label="Selected text">
              {picked.cfi && <Tool label="Highlight" icon={ToolIcons.highlight} onClick={() => setMarking("highlight")} />}
              {picked.cfi && <Tool label="Underline" icon={ToolIcons.underline} onClick={() => setMarking("underline")} />}
              {picked.cfi && (
                <Tool
                  label="Note"
                  icon={<IconPen className="h-5 w-5" />}
                  onClick={() => {
                    openSheet(<MarginNoteSheet base={base()} onSaved={loadNotes} />);
                    clearPick();
                  }}
                />
              )}
              {picked.cfi && userId && (
                <Tool
                  label="Voice"
                  icon={<IconMic className="h-5 w-5" />}
                  onClick={() => {
                    openSheet(<VoiceAnnotationSheet base={base()} userId={userId} onSaved={loadNotes} />);
                    clearPick();
                  }}
                />
              )}
              <Tool
                label="Card"
                icon={<IconShare className="h-5 w-5" />}
                onClick={() => {
                  if (book) shareQuote({ quote: picked.text } as Note, book);
                  clearPick();
                }}
              />
              <Tool
                label="Define"
                icon={ToolIcons.define}
                onClick={() => {
                  openSheet(<DefineSheet text={picked.text} />);
                  clearPick();
                }}
              />
              {!picked.cfi && <Tool label="Save quote" icon={ToolIcons.highlight} onClick={saveQuote} />}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-[560px]">
            {/* The page's own actions, in plain sight. */}
            {isEpub && (
              <div className="mb-3 flex gap-2">
                <button
                  type="button"
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border border-line py-2 text-[13px] font-semibold ${earHere ? "bg-ink text-inv" : ""}`}
                  aria-pressed={!!earHere}
                  onClick={() => (earHere ? unfold(earHere.id) : fold())}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                    <path d="M6 3h8l4 4v14H6z" />
                    <path d="M14 3v4h4" fill={earHere ? "currentColor" : "none"} />
                  </svg>
                  {earHere ? "Dog-eared" : "Dog-ear page"}
                </button>
                <button
                  type="button"
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border border-line py-2 text-[13px] font-semibold ${hint ? "bg-soft" : ""}`}
                  aria-expanded={hint}
                  onClick={() => setHint((h) => !h)}
                >
                  <span className="[&>svg]:h-[18px] [&>svg]:w-[18px]">{ToolIcons.highlight}</span>
                  Highlight
                </button>
              </div>
            )}
            {isEpub && hint && (
              <p className="mb-3 rounded-2xl bg-soft px-3.5 py-2.5 text-[13px] leading-snug" role="status">
                Press and hold a word until it&apos;s selected, drag the handles to pick more, then tap{" "}
                <b className="font-semibold">Highlight</b> in the bar that appears here.
              </p>
            )}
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
                  <span className="block truncate">
                    {where || "Working out pages…"}
                    {todayLine && <span> · {todayLine}</span>}
                  </span>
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
