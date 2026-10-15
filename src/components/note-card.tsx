"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar } from "./avatar";
import { Cover } from "./cover";
import { IconHeart, IconLock, IconPause, IconPlay, IconReply, IconShare } from "./icons";
import { useFriends } from "./friends-provider";
import { useProfile } from "./profile-provider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ago, clock, fakeWave, type Note } from "@/lib/notes";
import { pointLabel } from "@/lib/books";
import { TABS } from "@/lib/annotations";
import { InkSketch } from "./reader/ink";

type Props = {
  note: Note;
  /** Home deck and saved lines show which book; the book page doesn't. */
  showBook?: boolean;
  /** Playing the unlock animation for this note. */
  revealing?: boolean;
  onLike?: (note: Note) => void;
  onReply?: (note: Note) => void;
  onShare?: (note: Note) => void;
  /** The book's page count and how the reader tracks it, to show places in their units. */
  pages?: number | null;
  mode?: "pages" | "percent";
  /** "More" menu: report, block. Shown on other people's notes. */
  onMore?: (note: Note) => void;
  className?: string;
  style?: React.CSSProperties;
};

/** A note card (prototype noteCard): who, page, the note itself, likes and replies. */
export function NoteCard({ note, showBook, revealing, onLike, onReply, onShare, pages, mode = "pages", onMore, className = "", style }: Props) {
  const { person } = useFriends();
  const { profile } = useProfile();
  const author = person(note.user_id);
  const mine = note.user_id === profile?.id;
  const where = pointLabel(note.page, note.percent, pages ?? note.book_pages ?? null, mode);

  return (
    <div
      className={`flex flex-col rounded-[24px] border border-hair bg-card p-5 shadow-card ${className}`}
      style={style}
      data-note={note.id}
    >
      <div className="flex items-center gap-2.5">
        <Avatar person={author ?? { id: note.user_id, name: "?" }} friend={!mine} />
        <div className="min-w-0">
          <div className="truncate text-sm leading-[1.2] font-semibold">{mine ? "You" : author?.name || author?.username || "A friend"}</div>
          <div className="truncate text-xs text-muted">{showBook ? note.book_title : note.locked ? "" : ago(note.created_at)}</div>
        </div>
        {showBook && (
          <span className="ml-auto flex">
            <Cover thumb book={{ title: note.book_title ?? "", author: "", cover_url: note.book_cover ?? null }} className="w-7" style={{ borderRadius: 3, boxShadow: "none", padding: 2 }} />
          </span>
        )}
        {mine && note.shared === false && (
          <span className={`flex items-center gap-1 rounded-full border border-line px-2 py-1 text-[11px] font-medium whitespace-nowrap text-muted ${showBook ? "ml-2" : "ml-auto"}`}>
            <IconLock className="h-3 w-3" />
            Only you
          </span>
        )}
        <span
          className={`rounded-full bg-soft px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${showBook || (mine && note.shared === false) ? "ml-2" : "ml-auto"}`}
        >
          {where}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-center gap-2.5 pt-3 pb-2">
        {note.locked || revealing ? (
          <div className={`relative flex min-h-[110px] flex-1 flex-col justify-center ${revealing ? "reveal" : ""}`}>
            <div className="lock-blur">{revealing ? <Body note={note} /> : <Placeholder kind={note.kind} />}</div>
            <span className="lock-chip absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-inv shadow-[0_10px_20px_-10px_rgba(0,0,0,.5)]">
              <IconLock className="h-3.5 w-3.5" />
              {revealing ? "Unlocked" : `Reach ${where} to read`}
            </span>
          </div>
        ) : (
          <Body note={note} />
        )}
      </div>

      {!note.locked && (
        <div className="flex items-center gap-3.5 text-xs text-muted">
          <FootButton label={note.liked ? "Unlike" : "Like"} on={note.liked} onClick={onLike && (() => onLike(note))}>
            <IconHeart className={`h-[18px] w-[18px] ${note.liked ? "[&_path]:fill-current" : ""}`} />
            {note.likes}
          </FootButton>
          <FootButton label="Replies" onClick={onReply && (() => onReply(note))}>
            <IconReply className="h-[18px] w-[18px]" />
            {note.replies || ""}
          </FootButton>
          {note.kind === "quote" && onShare && (
            <FootButton label="Share as image" onClick={() => onShare(note)}>
              <IconShare className="h-[18px] w-[18px]" />
            </FootButton>
          )}
          <span className="ml-auto">{showBook ? ago(note.created_at) : ""}</span>
          {onMore && (
            <FootButton label={mine ? "Delete or more" : "More"} onClick={() => onMore(note)}>
              <span className="px-1 text-base leading-none tracking-[1px]">•••</span>
            </FootButton>
          )}
        </div>
      )}
    </div>
  );
}

