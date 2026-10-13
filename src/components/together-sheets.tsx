"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "./avatar";
import { FormError } from "./form";
import { IconSearch } from "./icons";
import { ResultRow, useBookSearch } from "./book-sheets";
import { useFriends } from "./friends-provider";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { STATUS_LABEL, type Book, type Found } from "@/lib/books";
import { BUDDY_MAX, CLUB_MAX, checkpoints, isoDay, shortDate } from "@/lib/together";

/** Tick friends to invite. `skip` are people already in. */
function FriendPicker({
  value,
  onChange,
  skip,
  max,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  skip?: Set<string>;
  max: number;
}) {
  const { friends } = useFriends();
  const list = (friends ?? []).filter((f) => !skip?.has(f.id));
  if (friends && !list.length)
    return (
      <p className="text-[13px] text-muted">
        {friends.length ? "All your friends are already in." : "Add friends from the You tab first, then invite them here."}
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      {list.map((f) => {
        const on = value.includes(f.id);
        const full = !on && value.length >= max;
        return (
          <button
            key={f.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            disabled={full}
            onClick={() => onChange(on ? value.filter((v) => v !== f.id) : [...value, f.id])}
            className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left ${on ? "border-ink bg-card" : "border-hair bg-card"} ${full ? "opacity-50" : ""}`}
          >
            <Avatar person={f} friend />
            <span className="flex-1 text-sm font-semibold">{f.name || f.username}</span>
            <span
              className={`grid h-6 w-6 place-items-center rounded-full border-[1.5px] ${on ? "border-ink bg-ink text-inv" : "border-line"}`}
            >
              {on && (
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12l5 5 9-10" />
                </svg>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const WEEK_CHOICES = [2, 3, 4, 6, 8];

/* ---------- Buddy read ---------- */

export function BuddySetupSheet({ book }: { book: Book }) {
  const { entry, setStatus } = useShelf();
  const { closeSheet, toast } = useUi();
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [starts, setStarts] = useState(() => isoDay(new Date()));
  const [weeks, setWeeks] = useState(4);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = starts ? checkpoints(starts, weeks, book.pages) : [];

  async function start() {
    if (!picked.length) return setError("Pick at least one friend to read with.");
    if (!starts) return setError("Pick a start date.");
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabaseBrowser().rpc("start_buddy_read", {
      p_book: book.id,
      p_starts: starts,
      p_weeks: weeks,
      p_friends: picked,
    });
    if (e || !data) {
      setBusy(false);
      return setError("Couldn't start the buddy read. Try again.");
    }
    if (!entry(book.id)) await setStatus(book, starts <= isoDay(new Date()) ? "reading" : "want");
    setBusy(false);
    closeSheet();
    toast("Buddy read started. Invites sent.");
    router.push(`/buddy/${data}`);
  }

  return (
    <>
      <h3 className="text-xl">Buddy read</h3>
      <div className="text-[13px] text-muted">
        Read {book.title} with friends on a schedule. We&apos;ll split it into weekly stops and remind anyone who&apos;s behind.
      </div>

      <div className="mt-5 mb-2.5 text-sm font-semibold">Who&apos;s reading with you?</div>
      <FriendPicker value={picked} onChange={setPicked} max={9} />

      <label className="field-label" htmlFor="bstart">
        Start date
      </label>
      <input id="bstart" type="date" className="field" value={starts} onChange={(e) => setStarts(e.target.value)} />

      <div className="mt-4 mb-2 text-sm font-semibold">How many weeks?</div>
      <div className="flex gap-2" role="radiogroup" aria-label="Weeks">
        {WEEK_CHOICES.map((w) => (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={weeks === w}
            onClick={() => setWeeks(w)}
            className={`flex-1 rounded-full border-[1.5px] py-2 text-[13px] font-medium ${weeks === w ? "border-ink bg-ink text-inv" : "border-line bg-card"}`}
          >
            {w}
          </button>
        ))}
      </div>

      {plan.length > 0 && (
        <div className="mt-4 rounded-2xl bg-soft px-4 py-3 text-[13px]">
          {plan.slice(0, 3).map((c) => (
            <div key={c.week} className="flex justify-between py-0.5">
              <span>
                Week {c.week}: reach {c.label}
              </span>
              <span className="text-muted">{shortDate(c.due)}</span>
            </div>
          ))}
          {plan.length > 3 && <div className="pt-0.5 text-muted">…and {plan.length - 3} more</div>}
        </div>
      )}

      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={busy} onClick={start}>
        {busy ? "Starting…" : "Start buddy read"}
      </button>
    </>
  );
}

/* ---------- Invite more ---------- */

export function InviteMoreSheet({
  kind,
  id,
  members,
  onDone,
}: {
  kind: "buddy" | "club";
  id: string;
  members: string[];
  onDone: () => void;
}) {
  const { closeSheet, toast } = useUi();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const cap = kind === "club" ? CLUB_MAX : BUDDY_MAX;
  const room = cap - members.length;

  async function send() {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc(kind === "buddy" ? "invite_to_buddy_read" : "invite_to_club", {
      [kind === "buddy" ? "p_buddy" : "p_club"]: id,
      p_friends: picked,
    });
    setBusy(false);
    if (error) return toast("Couldn't send the invites. Try again.");
    closeSheet();
    toast(data ? `Invited ${data} ${data === 1 ? "friend" : "friends"}` : "No new invites sent");
    onDone();
  }

  return (
    <>
      <h3 className="text-xl">Invite friends</h3>
      <div className="text-[13px] text-muted">
        {room > 0 ? `Room for ${room} more (up to ${cap} people).` : `This is full: ${cap} people at most.`}
      </div>
      <div className="mt-4">
        <FriendPicker value={picked} onChange={setPicked} skip={new Set(members)} max={Math.max(0, room)} />
      </div>
      <button type="button" className="btn mt-5" disabled={busy || !picked.length} onClick={send}>
        {busy ? "Sending…" : "Send invites"}
      </button>
    </>
  );
}

/* ---------- Book club ---------- */

/** Pick a book: your shelf first, or search the catalogues. */
function BookChooser({ onPick, busy }: { onPick: (b: Book | Found) => void; busy?: boolean }) {
  const { shelf } = useShelf();
  const [q, setQ] = useState("");
  const state = useBookSearch(q);
  const query = q.trim();
  return (
    <>
      <div className="flex items-center gap-2.5 rounded-[14px] border border-line bg-card px-3.5">
        <IconSearch className="h-[18px] w-[18px] flex-none text-muted" />
        <input
          type="text"
          enterKeyHint="search"
          aria-label="Search for a book"
          autoComplete="off"
          placeholder="Title or author"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full border-0 bg-transparent py-[13px] text-base outline-none"
        />
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {query.length < 2 &&
          (shelf ?? [])
            .filter((e) => e.status !== "dnf")
            .slice(0, 6)
            .map((e) => (
              <ResultRow key={e.book.id} book={e.book} pill={busy ? "…" : STATUS_LABEL[e.status]} onClick={() => onPick(e.book)} />
            ))}
        {state.kind === "loading" && query.length >= 2 && <p className="py-2 text-[13px] text-muted">Searching…</p>}
        {state.kind === "done" &&
          query.length >= 2 &&
          state.results
            .slice(0, 8)
            .map((f) => <ResultRow key={`${f.source}:${f.source_id}`} book={f} pill="Pick" onClick={() => onPick(f)} />)}
      </div>
    </>
  );
}

export function CreateClubSheet() {
  const { saveFound } = useShelf();
  const { closeSheet, toast } = useUi();
  const router = useRouter();
  const [name, setName] = useState("");
  const [book, setBook] = useState<Book | Found | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!name.trim()) return setError("Give your club a name.");
    setBusy(true);
    setError(null);
    let bookId: string | null = null;
    if (book) {
      if ("id" in book) bookId = book.id;
      else {
        const res = await saveFound(book);
        if ("id" in res) bookId = res.id;
      }
    }
    const { data, error: e } = await supabaseBrowser().rpc("create_club", {
      p_name: name.trim().slice(0, 60),
      p_book: bookId,
      p_friends: picked,
    });
    setBusy(false);
    if (e || !data) return setError("Couldn't start the club. Try again.");
    closeSheet();
    toast(picked.length ? "Club started. Invites sent." : "Club started");
    router.push(`/club/${data}`);
  }

  return (
    <>
      <h3 className="text-xl">Start a book club</h3>
      <div className="text-[13px] text-muted">A private group of up to {CLUB_MAX}. Discussion stays spoiler-safe, chapter by chapter.</div>

      <label className="field-label" htmlFor="cname">
        Club name
      </label>
      <input
        id="cname"
        className="field"
        maxLength={60}
        placeholder="Sunday readers"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <div className="mt-5 mb-2.5 text-sm font-semibold">First book (optional)</div>
      {book ? <ResultRow book={book} pill="Change" onClick={() => setBook(null)} /> : <BookChooser onPick={setBook} />}

      <div className="mt-5 mb-2.5 text-sm font-semibold">Invite friends</div>
      <FriendPicker value={picked} onChange={setPicked} max={CLUB_MAX - 1} />

      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={busy} onClick={create}>
        {busy ? "Starting…" : "Start club"}
      </button>
    </>
  );
}

export function ClubBookSheet({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const { saveFound } = useShelf();
  const { closeSheet, toast } = useUi();
  const [busy, setBusy] = useState(false);

  async function pick(b: Book | Found) {
    setBusy(true);
    let id: string | null = "id" in b ? b.id : null;
    if (!id) {
      const res = await saveFound(b as Found);
      if ("id" in res) id = res.id;
    }
    const { error } = id ? await supabaseBrowser().rpc("set_club_book", { p_club: clubId, p_book: id }) : { error: true };
    setBusy(false);
    if (error) return toast("Couldn't change the book. Try again.");
    closeSheet();
    toast("The club's book is set");
    onDone();
  }

  return (
    <>
      <h3 className="text-xl">What&apos;s the club reading?</h3>
      <div className="mb-4 text-[13px] text-muted">Everyone sees the new book&apos;s discussion. Past discussion stays with its book.</div>
      <BookChooser onPick={pick} busy={busy} />
    </>
  );
}

export function ClubPostSheet({ clubId, book, where, onDone }: { clubId: string; book: Book; where: string; onDone: () => void }) {
  const { closeSheet, toast } = useUi();
  const [chapter, setChapter] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function post() {
    const ch = chapter.trim() ? Number(chapter) : null;
    if (ch !== null && (!Number.isInteger(ch) || ch < 1 || ch > 1000)) return setError("Chapter should be a number, like 7.");
    if (!text.trim()) return setError("Write something first.");
    setBusy(true);
    const { error: e } = await supabaseBrowser()
      .from("club_posts")
      .insert({ club_id: clubId, book_id: book.id, chapter: ch, text: text.trim().slice(0, 2000) });
    setBusy(false);
    if (e)
      return setError(
        /shelf/.test(e.message) ? "Add this book to your shelf first, so we know where you are." : "Couldn't post. Try again.",
      );
    closeSheet();
    toast("Posted");
    onDone();
  }

  return (
    <>
      <h3 className="text-xl">Add to the discussion</h3>
      <div className="text-[13px] text-muted">
        You&apos;re on {where}. Members who haven&apos;t reached {where} will see this locked until they do.
      </div>
      <label className="field-label" htmlFor="cch">
        Chapter (optional)
      </label>
      <input
        id="cch"
        className="field"
        inputMode="numeric"
        placeholder="e.g. 7"
        value={chapter}
        onChange={(e) => setChapter(e.target.value.replace(/\D/g, "").slice(0, 4))}
      />
      <label className="field-label" htmlFor="ctext">
        Your thoughts
      </label>
      <textarea
        id="ctext"
        className="field min-h-[110px]"
        maxLength={2000}
        placeholder="What did you make of it?"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={busy} onClick={post}>
        {busy ? "Posting…" : "Post"}
      </button>
    </>
  );
}
