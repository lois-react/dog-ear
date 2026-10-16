"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Avatar } from "./avatar";
import { Section } from "./bits";
import { IconLock } from "./icons";
import { useUi } from "./ui";
import { personOf } from "./together-bits";
import { pointLabel } from "@/lib/books";
import { ago } from "@/lib/notes";
import type { ClubPost, Member, PostComment } from "@/lib/together";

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
  onEdit,
  social,
}: {
  items: Said[] | null;
  people: Member[];
  me: string;
  mode: "pages" | "percent";
  onSend: (text: string, chapter: number | null) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onRefresh: () => void;
  /** Club admins and moderators: pin posts, post announcements, remove anyone's post. */
  moderate?: {
    onPin: (id: string, pin: boolean) => Promise<void>;
    onAnnounce: (text: string) => Promise<string | null>;
  };
  /** Change the words of your own post. */
  onEdit?: (id: string, text: string) => Promise<string | null>;
  /** Likes and comments (book clubs). */
  social?: Social;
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
    const t = setInterval(
      () => document.visibilityState === "visible" && refresh.current(),
      15000,
    );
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
    if (ch !== null && (!Number.isInteger(ch) || ch < 1 || ch > 1000))
      return setError("Chapter should be a number, like 7.");
    setBusy(true);
    const err =
      announce && moderate ? await moderate.onAnnounce(t) : await onSend(t, ch);
    setBusy(false);
    if (err) return setError(err);
    setError(null);
    setText("");
    setAnnounce(false);
    if (view === "chat")
      setTimeout(
        () =>
          end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
        300,
      );
  }

  const name = (id: string) => {
    const m = people.find((p) => p.user_id === id);
    return id === me ? "You" : m?.name || m?.username || "A member";
  };

  return (
    <Actions value={{ me, onDelete, onEdit, moderate, social, people, mode }}>
      <Section
        title={view === "chat" ? "Chat" : "Discussion"}
        note={
          <span
            className="flex rounded-full bg-soft p-0.5"
            role="radiogroup"
            aria-label="Show as"
          >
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

      {items && <Pinned items={items} name={name} />}

      {/* The message box stays in reach while you scroll the conversation, and stops at its end. */}
      <div>
        {!items ? (
          <div
            className="h-24 animate-pulse rounded-[22px] bg-soft"
            aria-hidden="true"
          />
        ) : view === "chat" ? (
          <ChatView
            items={items.filter((x) => !x.pinned)}
            all={all}
            onAll={() => setAll(true)}
            people={people}
            me={me}
            mode={mode}
            name={name}
          />
        ) : (
          <ChapterView
            items={items.filter((x) => !x.pinned)}
            people={people}
            mode={mode}
            name={name}
          />
        )}
        <div ref={end} />

        <form
          className="sticky bottom-[calc(84px+env(safe-area-inset-bottom,0px))] z-[5] mt-3 rounded-[26px] border border-hair bg-card/95 p-2 shadow-pop backdrop-blur-md"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <div className="flex items-end gap-2">
            {view === "chapter" && (
              <input
                aria-label="Chapter (optional)"
                className="h-11 w-[58px] flex-none rounded-full bg-soft px-2 text-center text-[15px] outline-none placeholder:text-muted"
                inputMode="numeric"
                placeholder="Ch."
                value={chapter}
                onChange={(e) =>
                  setChapter(e.target.value.replace(/\D/g, "").slice(0, 4))
                }
              />
            )}
            <textarea
              aria-label={view === "chat" ? "Message" : "Your thoughts"}
              rows={1}
              maxLength={1000}
              placeholder={
                announce
                  ? "Write an announcement"
                  : view === "chat"
                    ? "Message"
                    : "What did you make of it?"
              }
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                // Grow with the message, up to a few lines.
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`;
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  window.matchMedia("(pointer: fine)").matches
                ) {
                  e.preventDefault();
                  send();
                }
              }}
              className="min-h-11 flex-1 resize-none rounded-[22px] bg-soft px-4 py-[11px] text-[15px] leading-snug outline-none placeholder:text-muted"
            />
            <button
              type="submit"
              aria-label={
                announce
                  ? "Pin announcement"
                  : view === "chat"
                    ? "Send"
                    : "Post"
              }
              className="grid h-11 w-11 flex-none place-items-center rounded-full bg-ink text-inv transition-opacity disabled:opacity-35"
              disabled={busy || !text.trim()}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
              </svg>
            </button>
          </div>
          {moderate && (
            <label className="mt-2 flex items-center gap-2 px-3 text-[12.5px]">
              <input
                type="checkbox"
                checked={announce}
                onChange={(e) => setAnnounce(e.target.checked)}
                className="h-4 w-4 accent-current"
              />
              Post as an announcement (pinned, open to everyone)
            </label>
          )}
          {error && (
            <p
              role="alert"
              className="mt-2 px-3 text-[13px] font-medium text-alert"
            >
              {error}
            </p>
          )}
        </form>
        <p className="mt-2 flex items-center gap-1.5 px-2 text-[11px] text-muted">
          <IconLock className="h-3 w-3 flex-none" />
          Spoiler-safe: what you write is marked with your page and stays hidden
          from anyone who hasn&apos;t got there.
          {view === "chapter"
            ? " Add a chapter number to file it under that chapter."
            : ""}
        </p>
      </div>
    </Actions>
  );
}

const SHOWN = 30;

/** "Today", "Yesterday", a weekday this week, or a date. */
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const start = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(today) - start(d)) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}
const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * A messenger-style chat: days marked, messages from the same person grouped,
 * likes as a little heart on the bubble. Tap a message for its options
 * (like, comment, edit, pin, delete); tap twice quickly to like it.
 */
function ChatView({
  items,
  all,
  onAll,
  people,
  me,
  mode,
  name,
}: {
  items: Said[];
  all: boolean;
  onAll: () => void;
  people: Member[];
  me: string;
  mode: "pages" | "percent";
  name: (id: string) => string;
}) {
  const sorted = [...items].sort((a, b) =>
    (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  const shown = all ? sorted : sorted.slice(-SHOWN);
  const near = (a?: Said, b?: Said) =>
    !!a &&
    !!b &&
    a.user_id === b.user_id &&
    !!a.created_at &&
    !!b.created_at &&
    Math.abs(
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    ) <
      10 * 60e3 &&
    dayLabel(a.created_at) === dayLabel(b.created_at);
  return (
    <div className="rounded-[24px] border border-hair bg-card px-3 py-4 shadow-card">
      {sorted.length > shown.length && (
        <div className="mb-3 text-center">
          <button
            type="button"
            className="rounded-full bg-soft px-3.5 py-1.5 text-[12px] font-medium"
            onClick={onAll}
          >
            Show earlier messages
          </button>
        </div>
      )}
      {!sorted.length && (
        <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-soft">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            >
              <path d="M20 5H4v11h11l5 4z" />
            </svg>
          </span>
          <b className="text-[15px] font-semibold">Start the conversation</b>
          <span className="text-[13px] text-muted">
            Say hi, or share how it&apos;s going. Nobody sees anything past
            their own page.
          </span>
        </div>
      )}
      <div className="flex flex-col">
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const next = shown[i + 1];
          const newDay =
            !!m.created_at &&
            (!prev?.created_at ||
              dayLabel(prev.created_at) !== dayLabel(m.created_at));
          const first = newDay || !near(prev, m);
          const last =
            !near(m, next) ||
            (!!next?.created_at &&
              dayLabel(next.created_at) !== dayLabel(m.created_at!));
          return (
            <div key={m.id}>
              {newDay && (
                <div
                  className="my-3 flex items-center gap-3 px-2"
                  aria-hidden="true"
                >
                  <span className="h-px flex-1 bg-line" />
                  <span className="text-[11px] font-semibold tracking-[0.04em] text-muted uppercase">
                    {dayLabel(m.created_at!)}
                  </span>
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <Bubble
                said={m}
                mine={m.user_id === me}
                who={people.find((p) => p.user_id === m.user_id)}
                name={name(m.user_id)}
                first={first}
                last={last}
                mode={mode}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Bubble({
  said: m,
  mine,
  who,
  name,
  first,
  last,
  mode,
}: {
  said: Said;
  mine: boolean;
  who?: Member;
  name: string;
  first: boolean;
  last: boolean;
  mode: "pages" | "percent";
}) {
  const a = useContext(Actions);
  const { openSheet } = useUi();
  const [liked, setLiked] = useState(!!m.liked);
  const [likes, setLikes] = useState(m.likes ?? 0);
  const taps = useRef<{ t: number; timer: number }>({ t: 0, timer: 0 });
  const where = pointLabel(m.at_page, m.at_percent, m.book_pages, mode);
  const tail = last ? (mine ? "rounded-br-[6px]" : "rounded-bl-[6px]") : "";

  async function like(on: boolean) {
    if (!a?.social || m.locked) return;
    setLiked(on);
    setLikes((n) => n + (on ? 1 : -1));
    await a.social.onLike(m.id, on);
  }

  function tap() {
    if (!a) return;
    const now = Date.now();
    // Two quick taps like it; one tap opens the options.
    if (now - taps.current.t < 300) {
      window.clearTimeout(taps.current.timer);
      taps.current.t = 0;
      if (!liked) like(true);
      return;
    }
    taps.current.t = now;
    taps.current.timer = window.setTimeout(
      () =>
        openSheet(
          <MessageSheet said={{ ...m, liked, likes }} a={a} onLike={like} />,
        ),
      300,
    );
  }

  return (
    <div
      className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${first ? "mt-3" : "mt-1"}`}
    >
      {!mine && (
        <span className="w-8 flex-none">
          {last && who && <Avatar person={personOf(who)} size={32} />}
        </span>
      )}
      <div
        className={`flex max-w-[80%] flex-col ${mine ? "items-end" : "items-start"}`}
      >
        {first && !mine && (
          <span className="mb-1 px-3 text-[12px] font-semibold text-muted">
            {name}
          </span>
        )}
        <button
          type="button"
          onClick={tap}
          aria-label={
            m.locked
              ? `Locked message from ${name}. Reach ${where} to read`
              : `Message from ${name}. Tap for options`
          }
          className={`relative rounded-[20px] px-3.5 pt-2 pb-1.5 text-left ${tail} ${
            m.locked ? "bg-soft" : mine ? "bg-ink text-inv" : "bg-soft"
          } ${likes > 0 ? "mb-3" : ""}`}
        >
          {m.locked ? (
            <span className="flex flex-col gap-1.5 py-0.5">
              <span
                className="lock-blur flex flex-col gap-1.5"
                aria-hidden="true"
              >
                <span className="h-2.5 w-40 rounded bg-hl" />
                <span className="h-2.5 w-28 rounded bg-hl" />
              </span>
              <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                <IconLock className="h-3.5 w-3.5" /> Reach {where} to read
              </span>
            </span>
          ) : (
            <span className="block text-[15px] leading-snug whitespace-pre-wrap">
              <Folded text={m.text ?? ""} />
            </span>
          )}
          <span
            className={`mt-0.5 flex justify-end gap-1.5 text-[10.5px] ${mine && !m.locked ? "text-inv/60" : "text-muted"}`}
          >
            {(m.chapter || m.at_page || m.at_percent) && (
              <span>
                {m.chapter ? `ch. ${m.chapter}` : ""}
                {m.chapter && (m.at_page || m.at_percent) ? " · " : ""}
                {m.at_page || m.at_percent ? where : ""}
              </span>
            )}
            {m.created_at && <span>{clockTime(m.created_at)}</span>}
          </span>
          {likes > 0 && (
            <span
              className={`absolute -bottom-3 flex items-center gap-1 rounded-full border border-hair bg-card px-1.5 py-0.5 text-[11px] font-semibold text-ink shadow-card ${mine ? "right-2" : "left-2"}`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-3 w-3"
                fill={liked ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />
              </svg>
              {likes}
            </span>
          )}
        </button>
        {(m.replies ?? 0) > 0 && a?.social && (
          <button
            type="button"
            className="mt-1 px-3 text-[12px] font-semibold text-muted"
            onClick={() => openSheet(<CommentsSheet said={m} a={a} />)}
          >
            {m.replies} {m.replies === 1 ? "comment" : "comments"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Options for a chat message: like, comment, then edit, pin or delete where allowed. */
function MessageSheet({
  said,
  a,
  onLike,
}: {
  said: Said;
  a: NonNullable<React.ContextType<typeof Actions>>;
  onLike: (on: boolean) => Promise<void>;
}) {
  const { openSheet, closeSheet } = useUi();
  const row =
    "flex w-full items-center gap-3 rounded-[16px] px-4 py-3.5 text-left text-[15px] font-semibold active:bg-soft";
  const mine = said.user_id === a.me;
  return (
    <>
      {!said.locked && (
        <p className="mt-1 mb-3 line-clamp-3 rounded-[18px] bg-soft px-4 py-3 text-[15px] leading-snug">
          {said.text}
        </p>
      )}
      <div className="flex flex-col">
        {a.social && !said.locked && (
          <button
            type="button"
            className={row}
            onClick={() => {
              onLike(!said.liked);
              closeSheet();
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill={said.liked ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            >
              <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />
            </svg>
            {said.liked ? "Unlike" : "Like"}
          </button>
        )}
        {a.social && !said.locked && (
          <button
            type="button"
            className={row}
            onClick={() => openSheet(<CommentsSheet said={said} a={a} />)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            >
              <path d="M20 5H4v11h11l5 4z" />
            </svg>
            {said.replies ? `Comments (${said.replies})` : "Comment"}
          </button>
        )}
      </div>
      {(mine || a.moderate) && <PostMenu said={said} a={a} embedded />}
      {!mine && !a.moderate && said.locked && (
        <p className="px-1 text-sm text-muted">
          Keep reading to unlock this message.
        </p>
      )}
    </>
  );
}

function ChapterView({
  items,
  people,
  mode,
  name,
}: {
  items: Said[];
  people: Member[];
  mode: "pages" | "percent";
  name: (id: string) => string;
}) {
  // "General" (no chapter) first, then chapter by chapter; in each, earliest place in the book first.
  const groups = new Map<number | null, Said[]>();
  const place = (p: Said) =>
    p.at_percent !== null
      ? Number(p.at_percent) / 100
      : p.at_page && p.book_pages
        ? p.at_page / p.book_pages
        : 0;
  const sorted = [...items].sort(
    (a, b) =>
      (a.chapter ?? 0) - (b.chapter ?? 0) ||
      place(a) - place(b) ||
      (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  for (const p of sorted)
    groups.set(p.chapter, [...(groups.get(p.chapter) ?? []), p]);
  if (!items.length)
    return (
      <p className="rounded-[22px] bg-card px-2.5 py-[30px] text-center text-muted">
        Nothing yet. Start the conversation.
      </p>
    );
  return (
    <>
      {[...groups.entries()].map(([chapter, list]) => (
        <div key={chapter ?? "general"} className="mb-4">
          <div className="mb-2 text-xs font-semibold tracking-[0.04em] text-muted uppercase">
            {chapter ? `Chapter ${chapter}` : "General"}
          </div>
          <div className="flex flex-col gap-2.5">
            {list.map((p) => {
              const who = people.find((m) => m.user_id === p.user_id);
              const where = pointLabel(
                p.at_page,
                p.at_percent,
                p.book_pages,
                mode,
              );
              return (
                <div
                  key={p.id}
                  className="flex flex-col gap-2.5 rounded-[22px] border border-hair bg-card p-4 shadow-card"
                >
                  <div className="flex items-center gap-2.5">
                    {who && <Avatar person={personOf(who)} size={28} />}
                    <span className="flex-1 truncate text-sm font-semibold">
                      {name(p.user_id)}
                    </span>
                    <span className="rounded-full bg-hl px-2.5 py-1 text-[11px] font-semibold">
                      {where}
                    </span>
                    <PostMore said={p} />
                  </div>
                  {p.locked ? (
                    <div className="relative flex min-h-[70px] flex-col justify-center">
                      <div
                        className="lock-blur flex flex-col gap-2"
                        aria-hidden="true"
                      >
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
                      <span className="flex-1">
                        {p.created_at ? ago(p.created_at) : ""}
                      </span>
                      <SocialBar said={p} />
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
      <span className={lines ? "line-clamp-5 block" : ""}>
        {lines ? text : `${text.slice(0, 260).trimEnd()}…`}
      </span>
      <button
        type="button"
        className="linkbtn mt-1 block text-[13px]"
        onClick={() => setOpen(true)}
      >
        Read more
      </button>
    </>
  );
}

type Moderate = NonNullable<Parameters<typeof Conversation>[0]["moderate"]>;

const Actions = createContext<{
  me: string;
  onDelete: (id: string) => Promise<string | null>;
  onEdit?: (id: string, text: string) => Promise<string | null>;
  moderate?: Moderate;
  social?: Social;
  people: Member[];
  mode: "pages" | "percent";
} | null>(null);

export type Social = {
  onLike: (id: string, like: boolean) => Promise<void>;
  comments: (id: string) => Promise<PostComment[] | null>;
  onComment: (id: string, text: string) => Promise<string | null>;
  onDeleteComment: (id: string) => Promise<string | null>;
};

/** The ••• on a post: edit, pin or delete, whichever you're allowed. */
function PostMore({ said, small = false }: { said: Said; small?: boolean }) {
  const a = useContext(Actions);
  const { openSheet } = useUi();
  if (!a) return null;
  const mine = said.user_id === a.me;
  if (!mine && !a.moderate) return null;
  return (
    <button
      type="button"
      aria-label="Post options"
      onClick={() => openSheet(<PostMenu said={said} a={a} />)}
      className={`grid flex-none place-items-center rounded-full text-muted ${small ? "-my-1.5 h-7 w-8" : "-mr-1.5 h-9 w-9"}`}
    >
      <span
        className={`${small ? "text-[13px]" : "text-base"} leading-none tracking-[1px]`}
      >
        •••
      </span>
    </button>
  );
}

/** A heart and a comment count under a post (book clubs). */
function SocialBar({ said, small = false }: { said: Said; small?: boolean }) {
  const a = useContext(Actions);
  const { openSheet } = useUi();
  const [liked, setLiked] = useState(!!said.liked);
  const [likes, setLikes] = useState(said.likes ?? 0);
  if (!a?.social) return null;
  const social = a.social;
  const size = small ? "h-3.5 w-3.5" : "h-[18px] w-[18px]";
  return (
    <span className={`flex items-center ${small ? "gap-2" : "gap-3"}`}>
      <button
        type="button"
        aria-label={liked ? "Unlike" : "Like"}
        aria-pressed={liked}
        className={`flex items-center gap-1 ${small ? "" : "py-1"} ${liked ? "text-ink" : ""}`}
        onClick={async () => {
          setLiked(!liked);
          setLikes((n) => n + (liked ? -1 : 1));
          await social.onLike(said.id, !liked);
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={size}
          fill={liked ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        >
          <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />
        </svg>
        {likes > 0 && <span>{likes}</span>}
      </button>
      <button
        type="button"
        aria-label="Comments"
        className={`flex items-center gap-1 ${small ? "" : "py-1"}`}
        onClick={() => openSheet(<CommentsSheet said={said} a={a} />)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={size}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        >
          <path d="M20 5H4v11h11l5 4z" />
        </svg>
        {(said.replies ?? 0) > 0 && <span>{said.replies}</span>}
      </button>
    </span>
  );
}

function CommentsSheet({
  said,
  a,
}: {
  said: Said;
  a: NonNullable<React.ContextType<typeof Actions>>;
}) {
  const social = a.social!;
  const [list, setList] = useState<PostComment[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = () => social.comments(said.id).then((c) => setList(c ?? []));
  useEffect(() => {
    social.comments(said.id).then((c) => setList(c ?? []));
  }, [social, said.id]);
  const name = (id: string) => {
    const m = a.people.find((p) => p.user_id === id);
    return id === a.me ? "You" : m?.name || m?.username || "A member";
  };
  return (
    <>
      <h3 className="text-xl">Comments</h3>
      <p className="mt-1 line-clamp-2 text-[13px] text-muted">
        &ldquo;{said.text}&rdquo;
      </p>
      <div className="mt-4 flex flex-col gap-2.5">
        {!list && (
          <div
            className="h-16 animate-pulse rounded-[18px] bg-soft"
            aria-hidden="true"
          />
        )}
        {list && !list.length && (
          <p className="py-2 text-sm text-muted">
            No comments yet. Be the first.
          </p>
        )}
        {list?.map((c) => {
          const who = a.people.find((p) => p.user_id === c.user_id);
          const where = pointLabel(
            c.at_page,
            c.at_percent,
            c.book_pages,
            a.mode,
          );
          const canRemove = c.user_id === a.me || !!a.moderate;
          return (
            <div key={c.id} className="flex gap-2.5">
              {who ? (
                <Avatar person={personOf(who)} size={28} />
              ) : (
                <span className="w-7" />
              )}
              <div className="min-w-0 flex-1 rounded-[16px] bg-soft px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-[12px]">
                  <b className="font-semibold">{name(c.user_id)}</b>
                  <span className="text-muted">{ago(c.created_at)}</span>
                  {canRemove && (
                    <button
                      type="button"
                      className="linkbtn ml-auto text-[11px] text-muted"
                      onClick={async () => {
                        const err = await social.onDeleteComment(c.id);
                        if (!err) load();
                      }}
                    >
                      {c.user_id === a.me ? "Delete" : "Remove"}
                    </button>
                  )}
                </div>
                {c.locked ? (
                  <p className="m-0 mt-1 flex items-center gap-1.5 text-[13px] font-medium">
                    <IconLock className="h-3.5 w-3.5" /> Reach {where} to read
                  </p>
                ) : (
                  <p className="m-0 mt-0.5 text-[15px] leading-snug whitespace-pre-wrap">
                    {c.text}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const t = text.trim();
          if (!t || busy) return;
          setBusy(true);
          const err = await social.onComment(said.id, t);
          setBusy(false);
          if (err) return setError(err);
          setError(null);
          setText("");
          load();
        }}
      >
        <textarea
          aria-label="Your comment"
          rows={1}
          maxLength={1000}
          placeholder="Add a comment"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="field max-h-32 min-h-[46px] flex-1 resize-none py-[11px]"
        />
        <button
          type="submit"
          className="btn w-auto flex-none px-4 py-[11px]"
          disabled={busy || !text.trim()}
        >
          Send
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-alert">
          {error}
        </p>
      )}
      <p className="mt-2 text-[11px] text-muted">
        Comments are marked with where you are, and stay hidden from anyone who
        hasn&apos;t got there yet.
      </p>
    </>
  );
}

function PostMenu({
  said,
  a,
  embedded = false,
}: {
  said: Said;
  a: NonNullable<React.ContextType<typeof Actions>>;
  embedded?: boolean;
}) {
  const { openSheet, closeSheet, toast } = useUi();
  const [busy, setBusy] = useState(false);
  const mine = said.user_id === a.me;
  const row =
    "flex w-full items-center rounded-[16px] px-4 py-3.5 text-left text-[15px] font-semibold active:bg-soft disabled:opacity-50";
  return (
    <>
      {!embedded && (
        <h3 className="text-xl">{mine ? "Your post" : "This post"}</h3>
      )}
      <div className={`${embedded ? "" : "mt-3"} flex flex-col`}>
        {mine && !said.locked && a.onEdit && (
          <button
            type="button"
            className={row}
            onClick={() =>
              openSheet(<EditSheet said={said} onEdit={a.onEdit!} />)
            }
          >
            Edit
          </button>
        )}
        {a.moderate && (!said.locked || said.pinned) && (
          <button
            type="button"
            className={row}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await a.moderate!.onPin(said.id, !said.pinned);
              setBusy(false);
              closeSheet();
            }}
          >
            {said.pinned ? "Unpin" : "Pin to the top"}
          </button>
        )}
        <button
          type="button"
          className={`${row} text-alert`}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const err = await a.onDelete(said.id);
            setBusy(false);
            if (err) return;
            closeSheet();
            toast(mine ? "Deleted" : "Removed");
          }}
        >
          {mine ? "Delete" : "Remove post"}
        </button>
      </div>
    </>
  );
}

function EditSheet({
  said,
  onEdit,
}: {
  said: Said;
  onEdit: (id: string, text: string) => Promise<string | null>;
}) {
  const { closeSheet, toast } = useUi();
  const [text, setText] = useState(said.text ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <h3 className="text-xl">Edit your post</h3>
      <textarea
        aria-label="Your post"
        className="field mt-4 min-h-[120px]"
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn mt-5"
        disabled={busy || !text.trim()}
        onClick={async () => {
          setBusy(true);
          const err = await onEdit(said.id, text.trim());
          setBusy(false);
          if (err) return setError(err);
          closeSheet();
          toast("Saved");
        }}
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </>
  );
}

/** Announcements and pinned posts, at the top in both views. */
function Pinned({
  items,
  name,
}: {
  items: Said[];
  name: (id: string) => string;
}) {
  const pinned = items
    .filter((x) => x.pinned)
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  if (!pinned.length) return null;
  return (
    <div className="mb-3 flex flex-col gap-2.5">
      {pinned.map((p) => (
        <div
          key={p.id}
          className="rounded-[22px] border border-hair bg-hl p-4 shadow-card"
        >
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em] uppercase">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 4h6l-1 6 4 3v2H6v-2l4-3z" />
              <path d="M12 15v6" />
            </svg>
            {p.announcement ? "Announcement" : "Pinned"} · {name(p.user_id)}
          </div>
          {p.locked ? (
            <p className="m-0 flex items-center gap-1.5 text-[13px] font-medium">
              <IconLock className="h-3.5 w-3.5" /> Pinned post further into the
              book: reach{" "}
              {pointLabel(p.at_page, p.at_percent, p.book_pages, "pages")} to
              read
            </p>
          ) : (
            <p className="m-0 text-[15px] leading-normal whitespace-pre-wrap">
              <Folded text={p.text ?? ""} lines />
            </p>
          )}
          <div className="mt-2 flex items-center text-xs text-muted">
            <span className="flex-1">
              {p.created_at ? ago(p.created_at) : ""}
            </span>
            {!p.locked && <SocialBar said={p} />}
            <PostMore said={p} />
          </div>
        </div>
      ))}
    </div>
  );
}