function FootButton({ label, on, onClick, children }: { label: string; on?: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      disabled={!onClick}
      onClick={onClick}
      className={`flex items-center gap-[5px] py-1 text-[13px] ${on ? "text-ink" : "text-muted"}`}
    >
      {children}
    </button>
  );
}

export function Body({ note }: { note: Note }) {
  const tab = note.tab ? TABS[note.tab] : null;
  // Your coloured tab, if the note has one.
  const tint = tab ? { background: `${tab.colour}66` } : undefined;
  if (note.kind === "ink")
    return note.ink ? <InkSketch ink={note.ink} className="max-w-full text-ink" /> : null;
  if (note.kind === "quote")
    return (
      <>
        <p className="m-0 text-lg leading-normal font-medium tracking-[-0.01em]">
          <mark className={`quote-mark ${note.mark === "underline" ? "underline decoration-2 underline-offset-4" : ""}`} style={tint}>
            {note.quote}
          </mark>
        </p>
        {tab && <span className="text-xs text-muted">{tab.label}</span>}
        {note.text && <p className="m-0 text-[15px] text-muted">{note.text}</p>}
      </>
    );
  if (note.kind === "thought")
    return (
      <>
        {note.quote && (
          <p className="m-0 text-[15px] text-muted">
            <mark className="quote-mark" style={tint}>
              {note.quote}
            </mark>
          </p>
        )}
        <p className="m-0 text-[19px] leading-[1.45] font-medium tracking-[-0.01em]">{note.text}</p>
      </>
    );
  return (
    <>
      {note.quote && (
        <p className="m-0 text-[15px] text-muted">
          <mark className="quote-mark" style={tint}>
            {note.quote}
          </mark>
        </p>
      )}
      <VoicePlayer note={note} />
    </>
  );
}

/** Stand-in shapes behind the blur. The real words never reach the phone. */
function Placeholder({ kind }: { kind: Note["kind"] }) {
  if (kind === "voice")
    return (
      <div className="flex items-center gap-3 rounded-full bg-soft py-1.5 pr-4 pl-1.5">
        <span className="h-10 w-10 flex-none rounded-full bg-ink" />
        <span className="flex h-[30px] flex-1 items-center gap-0.5">
          {fakeWave("locked").map((h, i) => (
            <i key={i} className="min-h-[3px] flex-1 rounded-[3px] bg-muted opacity-40" style={{ height: `${h}%` }} />
          ))}
        </span>
      </div>
    );
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <span className="h-4 w-[92%] rounded bg-hl" />
      <span className="h-4 w-[78%] rounded bg-hl" />
      <span className="h-4 w-[55%] rounded bg-hl" />
    </div>
  );
}

/** Voice note with a waveform that fills as it plays (prototype .voice). */
function VoicePlayer({ note }: { note: Note }) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const raf = useRef(0);
  const wave = note.wave?.length ? note.wave : fakeWave(note.id);

  useEffect(() => () => stop(), []); // stop when the card goes away

  function stop() {
    cancelAnimationFrame(raf.current);
    audio.current?.pause();
    setPlaying(false);
  }

  async function toggle() {
    if (playing) return stop();
    if (!audio.current) {
      if (!note.audio_path) return;
      const { data } = await supabaseBrowser().storage.from("voice").createSignedUrl(note.audio_path, 3600);
      if (!data) return;
      audio.current = new Audio(data.signedUrl);
      audio.current.onended = () => {
        stop();
        setProgress(0);
      };
    }
    await audio.current.play().catch(() => {});
    setPlaying(true);
    const tick = () => {
      const a = audio.current;
      if (!a) return;
      setProgress(Math.min(1, a.currentTime / (note.duration || a.duration || 1)));
      raf.current = requestAnimationFrame(tick);
    };
    tick();
  }

  return (
    <div className="flex items-center gap-3 rounded-full bg-soft py-1.5 pr-4 pl-1.5">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className="grid h-10 w-10 flex-none place-items-center rounded-full bg-ink text-inv"
      >
        {playing ? <IconPause className="h-[15px] w-[15px]" /> : <IconPlay className="h-[15px] w-[15px]" />}
      </button>
      <span className="flex h-[30px] min-w-0 flex-1 items-center gap-0.5">
        {wave.map((h, i) => (
          <i
            key={i}
            className={`min-h-[3px] flex-1 rounded-[3px] ${i / wave.length < progress ? "bg-ink" : "bg-muted opacity-40"}`}
            style={{ height: `${h}%` }}
          />
        ))}
      </span>
      <span className="text-xs text-muted tabular-nums">{clock(note.duration ?? 0)}</span>
    </div>
  );
}
