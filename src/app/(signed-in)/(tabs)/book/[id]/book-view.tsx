"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Cover } from "@/components/cover";
import { Empty } from "@/components/bits";
import { IconBack, IconBook, IconPlus } from "@/components/icons";
import { UpdatePageSheet } from "@/components/book-sheets";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { STATUS_LABEL, STATUSES, pct, type Book, type ShelfEntry, type Status } from "@/lib/books";

/** A book's page (prototype renderBook): immersive cover header, status, progress. */
export function BookView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { entry, loadBook, setStatus } = useShelf();
  const { toast, openSheet } = useUi();
  const [loaded, setLoaded] = useState<{ id: string; book: Book | null } | null>(null);
  const mine = entry(id);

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

      {mine?.status === "reading" && (
        <Progress entry={mine} onUpdate={() => openSheet(<UpdatePageSheet book={book} page={mine.current_page} />)} />
      )}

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
function Progress({ entry, onUpdate }: { entry: ShelfEntry; onUpdate: () => void }) {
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
          <div className="text-xs text-muted">Drag to your page.</div>
        </>
      ) : (
        <div className="mt-2 text-xs text-muted">Tap Update page to add how many pages it has.</div>
      )}
    </div>
  );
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
