"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Cover } from "@/components/cover";
import { Empty } from "@/components/bits";
import { IconBack, IconBook, IconPlay, IconPlus } from "@/components/icons";
import { useFocus } from "@/components/focus";
import { useShareQuote } from "@/components/share-sheet";
import { noteMoreSheet } from "@/components/safety-sheets";
import { ReadHereCard } from "@/components/ebook-sheets";
import { useProfile } from "@/components/profile-provider";
import { UpdatePageSheet } from "@/components/book-sheets";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { Section } from "@/components/bits";
import { NoteCard } from "@/components/note-card";
import { NoteSheet, ReadTogetherSheet, ReplySheet } from "@/components/note-sheets";
import { useFriends, type Reader } from "@/components/friends-provider";
import { useBookNotes } from "@/components/use-notes";
import { STATUS_LABEL, STATUSES, pointPosition, position, type Book, type ShelfEntry, type Status } from "@/lib/books";
import type { Note } from "@/lib/notes";
import { Stars } from "@/components/stars";
import { FinishSheet, TropeSheet, VIBE_ICON, useFinishSheet } from "@/components/taste-sheets";
import { bookVibes, VIBES, type VibeAverage } from "@/lib/taste";
import { supabaseBrowser } from "@/lib/supabase/client";

/** A book's page (prototype renderBook): immersive cover header, status, progress. */
export function BookView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { entry, loadBook, setStatus, setHidden } = useShelf();
  const { toast, openSheet } = useUi();
  const { profile } = useProfile();
  const [loaded, setLoaded] = useState<{ id: string; book: Book | null } | null>(null);
  const mine = entry(id);
  const { readers } = useFriends();
  const focus = useFocus();
  const finishSheet = useFinishSheet();
  const shareQuote = useShareQuote();
  const [tropes, setTropes] = useState<string[]>([]);
  const loadTropes = useCallback(() => {
    supabaseBrowser()
      .from("book_tropes")
      .select("trope")
      .eq("book_id", id)
      .order("created_at")
      .then(({ data }) => setTropes((data ?? []).map((t) => t.trope)));
  }, [id]);
  useEffect(() => loadTropes(), [loadTropes]);
  const { notes, revealing, reload, like } = useBookNotes(id, `${mine?.current_page}:${mine?.current_percent}:${mine?.progress_mode}`, mine?.status);

  useEffect(() => {
    let live = true;
    loadBook(id).then((book) => live && setLoaded({ id, book }));
    return () => {
      live = false;
    };
  }, [id, loadBook]);

  const book = mine?.book ?? (loaded?.id === id ? loaded.book : undefined);

  function back() {
    if (window.history.length > 1) router.back();
    else router.push("/shelf");
  }

  async function changeStatus(b: Book, status: Status) {
    const wasOnShelf = !!mine;
    const { error } = await setStatus(b, status);
    if (error) return toast(error);
    if (!wasOnShelf) toast(status === "want" ? "Added to Up next" : "Added to Reading");
    if (status === "read") finishSheet(b);
  }

  if (book === undefined) return <BackOnly onBack={back} />;
  if (book === null)
    return (
      <>
        <BackOnly onBack={back} />
        <Empty className="mt-6">This book couldn&apos;t be found.</Empty>
      </>
    );

  return (
    <>
      <div className="relative -mx-5 flex h-[310px] justify-center overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -inset-10 scale-[1.2] bg-[#333] bg-cover bg-center blur-[30px] saturate-[1.25] [mask-image:linear-gradient(#000_45%,transparent_92%)]"
          style={book.cover_url ? { backgroundImage: `url("${book.cover_url}")` } : { backgroundColor: "#4A4640" }}
        />
        <BackPill onClick={back} />
        <Cover book={book} className="relative mb-1.5 w-[156px] self-end" style={{ boxShadow: "0 26px 44px -18px rgba(0,0,0,.65)" }} />
      </div>

      <h1 className="mt-4 text-center text-[26px] leading-[1.15]">{book.title}</h1>
      <div className="mt-1 text-center text-sm text-muted">
        {[book.author || "Unknown author", book.pages ? `${book.pages} pages` : null].filter(Boolean).join(", ")}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        {tropes.map((t) => (
          <span key={t} className="rounded-full border border-hair bg-card px-[11px] py-[5px] text-xs font-medium shadow-card">
            {t}
          </span>
        ))}
        <button
          type="button"
          onClick={() => openSheet(<TropeSheet book={book} existing={tropes} onAdded={loadTropes} />)}
          className="rounded-full border border-dashed border-muted px-[11px] py-[5px] text-xs font-medium text-muted"
        >
          + Trope
        </button>
      </div>

      {mine ? (
        <div className="mt-5 flex rounded-full bg-soft p-1" role="radiogroup" aria-label="Status">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={mine.status === s}
              onClick={() => mine.status !== s && changeStatus(book, s)}
              className={`flex-1 rounded-full px-1 py-[9px] text-xs font-medium ${mine.status === s ? "bg-card text-ink shadow-seg" : "text-muted"}`}
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => changeStatus(book, "want")}
            className="flex items-center justify-center gap-2 rounded-2xl bg-ink p-3.5 text-sm font-semibold text-inv shadow-card"
          >
            <IconPlus className="h-[18px] w-[18px]" />
            Want to read
          </button>
          <button
            type="button"
            onClick={() => changeStatus(book, "reading")}
            className="flex items-center justify-center gap-2 rounded-2xl border border-hair bg-card p-3.5 text-sm font-semibold shadow-card"
          >
            <IconBook className="h-[18px] w-[18px]" />
            Start reading
          </button>
        </div>
      )}

      {mine && mine.status !== "want" && (
        <div className={`mt-3.5 grid gap-2.5 ${mine.status === "reading" ? "grid-cols-2" : "grid-cols-1"}`}>
          {mine.status === "reading" && (
            <button
              type="button"
              onClick={() => focus.start(book, mine)}
              className="flex items-center justify-center gap-2 rounded-2xl bg-ink p-3.5 text-sm font-semibold text-inv shadow-card"
            >
              <IconPlay className="h-[18px] w-[18px]" />
              Start session
            </button>
          )}
          <button
            type="button"
            onClick={() => openSheet(
                <NoteSheet book={book} page={mine.current_page} percent={Number(mine.current_percent)} mode={mine.progress_mode} onSaved={reload} />,
              )}
            className="flex items-center justify-center gap-2 rounded-2xl border border-hair bg-card p-3.5 text-sm font-semibold shadow-card"
          >
            <IconPlus className="h-[18px] w-[18px]" />
            Add a note
          </button>
        </div>
      )}

      {mine?.status === "reading" && (
        <Progress
          entry={mine}
          readers={readers(book.id)}
          onUpdate={() => openSheet(<UpdatePageSheet book={book} entry={mine} />)}
        />
      )}

      <ReadHereCard book={book} />

      <Together readers={readers(book.id)} onInvite={() => openSheet(<ReadTogetherSheet book={book} />)} />
      <VibeCard book={book} entry={mine} onEdit={() => openSheet(<FinishSheet book={book} />)} />

      <Section title="Notes" note={notes ? `${notes.length} so far` : ""} />
      <NotesList
        notes={notes}
        entry={mine}
        revealing={revealing}
        onLike={like}
        onReply={(n) => openSheet(<ReplySheet note={n} bookTitle={book.title} onChanged={reload} />)}
        onShare={(n) => shareQuote(n, book)}
        onMore={(n) => openSheet(noteMoreSheet(n, profile?.id, reload))}
      />

      {mine && (
        <>
          <button
            type="button"
            role="switch"
            aria-checked={mine.hidden}
            onClick={async () => {
              const { error } = await setHidden(book, !mine.hidden);
              toast(error ?? (mine.hidden ? "Friends can see this book again" : "Hidden from friends"));
            }}
            className="mt-6 flex w-full items-center gap-3 rounded-[18px] border border-hair bg-card px-3.5 py-3 text-left shadow-card"
          >
            <span className="flex-1">
              <span className="block text-sm font-semibold">Hide from friends</span>
              <span className="block text-xs text-muted">Friends won&apos;t see this book on your shelf, your notes on it, or when you start or finish it.</span>
            </span>
            <span className={`relative h-[30px] w-[50px] flex-none rounded-full transition-colors ${mine.hidden ? "bg-ink" : "bg-soft"}`}>
              <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-card shadow-seg transition-[left] ${mine.hidden ? "left-[23px]" : "left-[3px]"}`} />
            </span>
          </button>
          <div className="mt-4 text-center">
            <button type="button" className="linkbtn text-[13px] text-muted" onClick={() => openSheet(<RemoveSheet book={book} />)}>
              Remove from my shelf
            </button>
          </div>
        </>
      )}
    </>
  );
}

/** Your place with a slider (prototype .pcard + .trk), by pages or by percent. */
function Progress({ entry, readers, onUpdate }: { entry: ShelfEntry; readers: Reader[]; onUpdate: () => void }) {
  const { book } = entry;
  const { setPage, setPercent, setMode } = useShelf();
  const { toast } = useUi();
  const finishSheet = useFinishSheet();
  const [drag, setDrag] = useState<number | null>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const byPercent = entry.progress_mode === "percent";
  const value = drag ?? (byPercent ? Math.round(Number(entry.current_percent)) : entry.current_page);
  const max = byPercent ? 100 : (book.pages ?? 0);
  const p = max ? Math.min(100, (value / max) * 100) : 0;

  // Save when the finger lifts (the native "change" event), not on every move.
  useEffect(() => {
    const el = rangeRef.current;
    if (!el) return;
    const commit = async () => {
      const v = Number(el.value);
      const r = byPercent ? await setPercent(book, v) : await setPage(book, v);
      setDrag(null);
      if (r.error) toast(r.error);
      else if (r.finished) finishSheet(book);
    };
    el.addEventListener("change", commit);
    return () => el.removeEventListener("change", commit);
  }, [book, byPercent, setPage, setPercent, toast, finishSheet]);

  async function switchMode(mode: "pages" | "percent") {
    if (mode === entry.progress_mode) return;
    const { error } = await setMode(book, mode);
    if (error) toast(error);
  }

  return (
    <div className="mt-4 rounded-[22px] border border-hair bg-card p-[18px] shadow-card">
      <div className="flex items-baseline justify-between">
        <span className="text-[28px] font-bold tracking-[-0.02em]">{byPercent ? `${value}%` : `p. ${value}`}</span>
        <span className="flex items-center gap-2.5">
          {!byPercent && book.pages && <span className="text-[13px] text-muted">of {book.pages}</span>}
          <button type="button" className="pill" onClick={onUpdate}>
            Update
          </button>
        </span>
      </div>

      {max ? (
        <>
          <div className="relative mt-1.5 h-[58px]">
            <div className="absolute inset-x-0 bottom-3 h-2 rounded-lg bg-soft" />
            <div className="absolute bottom-3 left-0 h-2 rounded-lg bg-ink" style={{ width: `${p}%` }} />
            {readers
              .filter((r) => r.status === "reading" || r.status === "read")
              .map((r) => {
                const at = position(r, book.pages);
                if (at === null) return null;
                return (
                  <span
                    key={r.person.id}
                    className="absolute bottom-[26px] -translate-x-1/2"
                    style={{ left: `${Math.min(100, at * 100)}%` }}
                    title={`${r.person.name || r.person.username} is ${r.progress_mode === "percent" ? `at ${Math.round(r.current_percent)}%` : `on p. ${r.current_page}`}`}
                  >
                    <Avatar person={r.person} size={26} friend className="border-2 border-card" />
                  </span>
                );
              })}
            <span
              className="pointer-events-none absolute bottom-1.5 h-5 w-5 -translate-x-1/2 rounded-full border-4 border-card bg-ink shadow-[0_2px_6px_rgba(0,0,0,.3)]"
              style={{ left: `${p}%` }}
            />
            <input
              ref={rangeRef}
              type="range"
              min={0}
              max={max}
              value={value}
              aria-label={byPercent ? "How far you are, in percent" : "Your page"}
              onChange={(e) => setDrag(Number(e.target.value))}
              className="absolute inset-x-0 bottom-0 m-0 h-[34px] w-full touch-none opacity-0"
            />
          </div>
          <div className="text-xs text-muted">
            Drag to your {byPercent ? "place" : "page"}. Friends&apos; notes unlock as you pass them.
          </div>
        </>
      ) : (
        <div className="mt-2 text-xs text-muted">Tap Update to add how many pages it has, or track by percent.</div>
      )}

      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-xs text-muted">Track by</span>
        <div className="flex rounded-full bg-soft p-[3px]" role="radiogroup" aria-label="Track by">
          {(
            [
              ["pages", "Pages"],
              ["percent", "Percent"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={entry.progress_mode === m}
              onClick={() => switchMode(m)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${entry.progress_mode === m ? "bg-card text-ink shadow-seg" : "text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Your rating and the vibe check (prototype vibeHTML). */
function VibeCard({ book, entry, onEdit }: { book: Book; entry: ShelfEntry | undefined; onEdit: () => void }) {
  const { setRating } = useShelf();
  const { toast } = useUi();
  const [avg, setAvg] = useState<VibeAverage | null | undefined>(undefined);

  useEffect(() => {
    const load = () => bookVibes(supabaseBrowser(), book.id).then(setAvg);
    load();
    window.addEventListener("dogear:vibes", load);
    return () => window.removeEventListener("dogear:vibes", load);
  }, [book.id]);

  const finished = entry?.status === "read";
  return (
    <div className="mt-3 rounded-[22px] border border-hair bg-card p-[18px] shadow-card">
      {finished && (
        <div className="mb-1.5 flex items-center justify-between border-b border-line pt-1.5 pb-2.5">
          <b className="text-sm font-semibold">Your rating</b>
          <Stars
            value={entry.rating ? Number(entry.rating) : 0}
            onChange={async (v) => {
              const { error } = await setRating(book, v || null);
              if (error) toast(error);
            }}
          />
        </div>
      )}
      <div className="mb-1.5 flex items-center justify-between">
        <b className="text-base font-bold">Vibe check</b>
        <span className="text-xs text-muted">{avg ? `from ${avg.readers} ${avg.readers === 1 ? "reader" : "readers"}` : "No vibes yet"}</span>
      </div>
      {VIBES.map(([k, label]) => {
        const Icon = VIBE_ICON[k];
        const v = avg ? avg[k] : 0;
        return (
          <div key={k} className="grid grid-cols-[70px_1fr_28px] items-center gap-2.5 py-[7px]">
            <span className="text-[13px] font-medium">{label}</span>
            <span className="flex gap-1.5" aria-label={`${label} ${v} out of 5`}>
              {[1, 2, 3, 4, 5].map((i) => (
                <Icon key={i} className={`h-5 w-5 ${v >= i - 0.25 ? "opacity-100" : v >= i - 0.75 ? "opacity-55" : "opacity-[.18]"}`} />
              ))}
            </span>
            <span className="text-right text-xs text-muted tabular-nums">{avg ? v.toFixed(1) : "-"}</span>
          </div>
        );
      })}
      {(entry?.status === "read" || entry?.status === "dnf") && (
        <button type="button" className="btn mt-3 py-[13px]" onClick={onEdit}>
          Add or change your vibes
        </button>
      )}
    </div>
  );
}

/** Who else has this book (prototype .together). */
function Together({ readers, onInvite }: { readers: Reader[]; onInvite: () => void }) {
  const names = readers.map((r) => r.person.name?.split(" ")[0] || r.person.username || "A friend");
  const list = names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  return (
    <div className="mt-2.5 flex items-center gap-3 rounded-[18px] border border-hair bg-card px-3.5 py-3 shadow-card">
      <span className="flex">
        {readers.slice(0, 3).map((r, i) => (
          <Avatar key={r.person.id} person={r.person} size={26} friend className={`border-2 border-card ${i ? "-ml-2" : ""}`} />
        ))}
      </span>
      <span className="flex-1 text-[13px] leading-[1.35] text-muted">
        {readers.length ? (
          <>
            <b className="font-semibold text-ink">{list}</b> {readers.length > 1 ? "have" : "has"} this too
          </>
        ) : (
          "None of your friends have this yet"
        )}
      </span>
      <button type="button" className="pill" onClick={onInvite}>
        Invite
      </button>
    </div>
  );
}

/** Notes in page order, with "You're on p. X" where you are (prototype listHTML). */
function NotesList({
  notes,
  entry,
  revealing,
  onLike,
  onReply,
  onShare,
  onMore,
}: {
  notes: Note[] | null;
  entry: ShelfEntry | undefined;
  revealing: Set<string>;
  onLike: (n: Note) => void;
  onReply: (n: Note) => void;
  onShare: (n: Note) => void;
  onMore: (n: Note) => void;
}) {
  if (!notes) return <div className="h-32 rounded-[24px] bg-soft" aria-hidden="true" />;
  if (!notes.length) return <Empty>No notes yet. Leave the first one.</Empty>;
  const showMarker = entry?.status === "reading";
  const pages = entry?.book.pages ?? null;
  const mine = entry ? position(entry, pages) : null;
  const markerAt = showMarker
    ? notes.findIndex((n) => {
        const at = pointPosition(n.page, n.percent, pages);
        return at !== null && mine !== null ? at > mine : (n.page ?? 0) > (entry?.current_page ?? 0);
      })
    : -1;
  const marker = (
    <div key="here" className="mt-1.5 mb-5 flex justify-center">
      <span className="rounded-full bg-ink px-3.5 py-[7px] text-xs font-semibold text-inv">
        {entry?.progress_mode === "percent" ? `You're at ${Math.round(Number(entry.current_percent))}%` : `You're on p. ${entry?.current_page}`}
      </span>
    </div>
  );
  const out: React.ReactNode[] = [];
  notes.forEach((n, i) => {
    if (i === markerAt) out.push(marker);
    out.push(<NoteCard key={n.id} note={n} revealing={revealing.has(n.id)}
        onLike={onLike}
        onReply={onReply}
        onShare={onShare}
        onMore={onMore}
        pages={pages}
        mode={entry?.progress_mode}
        className="mb-3.5"
      />);
  });
  if (showMarker && markerAt === -1) out.push(marker);
  return <div>{out}</div>;
}

function RemoveSheet({ book }: { book: Book }) {
  const { remove } = useShelf();
  const { closeSheet, toast } = useUi();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <h3 className="text-xl">Remove from your shelf?</h3>
      <div className="mt-1 text-[13px] text-muted">
        {book.title} will come off your shelf, along with your page. You can add it again any time.
      </div>
      <button
        type="button"
        className="btn mt-5"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const { error } = await remove(book.id);
          setBusy(false);
          closeSheet();
          toast(error ?? "Removed from your shelf");
        }}
      >
        {busy ? "Removing…" : "Remove"}
      </button>
      <div className="mt-1 text-center">
        <button type="button" className="linkbtn text-muted" onClick={closeSheet}>
          Keep it
        </button>
      </div>
    </>
  );
}

function BackPill({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute top-3.5 left-5 z-2 flex items-center gap-1 rounded-full bg-[rgba(255,253,249,.6)] py-2 pr-3.5 pl-2.5 text-[13px] font-medium text-[#111] backdrop-blur-[10px]"
    >
      <IconBack className="h-4 w-4" />
      Back
    </button>
  );
}

function BackOnly({ onBack }: { onBack: () => void }) {
  return (
    <div className="relative -mx-5 h-[310px]">
      <BackPill onClick={onBack} />
    </div>
  );
}
