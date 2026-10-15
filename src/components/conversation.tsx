"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "./avatar";
import { Section } from "./bits";
import { IconLock } from "./icons";
import { personOf } from "./together-bits";
import { pointLabel } from "@/lib/books";
import { ago } from "@/lib/notes";
import type { ClubPost, Member } from "@/lib/together";

/** A message or post: the same shape for clubs and buddy reads. */
export type Said = ClubPost;

type View = "chat" | "chapter";
const VIEW_KEY = "dogear-conversation-view";

function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "chapter" ? "chapter" : "chat";
  } catch {
    return "chat";
  }
}

/**
 * One conversation for a club or buddy read, shown the way you like it: as a
 * chat, or grouped by chapter. Spoiler-safe either way: anything written
 * further into the book arrives locked (the server never sends its words).
 */
export function Conversation({
  items,
  people,
  me,
  mode,
  onSend,
  onDelete,
  onRefresh,
  moderate,
}: {
  items: Said[] | null;
  people: Member[];
  me: string;
  mode: "pages" | "percent";
  onSend: (text: string, chapter: number | null) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onRefresh: () => void;
  /** Club admins and moderators: pin posts, post announcements, remove anyone's post. */
  moderate?: { onPin: (id: string, pin: boolean) => Promise<void>; onAnnounce: (text: string) => Promise<string | null> };
}) {
  const [announce, setAnnounce] = useState(false);
  const [view, setView] = useState<View>("chat");
  const [text, setText] = useState("");
  const [chapter, setChapter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- your last choice, kept on this phone
    setView(savedView());
  }, []);

  // New messages from the others while the page is open.
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  });
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && refresh.current(), 15000);
    return () => clearInterval(t);
  }, []);

  function pick(v: View) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  }

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    const ch = view === "chapter" && chapter.trim() ? Number(chapter) : null;
    if (ch !== null && (!Number.isInteger(ch) || ch < 1 || ch > 1000)) return setError("Chapter should be a number, like 7.");
    setBusy(true);
    const err = announce && moderate ? await moderate.onAnnounce(t) : await onSend(t, ch);
    setBusy(false);
    if (err) return setError(err);
    setError(null);
    setText("");
    setAnnounce(false);
    if (view === "chat") setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 300);
  }

  const name = (id: string) => {
    const m = people.find((p) => p.user_id === id);
    return id === me ? "You" : m?.name || m?.username || "A member";
  };

  return (
    <>
      <Section
        title={view === "chat" ? "Chat" : "Discussion"}
        note={
          <span className="flex rounded-full bg-soft p-0.5" role="radiogroup" aria-label="Show as">
            {(["chat", "chapter"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                onClick={() => pick(v)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${view === v ? "bg-card text-ink shadow-seg" : "text-muted"}`}
              >
                {v === "chat" ? "Chat" : "By chapter"}
              </button>
            ))}
          </span>
        }
      />

      {items && <Pinned items={items} me={me} name={name} moderate={moderate} onDelete={onDelete} />}

      {!items ? (
        <div className="h-24 animate-pulse rounded-[22px] bg-soft" aria-hidden="true" />
      ) : view === "chat" ? (
        <ChatView items={items.filter((x) => !x.pinned)} all={all} onAll={() => setAll(true)} people={people} me={me} mode={mode} onDelete={onDelete} name={name} moderate={moderate} />
      ) : (
        <ChapterView items={items.filter((x) => !x.pinned)} people={people} me={me} mode={mode} onDelete={onDelete} name={name} moderate={moderate} />
      )}
      <div ref={end} />

      <form
        className="mt-3 rounded-[22px] border border-hair bg-card p-3 shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="flex items-end gap-2">
          {view === "chapter" && (
            <input
              aria-label="Chapter (optional)"
              className="field w-[74px] flex-none px-3 py-[11px] text-center"
              inputMode="numeric"
              placeholder="Ch."
              value={chapter}
              onChange={(e) => setChapter(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
          )}
          <textarea
            aria-label={view === "chat" ? "Message" : "Your thoughts"}
            rows={1}
            maxLength={1000}
            placeholder={view === "chat" ? "Message everyone" : "What did you make of it?"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="field max-h-32 min-h-[46px] flex-1 resize-none py-[11px]"
          />
          <button type="submit" className="btn w-auto flex-none px-4 py-[11px]" disabled={busy || !text.trim()}>
            {announce ? "Pin" : view === "chat" ? "Send" : "Post"}
          </button>
        </div>
        {moderate && (
          <label className="mt-2 flex items-center gap-2 px-1 text-[13px]">
            <input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} className="h-4 w-4 accent-current" />
            Post as an announcement (pinned at the top, open to everyone)
          </label>
        )}
        {error && (
          <p role="alert" className="mt-2 px-1 text-[13px] font-medium text-alert">
            {error}
          </p>
        )}
        <p className="mt-2 px-1 text-[11px] text-muted">
          Everything is marked with where you are, and stays hidden from anyone who hasn&apos;t got there yet.
          {view === "chapter" ? " Add a chapter number to file it under that chapter." : ""}
        </p>
      </form>
    </>
  );
}

const SHOWN = 30;

function ChatView({
  items,
  all,
  onAll,
  people,
  me,
  mode,
  onDelete,
  name,
  moderate,
}: {
  items: Said[];
  all: boolean;
  onAll: () => void;
  people: Member[];
  me: string;
  mode: "pages" | "percent";
  onDelete: (id: string) => Promise<string | null>;
  name: (id: string) => string;
  moderate?: Moderate;
}) {
  const sorted = [...items].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
  const shown = all ? sorted : sorted.slice(-SHOWN);
  return (
    <div className="rounded-[22px] border border-hair bg-card p-3.5 shadow-card">
      {sorted.length > shown.length && (
        <div className="mb-2 text-center">
          <button type="button" className="linkbtn text-[13px]" onClick={onAll}>
            Show earlier messages
          </button>
        </div>
      )}
      {!sorted.length && <p className="px-1 py-3 text-center text-sm text-muted">Nothing yet. Say hi, or share how it&apos;s going.</p>}
      <div className="flex flex-col gap-2.5">
        {shown.map((m, i) => {
          const mine = m.user_id === me;
          const who = people.find((p) => p.user_id === m.user_id);
          const where = pointLabel(m.at_page, m.at_percent, m.book_pages, mode);
          const first = i === 0 || shown[i - 1].user_id !== m.user_id;
          return (
            <div key={m.id} className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              {!mine && <span className="w-7 flex-none">{first && who && <Avatar person={personOf(who)} size={28} />}</span>}
              <div className={`flex max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
                {first && !mine && <span className="mb-0.5 px-1 text-[11px] font-semibold text-muted">{name(m.user_id)}</span>}
                {m.locked ? (
                  <span className="flex items-center gap-1.5 rounded-[18px] bg-ink px-3.5 py-2.5 text-[13px] font-medium text-inv">
                    <IconLock className="h-3.5 w-3.5" />
                    Reach {where} to read
                  </span>
                ) : (
                  <span className={`rounded-[18px] px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap ${mine ? "bg-ink text-inv" : "bg-soft"}`}>
                    <Folded text={m.text ?? ""} />
                  </span>
                )}
                <span className="mt-0.5 flex flex-wrap items-center justify-end gap-x-2 px-1 text-[11px] text-muted">
                  <span>
                    {m.created_at ? ago(m.created_at) : ""}
                    {m.chapter ? ` · ch. ${m.chapter}` : ""}
                    {m.at_page || m.at_percent ? ` · at ${where}` : ""}
                  </span>
                  {!m.locked && moderate && <PinLink id={m.id} pinned={false} moderate={moderate} />}
                  {(mine || moderate) && <DeleteLink id={m.id} onDelete={onDelete} label={mine ? "Delete" : "Remove"} />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChapterView({
  items,
  people,
  me,
  mode,
  onDelete,
  name,
  moderate,
}: {
  items: Said[];
  people: Member[];
  me: string;
  mode: "pages" | "percent";
  onDelete: (id: string) => Promise<string | null>;
  name: (id: string) => string;
  moderate?: Moderate;
}) {
  // "General" (no chapter) first, then chapter by chapter; in each, earliest place in the book first.
  const groups = new Map<number | null, Said[]>();
  const place = (p: Said) => (p.at_percent !== null ? Number(p.at_percent) / 100 : p.at_page && p.book_pages ? p.at_page / p.book_pages : 0);
  const sorted = [...items].sort(
    (a, b) => (a.chapter ?? 0) - (b.chapter ?? 0) || place(a) - place(b) || (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  for (const p of sorted) groups.set(p.chapter, [...(groups.get(p.chapter) ?? []), p]);
  if (!items.length) return <p className="rounded-[22px] bg-card px-2.5 py-[30px] text-center text-muted">Nothing yet. Start the conversation.</p>;
  return (
    <>
      {[...groups.entries()].map(([chapter, list]) => (
        <div key={chapter ?? "general"} className="mb-4">
          <div className="mb-2 text-xs font-semibold tracking-[0.04em] text-muted uppercase">{chapter ? `Chapter ${chapter}` : "General"}</div>
          <div className="flex flex-col gap-2.5">
            {list.map((p) => {
              const who = people.find((m) => m.user_id === p.user_id);
              const where = pointLabel(p.at_page, p.at_percent, p.book_pages, mode);
              return (
                <div key={p.id} className="flex flex-col gap-2.5 rounded-[22px] border border-hair bg-card p-4 shadow-card">
                  <div className="flex items-center gap-2.5">
                    {who && <Avatar person={personOf(who)} size={28} />}
                    <span className="flex-1 truncate text-sm font-semibold">{name(p.user_id)}</span>
                    <span className="rounded-full bg-hl px-2.5 py-1 text-[11px] font-semibold">{where}</span>
                  </div>
                  {p.locked ? (
                    <div className="relative flex min-h-[70px] flex-col justify-center">
                      <div className="lock-blur flex flex-col gap-2" aria-hidden="true">
                        <span className="h-3.5 w-[90%] rounded bg-hl" />
                        <span className="h-3.5 w-[70%] rounded bg-hl" />
                      </div>
                      <span className="lock-chip absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-inv">
                        <IconLock className="h-3.5 w-3.5" />
                        Reach {where} to read
                      </span>
                    </div>
                  ) : (
                    <p className="m-0 text-[15px] leading-normal whitespace-pre-wrap">
                      <Folded text={p.text ?? ""} lines />
                    </p>
                  )}
                  {!p.locked && (
                    <div className="flex items-center text-xs text-muted">
                      <span className="flex-1">{p.created_at ? ago(p.created_at) : ""}</span>
                      {moderate && <PinLink id={p.id} pinned={false} moderate={moderate} />}
                      {(p.user_id === me || moderate) && (
                        <DeleteLink id={p.id} onDelete={onDelete} label={p.user_id === me ? "Delete" : "Remove"} />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

/** Long messages start folded, so a busy conversation stays easy to scan. */
function Folded({ text, lines = false }: { text: string; lines?: boolean }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 280 || text.split("\n").length > 5;
  if (!long || open) return <>{text}</>;
  return (
    <>
      <span className={lines ? "line-clamp-5 block" : ""}>{lines ? text : `${text.slice(0, 260).trimEnd()}…`}</span>
      <button type="button" className="linkbtn mt-1 block text-[13px]" onClick={() => setOpen(true)}>
        Read more
      </button>
    </>
  );
}

function DeleteLink({ id, onDelete, label = "Delete" }: { id: string; onDelete: (id: string) => Promise<string | null>; label?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="linkbtn text-[11px] text-muted"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await onDelete(id);
        setBusy(false);
      }}
    >
      {label}
    </button>
  );
}

type Moderate = NonNullable<Parameters<typeof Conversation>[0]["moderate"]>;

function PinLink({ id, pinned, moderate }: { id: string; pinned: boolean; moderate: Moderate }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="linkbtn ml-3 text-[11px] text-muted"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await moderate.onPin(id, !pinned);
        setBusy(false);
      }}
    >
      {pinned ? "Unpin" : "Pin"}
    </button>
  );
}

/** Announcements and pinned posts, at the top in both views. */
function Pinned({
  items,
  me,
  name,
  moderate,
  onDelete,
}: {
  items: Said[];
  me: string;
  name: (id: string) => string;
  moderate?: Moderate;
  onDelete: (id: string) => Promise<string | null>;
}) {
  const pinned = items.filter((x) => x.pinned).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  if (!pinned.length) return null;
  return (
    <div className="mb-3 flex flex-col gap-2.5">
      {pinned.map((p) => (
        <div key={p.id} className="rounded-[22px] border border-hair bg-hl p-4 shadow-card">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em] uppercase">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 4h6l-1 6 4 3v2H6v-2l4-3z" />
              <path d="M12 15v6" />
            </svg>
            {p.announcement ? "Announcement" : "Pinned"} · {name(p.user_id)}
          </div>
          {p.locked ? (
            <p className="m-0 flex items-center gap-1.5 text-[13px] font-medium">
              <IconLock className="h-3.5 w-3.5" /> Pinned post further into the book: reach{" "}
              {pointLabel(p.at_page, p.at_percent, p.book_pages, "pages")} to read
            </p>
          ) : (
            <p className="m-0 text-[15px] leading-normal whitespace-pre-wrap">
              <Folded text={p.text ?? ""} lines />
            </p>
          )}
          <div className="mt-2 flex items-center text-xs text-muted">
            <span className="flex-1">{p.created_at ? ago(p.created_at) : ""}</span>
            {moderate && <PinLink id={p.id} pinned moderate={moderate} />}
            {(p.user_id === me || moderate) && (
              <span className="ml-3">
                <DeleteLink id={p.id} onDelete={onDelete} label={p.user_id === me ? "Delete" : "Remove"} />
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
