"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { NoteCard } from "./note-card";
import { ReplySheet } from "./note-sheets";
import { ReportSheet } from "./safety-sheets";
import { IconBack, IconNext } from "./icons";
import { Empty } from "./bits";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { toggleLike } from "./use-notes";
import { supabaseBrowser } from "@/lib/supabase/client";
import { feedNotes, type Note } from "@/lib/notes";

/**
 * Open notes first as the server sends them, with locked ones (friends further
 * ahead) mixed in every third card, so the spoiler lock shows up early.
 */
function mixLocked(all: Note[]) {
  const open = all.filter((n) => !n.locked);
  const locked = all.filter((n) => n.locked);
  const out: Note[] = [];
  while (open.length || locked.length) {
    out.push(...open.splice(0, out.length === 0 ? 1 : 2));
    if (locked.length) out.push(locked.shift()!);
  }
  return out;
}

// Stacked cards behind the top one (prototype .card[data-d]).
const DEPTH = [
  { transform: "none", opacity: 1 },
  { transform: "translateY(14px) scale(.95)", opacity: 0.9 },
  { transform: "translateY(28px) scale(.9)", opacity: 0.6 },
  { transform: "translateY(28px) scale(.9)", opacity: 0 },
];

/** Friends' notes as a swipeable deck on Home (prototype .deck). */
export function NoteDeck({ onShare }: { onShare?: (n: Note) => void }) {
  const { shelf } = useShelf();
  const { openSheet } = useUi();
  const router = useRouter();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [k, setK] = useState(0);
  const [drag, setDrag] = useState<{ dx: number; out?: number } | null>(null);
  const start = useRef<number | null>(null);
  const pageKey = (shelf ?? []).map((e) => `${e.book.id}:${e.current_page}:${e.current_percent}:${e.status}`).join(",");

  // Load once, then again only when your place in a book changes. Your shelf
  // arriving (unknown to known) isn't a change.
  const lastKey = useRef<string | null>(null);
  const key = shelf ? pageKey : "?";
  useEffect(() => {
    const prev = lastKey.current;
    lastKey.current = key;
    if (prev === null || (prev !== key && prev !== "?")) feedNotes(supabaseBrowser()).then((n) => n && setNotes(mixLocked(n)));
  }, [key]);

  if (!notes) return <div className="h-[330px] rounded-[24px] bg-soft" aria-hidden="true" />;
  if (!notes.length) return <Empty>Notes from friends show up here as you read together.</Empty>;

  const n = notes.length;
  const at = ((k % n) + n) % n;
  const order = [...notes.slice(at), ...notes.slice(0, at)].slice(0, 4);
  const next = () => setK((x) => x + 1);
  const prev = () => setK((x) => x - 1);

  async function like(note: Note) {
    const updated = await toggleLike(note);
    setNotes((ns) => ns?.map((x) => (x.id === note.id ? updated : x)) ?? ns);
  }

  const reload = () => feedNotes(supabaseBrowser()).then((x) => x && setNotes(mixLocked(x)));

  return (
    <>
      <div className="relative mt-1 h-[330px] touch-pan-y">
        {order
          .map((note, d) => {
            const top = d === 0;
            const style: React.CSSProperties = top && drag
              ? {
                  transform: drag.out !== undefined ? `translateX(${drag.out}px) rotate(${drag.out / 22}deg)` : `translateX(${drag.dx}px) rotate(${drag.dx / 18}deg)`,
                  opacity: drag.out !== undefined ? 0 : 1,
                  transition: drag.out !== undefined ? "transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s" : "none",
                }
              : { ...DEPTH[d], transition: "transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s" };
            return (
              <div
                key={note.id}
                className="absolute inset-x-0 top-0 h-[300px] select-none"
                style={{ ...style, zIndex: 10 - d }}
                aria-hidden={!top}
                onPointerDown={
                  top
                    ? (e) => {
                        if ((e.target as HTMLElement).closest("button")) return;
                        start.current = e.clientX;
                        setDrag({ dx: 0 });
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                      }
                    : undefined
                }
                onPointerMove={top ? (e) => start.current !== null && setDrag({ dx: e.clientX - start.current }) : undefined}
                onPointerUp={
                  top
                    ? () => {
                        if (start.current === null) return;
                        start.current = null;
                        const dx = drag?.dx ?? 0;
                        if (Math.abs(dx) > 90) {
                          setDrag({ dx, out: dx > 0 ? 520 : -520 });
                          setTimeout(() => {
                            setDrag(null);
                            next();
                          }, 260);
                        } else if (Math.abs(dx) < 6) {
                          setDrag(null);
                          router.push(`/book/${note.book_id}`);
                        } else setDrag(null);
                      }
                    : undefined
                }
                onPointerCancel={() => {
                  start.current = null;
                  setDrag(null);
                }}
              >
                <NoteCard
                  note={note}
                  showBook
                  className="h-full overflow-hidden"
                  onLike={like}
                  onReply={(x) => openSheet(<ReplySheet note={x} bookTitle={x.book_title ?? ""} onChanged={reload} />)}
                  onShare={onShare}
                  onMore={(x) => openSheet(<ReportSheet target={{ note: x }} onDone={reload} />)}
                />
              </div>
            );
          })
          .reverse()}
      </div>
      <div className="mt-0.5 flex justify-center gap-2.5">
        <DeckButton label="Previous note" onClick={prev}>
          <IconBack className="h-[18px] w-[18px]" />
        </DeckButton>
        <span className="min-w-[52px] self-center text-center text-xs text-muted">
          {at + 1} of {n}
        </span>
        <DeckButton label="Next note" onClick={next}>
          <IconNext className="h-[18px] w-[18px]" />
        </DeckButton>
      </div>
    </>
  );
}

function DeckButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-line bg-card"
    >
      {children}
    </button>
  );
}
