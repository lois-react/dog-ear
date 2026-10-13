"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Cover } from "@/components/cover";
import { Empty } from "@/components/bits";
import { IconBack, IconBook, IconPlay, IconPlus } from "@/components/icons";
import { useFocus } from "@/components/focus";
import { UpdatePageSheet } from "@/components/book-sheets";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { Section } from "@/components/bits";
import { NoteCard } from "@/components/note-card";
import { NoteSheet, ReadTogetherSheet, ReplySheet } from "@/components/note-sheets";
import { useFriends, type Reader } from "@/components/friends-provider";
import { useBookNotes } from "@/components/use-notes";
import { STATUS_LABEL, STATUSES, pct, type Book, type ShelfEntry, type Status } from "@/lib/books";
import type { Note } from "@/lib/notes";

/** A book's page (prototype renderBook): immersive cover header, status, progress. */
export function BookView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { entry, loadBook, setStatus } = useShelf();
  const { toast, openSheet } = useUi();
  const [loaded, setLoaded] = useState<{ id: string; book: Book | null } | null>(null);
  const mine = entry(id);
  const { readers } = useFriends();
  const focus = useFocus();
  const { notes, revealing, reload, like } = useBookNotes(id, mine?.current_page, mine?.status);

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
    else if (status === "read") toast("Finished! Moved to Finished");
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
              onClick={() => focus.start(book, mine.current_page)}
              className="flex items-center justify-center gap-2 rounded-2xl bg-ink p-3.5 text-sm font-semibold text-inv shadow-card"
            >
              <IconPlay className="h-[18px] w-[18px]" />
              Start session
            </button>
          )}
          <button
            type="button"
            onClick={() => openSheet(<NoteSheet book={book} page={mine.current_page} onSaved={reload} />)}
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
          onUpdate={() => openSheet(<UpdatePageSheet book={book} page={mine.current_page} />)}
        />
      )}

      <Together readers={readers(book.id)} onInvite={() => openSheet(<ReadTogetherSheet book={book} />)} />

      <Section title="Notes" note={notes ? `${notes.length} so far` : ""} />
      <NotesList
        notes={notes}
        entry={mine}
        revealing={revealing}
        onLike={like}
        onReply={(n) => openSheet(<ReplySheet note={n} bookTitle={book.title} onChanged={reload} />)}
      />

      {mine && (
        <div className="mt-6 text-center">
          <button type="button" className="linkbtn text-[13px] text-muted" onClick={() => openSheet(<RemoveSheet book={book} />)}>
            Remove from my shelf
          </button>
        </div>
      )}
    </>
  );
}

/** Your page with a slider (prototype .pcard + .trk). */
function Progress({ entry, readers, onUpdate }: { entry: ShelfEntry; readers: Reader[]; onUpdate: () => void }) {
  const { book } = entry;
  const { setPage } = useShelf();
  const { toast } = useUi();
  const [drag, setDrag] = useState<number | null>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const page = drag ?? entry.current_page;
  const p = pct(page, book.pages);

  // Save when the finger lifts (the native "change" event), not on every move.
  useEffect(() => {
    const el = rangeRef.current;
    if (!el) return;
    const commit = async () => {
      const r = await setPage(book, Number(el.value));
      setDrag(null);
      if (r.error) toast(r.error);
      else if (r.finished) toast("Finished! Moved to Finished");
    };
    el.addEventListener("change", commit);
    return () => el.removeEventListener("change", commit);
  }, [book, setPage, toast]);

  return (
    <div className="mt-4 rounded-[22px] border border-hair bg-card p-[18px] shadow-card">
      <div className="flex items-baseline justify-between">
        <span className="text-[28px] font-bold tracking-[-0.02em]">p. {page}</span>
        <span className="flex items-center gap-2.5">
          {book.pages && <span className="text-[13px] text-muted">of {book.pages}</span>}
          <button type="button" className="pill" onClick={onUpdate}>
            Update page
          </button>
        </span>
      </div>

      {book.pages ? (
        <>
          <div className="relative mt-1.5 h-[58px]">
            <div className="absolute inset-x-0 bottom-3 h-2 rounded-lg bg-soft" />
            <div className="absolute bottom-3 left-0 h-2 rounded-lg bg-ink" style={{ width: `${p}%` }} />
            {readers
              .filter((r) => r.status === "reading" || r.status === "read")
              .map((r) => (
                <span
                  key={r.person.id}
                  className="absolute bottom-[26px] -translate-x-1/2"
                  style={{ left: `${pct(r.status === "read" ? (book.pages ?? 0) : r.current_page, book.pages)}%` }}
                  title={`${r.person.name || r.person.username} is on p. ${r.current_page}`}
                >
                  <Avatar person={r.person} size={26} friend className="border-2 border-card" />
                </span>
              ))}
            <span
              className="pointer-events-none absolute bottom-1.5 h-5 w-5 -translate-x-1/2 rounded-full border-4 border-card bg-ink shadow-[0_2px_6px_rgba(0,0,0,.3)]"
              style={{ left: `${p}%` }}
            />
            <input
              ref={rangeRef}
              type="range"
              min={0}
              max={book.pages}
              value={page}
              aria-label="Your page"
              onChange={(e) => setDrag(Number(e.target.value))}
              className="absolute inset-x-0 bottom-0 m-0 h-[34px] w-full touch-none opacity-0"
            />
          </div>
          <div className="text-xs text-muted">Drag to your page. Friends&apos; notes unlock as you pass them.</div>
        </>
      ) : (
        <div className="mt-2 text-xs text-muted">Tap Update page to add how many pages it has.</div>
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
}: {
  notes: Note[] | null;
  entry: ShelfEntry | undefined;
  revealing: Set<string>;
  onLike: (n: Note) => void;
  onReply: (n: Note) => void;
}) {
  if (!notes) return <div className="h-32 rounded-[24px] bg-soft" aria-hidden="true" />;
  if (!notes.length) return <Empty>No notes yet. Leave the first one.</Empty>;
  const showMarker = entry?.status === "reading";
  const markerAt = showMarker ? notes.findIndex((n) => n.page > entry.current_page) : -1;
  const marker = (
    <div key="here" className="mt-1.5 mb-5 flex justify-center">
      <span className="rounded-full bg-ink px-3.5 py-[7px] text-xs font-semibold text-inv">You&apos;re on p. {entry?.current_page}</span>
    </div>
  );
  const out: React.ReactNode[] = [];
  notes.forEach((n, i) => {
    if (i === markerAt) out.push(marker);
    out.push(<NoteCard key={n.id} note={n} revealing={revealing.has(n.id)} onLike={onLike} onReply={onReply} className="mb-3.5" />);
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
