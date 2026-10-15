"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "./avatar";
import { FormError } from "./form";
import { IconLock, IconMic, IconStop } from "./icons";
import { ReportSheet } from "./safety-sheets";
import { BuddySetupSheet } from "./together-sheets";
import { useShelf } from "./shelf-provider";
import { Body } from "./note-card";
import { useFriends } from "./friends-provider";
import { useProfile } from "./profile-provider";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { clock, type Note, type NoteKind } from "@/lib/notes";
import { pointLabel, type Book } from "@/lib/books";

const KINDS: [Exclude<NoteKind, "ink">, string][] = [
  ["quote", "Quote"],
  ["thought", "Thought"],
  ["voice", "Voice"],
];

export type Recording = { blob: Blob; url: string; duration: number; wave: number[] };

/** Uploads a recording to your own voice folder; returns its path, or null. */
export async function uploadVoice(userId: string, recording: Recording) {
  const type = recording.blob.type.split(";")[0] || "audio/webm";
  const ext = type.includes("mp4") || type.includes("aac") || type.includes("m4a") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabaseBrowser().storage.from("voice").upload(path, recording.blob, { contentType: type });
  return error ? null : path;
}

/* ---------- Add a note (prototype noteSheet) ---------- */

export function NoteSheet({
  book,
  page,
  percent = 0,
  mode = "pages",
  initialQuote = "",
  onSaved,
}: {
  book: Book;
  page: number;
  percent?: number;
  mode?: "pages" | "percent";
  /** A line highlighted in the reader. */
  initialQuote?: string;
  onSaved: () => void;
}) {
  const { profile } = useProfile();
  const { closeSheet, toast } = useUi();
  const [kind, setKind] = useState<Exclude<NoteKind, "ink">>("quote");
  const [quote, setQuote] = useState(initialQuote);
  const [text, setText] = useState("");
  const byPercent = mode === "percent";
  const [notePage, setNotePage] = useState(String(byPercent ? Math.max(1, Math.round(percent)) : Math.max(1, page)));
  const [recording, setRecording] = useState<Recording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const p = byPercent
      ? Math.max(0.1, Math.min(100, Number(notePage) || 1))
      : Math.max(1, Math.min(book.pages ?? 20000, Math.round(Number(notePage) || 1)));
    if (kind === "quote" && !quote.trim()) return setError("Type the line you want to keep.");
    if (kind === "thought" && !text.trim()) return setError("Write your thought first.");
    if (kind === "voice" && !recording) return setError("Record your voice note first.");
    setSaving(true);
    setError(null);
    const supabase = supabaseBrowser();
    let audio_path: string | null = null;
    if (kind === "voice" && recording && profile) {
      audio_path = await uploadVoice(profile.id, recording);
      if (!audio_path) {
        setSaving(false);
        return setError("Couldn't upload your voice note. Try again.");
      }
    }
    const { error: insErr } = await supabase.from("notes").insert({
      book_id: book.id,
      page: byPercent ? null : p,
      percent: byPercent ? p : null,
      kind,
      quote: kind === "quote" ? quote.trim().slice(0, 2000) : null,
      text: kind !== "voice" ? text.trim().slice(0, 2000) || null : null,
      audio_path,
      duration: kind === "voice" ? recording!.duration : null,
      wave: kind === "voice" ? recording!.wave : null,
    });
    setSaving(false);
    if (insErr) return setError("Couldn't save your note. Check your connection and try again.");
    closeSheet();
    toast("Note saved");
    onSaved();
  }

  return (
    <>
      <h3 className="text-xl">Add a note</h3>
      <div className="text-[13px] text-muted">{book.title}</div>

      <div className="mt-5 flex rounded-full bg-soft p-1" role="radiogroup" aria-label="Kind of note">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => {
              setKind(k);
              setError(null);
            }}
            className={`flex-1 rounded-full px-1.5 py-[9px] text-[13px] font-medium ${kind === k ? "bg-card text-ink shadow-seg" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {kind === "quote" && (
        <>
          <label className="field-label" htmlFor="nq">
            The line
          </label>
          <textarea id="nq" className="field min-h-[90px]" placeholder="Type the passage you want to keep" value={quote} onChange={(e) => setQuote(e.target.value)} />
          <label className="field-label" htmlFor="nt">
            Your thought (optional)
          </label>
          <textarea id="nt" className="field min-h-[90px]" placeholder="What did it make you feel?" value={text} onChange={(e) => setText(e.target.value)} />
        </>
      )}
      {kind === "thought" && (
        <>
          <label className="field-label" htmlFor="nt">
            Your thought
          </label>
          <textarea id="nt" className="field min-h-[90px]" placeholder="Say what you're thinking" value={text} onChange={(e) => setText(e.target.value)} />
        </>
      )}
      {kind === "voice" && <Recorder value={recording} onChange={setRecording} />}

      <label className="field-label" htmlFor="npage">
        {byPercent ? "Where in the book (%)" : "Page"}
      </label>
      <input
        id="npage"
        className="field"
        type="number"
        inputMode="decimal"
        min={1}
        max={byPercent ? 100 : (book.pages ?? undefined)}
        value={notePage}
        onChange={(e) => setNotePage(e.target.value)}
      />
      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={saving} onClick={save}>
        {saving ? "Saving…" : "Save note"}
      </button>
    </>
  );
}

/** Record a voice note with a live waveform (prototype .rec). */
export function Recorder({ value, onChange }: { value: Recording | null; onChange: (r: Recording | null) => void }) {
  const [live, setLive] = useState(false);
  const [state, setState] = useState("Tap to record. Friends hear it when they reach this page.");
  const [bars, setBars] = useState<number[]>(() => Array(32).fill(8));
  const rec = useRef<{ stream: MediaStream; ctx: AudioContext; mr: MediaRecorder; levels: number[]; start: number; raf: number } | null>(null);

  useEffect(() => () => finish(true), []); // closing the sheet stops the mic

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(an);
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      const r = { stream, ctx, mr, levels: [] as number[], start: Date.now(), raf: 0 };
      rec.current = r;
      mr.onstop = () => {
        const L = r.levels;
        const n = 32;
        const wave = Array.from({ length: n }, (_, i) => {
          const s = L.slice(Math.floor((i * L.length) / n), Math.floor(((i + 1) * L.length) / n));
          return Math.round(Math.max(0.15, Math.min(1, (s.reduce((a, b) => a + b, 0) / (s.length || 1)) * 1.7)) * 100);
        });
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        const duration = Math.min(600, Math.max(1, Math.round((Date.now() - r.start) / 1000)));
        onChange({ blob, url: URL.createObjectURL(blob), duration, wave });
        setState(`Recorded ${clock(duration)}. Tap the mic to redo it.`);
      };
      mr.start();
      onChange(null);
      setLive(true);
      const data = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        an.getByteFrequencyData(data);
        let s = 0;
        for (let i = 0; i < 40; i++) s += data[i];
        r.levels.push(Math.min(1, s / 40 / 140));
        setBars(Array.from({ length: 32 }, (_, i) => Math.max(8, (r.levels[r.levels.length - 32 + i] ?? 0) * 100)));
        const secs = (Date.now() - r.start) / 1000;
        setState(`Recording ${clock(secs)}`);
        if (secs >= 600) return finish(false); // ten minutes at most
        r.raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setState("The microphone isn't available here. Allow mic access in your browser, then try again.");
    }
  }

  function finish(discard: boolean) {
    const r = rec.current;
    if (!r) return;
    cancelAnimationFrame(r.raf);
    if (discard) r.mr.onstop = null;
    try {
      r.mr.stop();
    } catch {}
    r.stream.getTracks().forEach((t) => t.stop());
    r.ctx.close().catch(() => {});
    rec.current = null;
    setLive(false);
  }

  return (
    <div className="flex flex-col items-center gap-3.5 pt-[18px] pb-1">
      <div className="flex h-11 w-full items-center gap-[3px]">
        {bars.map((h, i) => (
          <i key={i} className="min-h-[3px] flex-1 rounded-[3px] bg-ink" style={{ height: `${h}%` }} />
        ))}
      </div>
      <button
        type="button"
        onClick={() => (live ? finish(false) : start())}
        aria-label={live ? "Stop recording" : "Start recording"}
        className="relative grid h-[84px] w-[84px] place-items-center rounded-full bg-ink text-inv"
      >
        {live && <span className="absolute -inset-2 animate-pulse-ring rounded-full border-2 border-ink" />}
        {live ? <IconStop className="h-[30px] w-[30px]" /> : <IconMic className="h-[30px] w-[30px]" />}
      </button>
      <div className="text-center text-[13px] text-muted" role="status">
        {state}
      </div>
      {value && !live && <audio src={value.url} controls className="w-full" />}
    </div>
  );
}

/* ---------- Replies (prototype replySheet) ---------- */

type Reply = { id: string; user_id: string; locked: boolean; text: string | null; at_page: number | null; at_percent: number | null; created_at: string };

/**
 * Replies on a note. Each reply is locked until you reach the place its
 * writer was at; the server leaves the words out until then.
 */
export function ReplySheet({ note, bookTitle, onChanged }: { note: Note; bookTitle: string; onChanged: () => void }) {
  const { person } = useFriends();
  const { profile } = useProfile();
  const { openSheet } = useUi();
  const { entry } = useShelf();
  const [replies, setReplies] = useState<Reply[] | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const author = person(note.user_id);
  const mine = entry(note.book_id);
  const pages = mine?.book.pages ?? note.book_pages ?? null;
  const mode = mine?.progress_mode ?? "pages";

  const load = useCallback(() => {
    supabaseBrowser()
      .rpc("note_replies", { p_note: note.id })
      .then(({ data }) => setReplies((data as Reply[]) ?? []));
  }, [note.id]);

  useEffect(() => load(), [load]);

  async function send() {
    const t = text.trim();
    if (!t) return;
    setSending(true);
    const { error } = await supabaseBrowser().from("replies").insert({ note_id: note.id, text: t.slice(0, 1000) });
    setSending(false);
    if (error) return;
    setText("");
    load();
    onChanged();
  }

  return (
    <>
      <h3 className="text-xl">Replies</h3>
      <div className="text-[13px] text-muted">
        {note.user_id === profile?.id ? "Your note" : author?.name || "A friend"} at {pointLabel(note.page, note.percent, pages, mode)} of {bookTitle}
      </div>
      <div className="mt-3 flex flex-col gap-2.5 rounded-2xl bg-soft px-3.5 py-3 text-sm [&_p]:text-[15px]">
        <Body note={note} />
      </div>

      <div className="mt-3.5 flex flex-col gap-3">
        {replies?.map((r) => {
          const me = r.user_id === profile?.id;
          const who = person(r.user_id);
          return (
            <div key={r.id} className={`flex items-start gap-2.5 ${me ? "flex-row-reverse" : ""}`}>
              <Avatar person={who ?? { id: r.user_id, name: "?" }} size={26} friend={!me} />
              <div
                className={`relative px-[13px] py-[9px] text-sm shadow-card ${me ? "rounded-[16px_4px_16px_16px] bg-ink text-inv" : "rounded-[4px_16px_16px_16px] bg-card"}`}
              >
                {!me && <b className="mb-px block text-xs font-semibold">{who?.name || "A friend"}</b>}
                {r.locked ? (
                  <span className="flex items-center gap-1.5 text-[13px] text-muted">
                    <IconLock className="h-3.5 w-3.5" />
                    Reach {pointLabel(r.at_page, r.at_percent, pages, mode)} to read
                  </span>
                ) : (
                  r.text
                )}
              </div>
              {!me && (
                <button
                  type="button"
                  aria-label="Report or block"
                  onClick={() => openSheet(<ReportSheet target={{ reply: r }} />)}
                  className="self-center px-1 text-xs tracking-[1px] text-muted"
                >
                  •••
                </button>
              )}
            </div>
          );
        })}
        {replies && !replies.length && <p className="text-[13px] text-muted">No replies yet. Start the conversation.</p>}
      </div>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input className="field flex-1" type="text" placeholder="Write a reply" aria-label="Reply" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={sending || !text.trim()} className="rounded-[14px] bg-ink px-[18px] font-semibold text-inv disabled:opacity-50">
          Send
        </button>
      </form>
      <p className="mt-2 text-xs text-muted">Friends see your reply once they reach where you are now.</p>
    </>
  );
}

/* ---------- Read together (prototype inviteSheet) ---------- */

export function ReadTogetherSheet({ book }: { book: Book }) {
  const { friends, readers } = useFriends();
  const { closeSheet, openSheet, toast } = useUi();
  const [sent, setSent] = useState<Set<string>>(new Set());
  const has = new Set(readers(book.id).map((r) => r.person.id));
  const others = (friends ?? []).filter((f) => !has.has(f.id));

  async function invite(id: string, name: string) {
    const { error } = await supabaseBrowser().from("read_invites").insert({ to_user: id, book_id: book.id });
    // Already invited counts as sent.
    if (error && error.code !== "23505") return toast("Couldn't send the invite. Try again.");
    setSent((s) => new Set(s).add(id));
    toast(`Invite sent to ${name}`);
    if (others.length === 1) closeSheet();
  }

  return (
    <>
      <h3 className="text-xl">Read together</h3>
      <div className="text-[13px] text-muted">
        Invite a friend to read {book.title} with you. You&apos;ll see each other&apos;s notes as you go, without spoilers.
      </div>
      {friends && friends.length > 0 && (
        <button
          type="button"
          onClick={() => openSheet(<BuddySetupSheet book={book} />)}
          className="mt-3.5 w-full rounded-2xl border border-hair bg-hl px-4 py-3 text-left"
        >
          <b className="block text-sm font-semibold">Make it a buddy read</b>
          <span className="text-xs text-muted">Pick a start date and we&apos;ll split the book into weekly stops, with reminders.</span>
        </button>
      )}
      <div className="mt-3.5 flex flex-col gap-2">
        {others.map((f) => (
          <button
            key={f.id}
            type="button"
            disabled={sent.has(f.id)}
            onClick={() => invite(f.id, f.name || f.username || "your friend")}
            className="flex w-full items-center gap-3 rounded-2xl border border-hair bg-card px-3 py-2.5 text-left"
          >
            <Avatar person={f} friend />
            <span className="flex-1 text-sm font-semibold">{f.name || f.username}</span>
            <span className="pill pointer-events-none">{sent.has(f.id) ? "Sent" : "Invite"}</span>
          </button>
        ))}
        {friends && !others.length && (
          <p className="text-[13px] text-muted">
            {friends.length ? "All your friends already have this one." : "Add friends from the You tab first, then invite them here."}
          </p>
        )}
      </div>
    </>
  );
}
