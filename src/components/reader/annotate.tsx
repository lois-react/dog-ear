"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form";
import { IconLock, IconMic, IconPen, IconShare } from "@/components/icons";
import { NoteCard } from "@/components/note-card";
import { Recorder, ReplySheet, uploadVoice, type Recording } from "@/components/note-sheets";
import { useFriends } from "@/components/friends-provider";
import { useUi } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  HANDWRITING,
  TABS,
  TAB_KEYS,
  deleteAnnotation,
  notesMarkdown,
  saveAnnotation,
  updateAnnotation,
  type HandKey,
  type Ink,
  type NewAnnotation,
  type Stroke,
  type TabKey,
} from "@/lib/annotations";
import type { Note } from "@/lib/notes";
import { drawStrokes, InkSketch } from "./ink";
import type { ReaderApi } from "./reader-bits";

/** Where a new note goes in the book, in the reader's units. */
export type Where = { page: number | null; percent: number | null };

/* =====================================================================
 * The margins: your notes in your handwriting, voice notes, sketches that
 * no longer fit the layout, and friends' faces once their notes unlock.
 * ===================================================================== */

type Placed = { note: Note; side: "left" | "right"; x: number; y: number; width: number; roomy: boolean };

export function MarginLayer({
  api,
  notes,
  myId,
  hands,
  tick,
  onOpen,
}: {
  api: ReaderApi;
  notes: Note[];
  myId: string;
  hands: Record<string, HandKey>;
  tick: number;
  onOpen: (note: Note) => void;
}) {
  const { person } = useFriends();
  const [placed, setPlaced] = useState<Placed[]>([]);

  useLayoutEffect(() => {
    const f = api.frame();
    const layout = api.layout();
    const out: Placed[] = [];
    const bottom = { left: -Infinity, right: -Infinity };
    const wanted = notes
      .filter((n) => n.cfi && !n.locked)
      .filter(
        (n) =>
          n.user_id !== myId ||
          n.kind === "thought" ||
          n.kind === "voice" ||
          (n.kind === "quote" && !!n.text) ||
          (n.kind === "ink" && n.ink && n.ink.layout !== layout),
      );
    const spots = wanted
      .map((n) => ({ n, r: api.rect(n.cfi!) }))
      .filter((x): x is { n: Note; r: NonNullable<ReturnType<ReaderApi["rect"]>> } => !!x.r)
      .sort((a, b) => a.r.y - b.r.y);
    for (const { n, r } of spots) {
      const side: "left" | "right" = f.spread && r.x + r.w / 2 < f.w / 2 ? "left" : "right";
      const width = Math.max(28, (side === "left" ? f.left : f.right) - 18);
      const roomy = width >= 96;
      // On phones the margin is narrow: a small marker sits at the very edge.
      const x = side === "left" ? (roomy ? 8 : 2) : roomy ? f.w - f.right + 10 : f.w - 30;
      const y = Math.max(r.y - 2, bottom[side] + 8);
      bottom[side] = y + (roomy ? (n.kind === "ink" ? 70 : 62) : 30);
      out.push({ note: n, side, x, y, width: roomy ? width : 28, roomy });
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- placing things beside the text that's on screen now
    setPlaced(out);
  }, [api, notes, myId, tick]);

  return (
    <div className="pointer-events-none absolute inset-0" aria-label="Notes in the margin">
      {placed.map(({ note, x, y, width, roomy }) => {
        const mine = note.user_id === myId;
        const hand = HANDWRITING[hands[note.user_id] ?? "caveat"];
        const who = person(note.user_id);
        const words = note.text ?? note.quote ?? "";
        const label = mine
          ? note.kind === "voice"
            ? "Your voice note"
            : note.kind === "ink"
              ? "Your Pencil sketch"
              : `Your note: ${words}`
          : `${who?.name || who?.username || "A friend"}'s note`;
        return (
          <button
            key={note.id}
            type="button"
            aria-label={label}
            onClick={() => onOpen(note)}
            className="pointer-events-auto absolute flex items-start gap-1.5 text-left"
            style={{ left: x, top: y, width }}
          >
            {!mine ? (
              <Avatar person={who ?? { id: note.user_id, name: "?" }} size={26} className="flex-none ring-2 ring-card" />
            ) : note.kind === "ink" && note.ink ? (
              <span className="rounded-md border border-line bg-card p-1 text-ink">
                <InkSketch ink={note.ink} max={roomy ? Math.min(60, width - 10) : 20} />
              </span>
            ) : !roomy || note.kind === "voice" ? (
              <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full border border-line bg-card text-ink shadow-card">
                {note.kind === "voice" ? <IconMic className="h-3.5 w-3.5" /> : <IconPen className="h-3.5 w-3.5" />}
              </span>
            ) : null}
            {roomy && note.kind !== "ink" && (mine ? note.kind !== "voice" : true) && words && (
              <span
                className="line-clamp-4 min-w-0 text-ink/80"
                style={{ fontFamily: hand.family, fontSize: `${15 * hand.size}px`, lineHeight: 1.15, transform: "rotate(-1.5deg)" }}
              >
                {mine ? note.text : words}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* =====================================================================
 * Apple Pencil ink. Draw, circle and underline by hand; each session is
 * pinned to the nearest words so it stays with its passage.
 * ===================================================================== */

export type InkControls = { undo: () => void; finish: () => Promise<void>; canUndo: boolean };

export function InkLayer({
  api,
  inks,
  penMode,
  colour,
  erasing,
  width,
  tick,
  where,
  bookId,
  inkColour,
  onControls,
  onSaved,
}: {
  api: ReaderApi;
  inks: Note[];
  penMode: boolean;
  colour: string;
  erasing: boolean;
  width: number;
  tick: number;
  where: () => Where;
  bookId: string;
  /** What "ink" colour looks like in this theme. */
  inkColour: string;
  onControls: (c: InkControls) => void;
  onSaved: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const s = useRef({
    anchor: null as null | { cfi: string; x: number; y: number },
    strokes: [] as Stroke[],
    drawing: null as null | { stroke: Stroke; id: number },
    erased: new Map<string, Stroke[]>(), // saved notes changed by the eraser
    undo: [] as ({ type: "add"; stroke: Stroke } | { type: "erase"; noteId: string | null; stroke: Stroke })[],
    penSeen: false,
    saving: false,
  });
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  // Saved ink on this page, where its words are now.
  function placedInks() {
    const layout = api.layout();
    const st = s.current;
    return inks
      .filter((n) => n.ink && n.cfi && n.ink.layout === layout)
      .map((n) => ({ note: n, strokes: st.erased.get(n.id) ?? n.ink!.strokes, r: api.rect(n.cfi!) }))
      .filter((x) => !!x.r) as { note: Note; strokes: Stroke[]; r: { x: number; y: number } }[];
  }

  function redraw() {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (const p of placedInks()) drawStrokes(ctx, p.strokes, p.r.x, p.r.y, inkColour);
    const st = s.current;
    const a = st.anchor ? (api.rect(st.anchor.cfi) ?? st.anchor) : null;
    if (a) drawStrokes(ctx, st.strokes, a.x, a.y, inkColour);
    if (st.drawing && a) drawStrokes(ctx, [st.drawing.stroke], a.x, a.y, inkColour);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(redraw, [tick, inks, inkColour]);
  useEffect(() => {
    const onResize = () => redraw();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  async function finish() {
    const st = s.current;
    if (st.saving) return;
    st.saving = true;
    try {
      const jobs: Promise<unknown>[] = [];
      if (st.anchor && st.strokes.length) {
        const w = where();
        const ink: Ink = { v: 1, layout: api.layout(), strokes: st.strokes };
        jobs.push(saveAnnotation({ book_id: bookId, page: w.page, percent: w.percent, kind: "ink", cfi: st.anchor.cfi, ink } as NewAnnotation));
      }
      for (const [id, strokes] of st.erased) {
        const note = inks.find((n) => n.id === id);
        if (!note?.ink) continue;
        jobs.push(strokes.length ? updateAnnotation(id, { ink: { ...note.ink, strokes } }) : deleteAnnotation(id));
      }
      await Promise.all(jobs);
      if (jobs.length) onSaved();
      st.anchor = null;
      st.strokes = [];
      st.erased = new Map();
      st.undo = [];
      bump();
    } finally {
      st.saving = false;
    }
  }

  function undo() {
    const st = s.current;
    const last = st.undo.pop();
    if (!last) return;
    if (last.type === "add") st.strokes = st.strokes.filter((x) => x !== last.stroke);
    else if (last.noteId === null) st.strokes.push(last.stroke);
    else {
      const note = inks.find((n) => n.id === last.noteId);
      const cur = st.erased.get(last.noteId) ?? note?.ink?.strokes ?? [];
      st.erased.set(last.noteId, [...cur, last.stroke]);
    }
    redraw();
    bump();
  }

  // Hand the controls (undo, done) to the palette, fresh each render.
  useEffect(() => {
    onControls({ undo, finish, canUndo: s.current.undo.length > 0 });
  });

  // Turning the page or leaving pen mode keeps what you drew.
  useEffect(() => {
    if (!penMode && (s.current.strokes.length || s.current.erased.size)) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [penMode, tick]);

  function local(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function eraseAt(x: number, y: number) {
    const st = s.current;
    const near = (pts: [number, number, number][], ox: number, oy: number) => pts.some(([px, py]) => Math.hypot(ox + px - x, oy + py - y) < 14);
    const a = st.anchor ? (api.rect(st.anchor.cfi) ?? st.anchor) : null;
    let changed = false;
    if (a)
      for (const stroke of [...st.strokes])
        if (near(stroke.p, a.x, a.y)) {
          st.strokes = st.strokes.filter((x) => x !== stroke);
          st.undo.push({ type: "erase", noteId: null, stroke });
          changed = true;
        }
    for (const p of placedInks())
      for (const stroke of p.strokes)
        if (near(stroke.p, p.r.x, p.r.y)) {
          st.erased.set(
            p.note.id,
            (st.erased.get(p.note.id) ?? p.strokes).filter((x) => x !== stroke),
          );
          st.undo.push({ type: "erase", noteId: p.note.id, stroke });
          changed = true;
        }
    if (changed) {
      redraw();
      bump();
    }
  }

  function down(e: React.PointerEvent) {
    const st = s.current;
    // Once the Pencil has been used, a resting hand doesn't draw.
    if (e.pointerType === "pen") st.penSeen = true;
    else if (e.pointerType === "touch" && st.penSeen) return;
    canvas.current!.setPointerCapture(e.pointerId);
    const { x, y } = local(e);
    if (erasing) {
      st.drawing = { stroke: { c: "", w: 0, p: [] }, id: e.pointerId };
      return eraseAt(x, y);
    }
    if (!st.anchor) {
      st.anchor = api.anchorAt(x, y);
      if (!st.anchor) return;
    }
    const a = api.rect(st.anchor.cfi) ?? st.anchor;
    const pressure = e.pointerType === "pen" ? e.pressure : 0.5;
    st.drawing = { stroke: { c: colour, w: width, p: [[x - a.x, y - a.y, pressure]] }, id: e.pointerId };
    redraw();
  }

  function move(e: React.PointerEvent) {
    const st = s.current;
    const d = st.drawing;
    if (!d || d.id !== e.pointerId) return;
    const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    const r = canvas.current!.getBoundingClientRect();
    if (erasing) {
      for (const ev of events) eraseAt(ev.clientX - r.left, ev.clientY - r.top);
      return;
    }
    const a = st.anchor ? (api.rect(st.anchor.cfi) ?? st.anchor) : null;
    if (!a) return;
    for (const ev of events)
      d.stroke.p.push([
        Math.round((ev.clientX - r.left - a.x) * 10) / 10,
        Math.round((ev.clientY - r.top - a.y) * 10) / 10,
        ev.pointerType === "pen" ? Math.round(ev.pressure * 100) / 100 : 0.5,
      ]);
    redraw();
  }

  function up(e: React.PointerEvent) {
    const st = s.current;
    const d = st.drawing;
    if (!d || d.id !== e.pointerId) return;
    st.drawing = null;
    if (!erasing && d.stroke.p.length) {
      st.strokes.push(d.stroke);
      st.undo.push({ type: "add", stroke: d.stroke });
      bump();
    }
    redraw();
  }

  return (
    <canvas
      ref={canvas}
      className={`absolute inset-0 h-full w-full ${penMode ? "touch-none" : "pointer-events-none"}`}
      style={{ cursor: penMode ? (erasing ? "cell" : "crosshair") : undefined }}
      onPointerDown={penMode ? down : undefined}
      onPointerMove={penMode ? move : undefined}
      onPointerUp={penMode ? up : undefined}
      onPointerCancel={penMode ? up : undefined}
      aria-label={penMode ? (erasing ? "Erase ink" : "Draw on the page") : undefined}
      aria-hidden={penMode ? undefined : true}
      data-testid="ink"
    />
  );
}

/* =====================================================================
 * Selecting text: highlight, underline, note, voice note, quote card, define.
 * ===================================================================== */

const glyph = "h-5 w-5";
export const ToolIcons = {
  highlight: (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M14 4l6 6-8.5 8.5H6v-5.5z" />
      <path d="M4 21h9" strokeLinecap="round" />
    </svg>
  ),
  underline: (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M7 4v7a5 5 0 0010 0V4" />
      <path d="M5 20h14" />
    </svg>
  ),
  define: (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z" />
      <path d="M5 17a3 3 0 013-3h11" />
    </svg>
  ),
  eraser: (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M8 20h12" strokeLinecap="round" />
      <path d="M4.5 15.5l9-9a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L13 19H8z" />
    </svg>
  ),
  undo: (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 010 12h-3" />
    </svg>
  ),
  notes: (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M9 11h7M9 15h7M9 7h3" strokeLinecap="round" />
    </svg>
  ),
};

export function Tool({ label, icon, onClick, on }: { label: string; icon: ReactNode; onClick: () => void; on?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-0.5 py-2 text-[10.5px] font-medium tracking-[-0.01em] sm:text-[11px] ${on ? "bg-ink text-inv" : "text-ink"}`}
    >
      {icon}
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

/** The five coloured tabs, to pick one. A long press (or hover) says what each means. */
export function TabPicker({ value, onPick, compact }: { value?: TabKey | null; onPick: (t: TabKey) => void; compact?: boolean }) {
  return (
    <div className="flex justify-between gap-1.5" role="radiogroup" aria-label="Highlight colour">
      {TAB_KEYS.map((k) => {
        const t = TABS[k];
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            title={`${t.name}: ${t.label}`}
            onClick={() => onPick(k)}
            className="flex min-w-0 flex-1 flex-col items-center gap-1 text-[11px] font-medium"
          >
            <span
              className={`h-8 w-8 rounded-full ${value === k ? "ring-2 ring-ink ring-offset-2 ring-offset-card" : ""}`}
              style={{ background: t.colour }}
            />
            {!compact && <span className="truncate">{t.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Only you, or friends too. */
export function ShareSwitch({ shared, onChange }: { shared: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="mt-2 flex rounded-full bg-soft p-1" role="radiogroup" aria-label="Who can see this">
      {[
        [false, "Only you"],
        [true, "Friends too"],
      ].map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={shared === v}
          onClick={() => onChange(v as boolean)}
          className={`flex-auto rounded-full px-2 py-[9px] text-[13px] font-medium ${shared === v ? "bg-card text-ink shadow-seg" : "text-muted"}`}
        >
          {label as string}
        </button>
      ))}
    </div>
  );
}

const shareNote = "Friends see it once they reach this point in the book, like every note.";

/** A note in the margin for the passage you selected. */
export function MarginNoteSheet({ base, onSaved }: { base: Omit<NewAnnotation, "kind">; onSaved: () => void }) {
  const { closeSheet, toast } = useUi();
  const [text, setText] = useState("");
  const [tab, setTab] = useState<TabKey | null>(null);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!text.trim()) return setError("Write your note first.");
    setBusy(true);
    const r = await saveAnnotation({ ...base, kind: "thought", text: text.trim(), tab, shared });
    setBusy(false);
    if (r.error) return setError(r.error);
    closeSheet();
    toast(shared ? "Note saved and shared" : "Note saved in the margin");
    onSaved();
  }
  return (
    <>
      <h3 className="text-xl">Note in the margin</h3>
      <blockquote className="mt-2 line-clamp-3 border-l-2 border-line pl-3 text-sm text-muted">{base.quote}</blockquote>
      <label htmlFor="mn" className="field-label">
        Your note
      </label>
      <textarea id="mn" className="field min-h-[96px]" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} autoFocus />
      <div className="mt-4 text-xs font-semibold text-muted">Tab colour (optional)</div>
      <div className="mt-2">
        <TabPicker value={tab} onPick={(t) => setTab(tab === t ? null : t)} />
      </div>
      <div className="mt-4 text-xs font-semibold text-muted">Who can see it</div>
      <ShareSwitch shared={shared} onChange={setShared} />
      {shared && <p className="mt-1.5 text-xs text-muted">{shareNote}</p>}
      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save note"}
      </button>
    </>
  );
}

/** A voice note pinned to the passage you selected. */
export function VoiceAnnotationSheet({ base, userId, onSaved }: { base: Omit<NewAnnotation, "kind">; userId: string; onSaved: () => void }) {
  const { closeSheet, toast } = useUi();
  const [rec, setRec] = useState<Recording | null>(null);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!rec) return setError("Record your voice note first.");
    setBusy(true);
    const path = await uploadVoice(userId, rec);
    if (!path) {
      setBusy(false);
      return setError("Couldn't upload your voice note. Try again.");
    }
    const r = await saveAnnotation({ ...base, kind: "voice", audio_path: path, duration: rec.duration, wave: rec.wave, shared });
    setBusy(false);
    if (r.error) return setError(r.error);
    closeSheet();
    toast("Voice note saved");
    onSaved();
  }
  return (
    <>
      <h3 className="text-xl">Voice note</h3>
      <blockquote className="mt-2 line-clamp-3 border-l-2 border-line pl-3 text-sm text-muted">{base.quote}</blockquote>
      <div className="mt-4">
        <Recorder value={rec} onChange={setRec} />
      </div>
      <div className="mt-4 text-xs font-semibold text-muted">Who can hear it</div>
      <ShareSwitch shared={shared} onChange={setShared} />
      {shared && <p className="mt-1.5 text-xs text-muted">{shareNote}</p>}
      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save voice note"}
      </button>
    </>
  );
}

type Definition = { word: string; phonetic?: string; meanings: { partOfSpeech: string; definitions: { definition: string; example?: string }[] }[] };

/** Look a word up (free Dictionary API). */
export function DefineSheet({ text }: { text: string }) {
  const word = (text.match(/[\p{L}'’-]+/u)?.[0] ?? text).replace(/[’']s$/i, "").toLowerCase();
  const [state, setState] = useState<{ status: "loading" } | { status: "done"; d: Definition | null } | { status: "error" }>({ status: "loading" });
  useEffect(() => {
    let live = true;
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`)
      .then(async (r) => (r.status === 404 ? null : r.ok ? ((await r.json()) as Definition[])[0] : Promise.reject()))
      .then((d) => live && setState({ status: "done", d }))
      .catch(() => live && setState({ status: "error" }));
    return () => {
      live = false;
    };
  }, [word]);
  return (
    <>
      <h3 className="text-xl">{word}</h3>
      {state.status === "loading" && <p className="mt-2 text-sm text-muted">Looking it up…</p>}
      {state.status === "error" && <p className="mt-2 text-sm text-muted">Couldn&apos;t reach the dictionary. Check your connection.</p>}
      {state.status === "done" && !state.d && <p className="mt-2 text-sm text-muted">No definition found for this word.</p>}
      {state.status === "done" && state.d && (
        <div className="mt-1">
          {state.d.phonetic && <div className="text-sm text-muted">{state.d.phonetic}</div>}
          {state.d.meanings.slice(0, 3).map((m, i) => (
            <div key={i} className="mt-3">
              <div className="text-xs font-semibold text-muted italic">{m.partOfSpeech}</div>
              <ol className="mt-1 list-decimal pl-5 text-sm">
                {m.definitions.slice(0, 3).map((d, j) => (
                  <li key={j} className="mt-1">
                    {d.definition}
                    {d.example && <span className="block text-xs text-muted">“{d.example}”</span>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
      {word !== text.trim().toLowerCase() && text.trim().includes(" ") && (
        <p className="mt-4 text-xs text-muted">Showing the first word you selected.</p>
      )}
    </>
  );
}

/* =====================================================================
 * Tapping a note in the book: what the colour means, change it, share it,
 * turn it into a quote card, or remove it.
 * ===================================================================== */

export function AnnotationSheet({
  note,
  bookTitle,
  onChanged,
  onCard,
}: {
  note: Note;
  bookTitle: string;
  onChanged: () => void;
  onCard: (quote: string) => void;
}) {
  const { closeSheet, toast, openSheet } = useUi();
  const [tab, setTab] = useState<TabKey | null>(note.tab ?? null);
  const [shared, setShared] = useState(!!note.shared);
  const [text, setText] = useState(note.text ?? "");
  const [clubs, setClubs] = useState<{ id: string; name: string }[]>([]);
  const t = tab ? TABS[tab] : null;

  useEffect(() => {
    if (note.kind === "ink") return;
    Promise.resolve(supabaseBrowser().from("clubs").select("id, name").eq("book_id", note.book_id)).then(({ data }) =>
      setClubs((data as { id: string; name: string }[]) ?? []),
    );
  }, [note.book_id, note.kind]);

  async function patch(p: Parameters<typeof updateAnnotation>[1], msg?: string) {
    const err = await updateAnnotation(note.id, p);
    if (err) return toast(err);
    if (msg) toast(msg);
    onChanged();
  }

  async function toClub(club: { id: string; name: string }) {
    const body = [note.quote ? `“${note.quote}”` : "", note.text ?? ""].filter(Boolean).join("\n\n").slice(0, 2000);
    if (!body) return toast("Add a note first, then share it.");
    const { error } = await supabaseBrowser()
      .from("club_posts")
      .insert({ club_id: club.id, book_id: note.book_id, text: body });
    toast(error ? "Couldn't post to the club. Have you joined it?" : `Posted to ${club.name}`);
  }

  return (
    <>
      <div className="flex items-center gap-2 pr-11">
        {t && <span className="h-3.5 w-3.5 rounded-full" style={{ background: t.colour }} />}
        <h3 className="text-xl">
          {t ? `${t.name} · ${t.label}` : note.kind === "ink" ? "Pencil sketch" : note.kind === "voice" ? "Voice note" : "Your note"}
        </h3>
      </div>
      {note.quote && (
        <blockquote className="mt-2 border-l-2 pl-3 text-[15px]" style={{ borderColor: t?.colour ?? "var(--line)" }}>
          {note.quote}
        </blockquote>
      )}
      {note.kind === "ink" && note.ink && (
        <div className="mt-3 rounded-2xl border border-hair bg-card p-3 text-ink">
          <InkSketch ink={note.ink} max={280} />
        </div>
      )}
      {note.kind === "voice" && (
        <div className="mt-3">
          <NoteCard note={note} />
        </div>
      )}

      {note.kind === "thought" && (
        <>
          <label htmlFor="an-text" className="field-label">
            Your note
          </label>
          <textarea id="an-text" className="field min-h-[80px]" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
          {text.trim() && text.trim() !== note.text && (
            <button type="button" className="pill mt-2" onClick={() => patch({ text: text.trim() }, "Note updated")}>
              Save changes
            </button>
          )}
        </>
      )}

      {note.kind !== "ink" && (
        <>
          <div className="mt-5 text-xs font-semibold text-muted">Tab colour</div>
          <div className="mt-2">
            <TabPicker
              value={tab}
              onPick={(k) => {
                setTab(k);
                patch({ tab: k });
              }}
            />
          </div>
          {note.kind === "quote" && (
            <div className="mt-3 flex gap-2">
              {(["highlight", "underline"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={(note.mark ?? "highlight") === m}
                  className={`pill ${(note.mark ?? "highlight") === m ? "bg-ink text-inv" : ""}`}
                  onClick={() => patch({ mark: m })}
                >
                  {m === "highlight" ? "Highlight" : "Underline"}
                </button>
              ))}
            </div>
          )}
          <div className="mt-5 text-xs font-semibold text-muted">Who can see it</div>
          <ShareSwitch
            shared={shared}
            onChange={(v) => {
              setShared(v);
              patch({ shared: v }, v ? "Shared with friends" : "Only you can see it now");
            }}
          />
          {shared && <p className="mt-1.5 text-xs text-muted">{shareNote}</p>}
          {clubs.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {clubs.map((c) => (
                <button key={c.id} type="button" className="pill" onClick={() => toClub(c)}>
                  Post to {c.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {note.quote && (
          <button type="button" className="pill flex items-center gap-1.5" onClick={() => onCard(note.quote!)}>
            <IconShare className="h-4 w-4" />
            Quote card
          </button>
        )}
        {shared && note.kind !== "ink" && (
          <button type="button" className="pill" onClick={() => openSheet(<ReplySheet note={note} bookTitle={bookTitle} onChanged={onChanged} />)}>
            Replies
          </button>
        )}
        <button
          type="button"
          className="pill ml-auto text-alert"
          onClick={async () => {
            const err = await deleteAnnotation(note.id);
            if (err) return toast(err);
            closeSheet();
            toast("Removed");
            onChanged();
          }}
        >
          Remove
        </button>
      </div>
    </>
  );
}

/** A friend's note from the margin, with likes and replies. */
export function FriendNoteSheet({ note, bookTitle, onChanged }: { note: Note; bookTitle: string; onChanged: () => void }) {
  const { openSheet } = useUi();
  return (
    <>
      <h3 className="sr-only">A friend&apos;s note</h3>
      <NoteCard
        note={note}
        onReply={() => openSheet(<ReplySheet note={note} bookTitle={bookTitle} onChanged={onChanged} />)}
        onLike={async (n) => {
          const supabase = supabaseBrowser();
          if (n.liked) await supabase.from("likes").delete().eq("note_id", n.id);
          else await supabase.from("likes").insert({ note_id: n.id });
          onChanged();
        }}
      />
    </>
  );
}

/* =====================================================================
 * All my notes for this book: filter by tab, jump to one, export.
 * ===================================================================== */

export function MyNotesSheet({
  notes,
  book,
  onJump,
  onTabMap,
}: {
  notes: Note[];
  book: { title: string; author: string };
  onJump?: (note: Note) => void;
  /** Make the shareable tab map image. */
  onTabMap?: () => void;
}) {
  const { closeSheet, toast } = useUi();
  const [filter, setFilter] = useState<TabKey | "all" | "ink">("all");
  const shown = notes.filter((n) => (filter === "all" ? true : filter === "ink" ? n.kind === "ink" : n.tab === filter));

  async function exportMd() {
    const md = notesMarkdown(book, notes);
    const name = `${book.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "notes"}-notes.md`;
    const file = new File([md], name, { type: "text/markdown" });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: `${book.title}: my notes` });
    } catch {
      return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("Exported");
  }

  return (
    <>
      <div className="flex items-center gap-2 pr-11">
        <h3 className="flex-1 text-xl">All my notes</h3>
        {onTabMap && notes.some((n) => n.tab) && (
          <button type="button" className="pill" onClick={onTabMap}>
            Tab map
          </button>
        )}
        <button type="button" className="pill" onClick={exportMd} disabled={!notes.length}>
          Export
        </button>
      </div>
      <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1" role="radiogroup" aria-label="Show">
        {(["all", ...TAB_KEYS, "ink"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={filter === k}
            onClick={() => setFilter(k)}
            className={`flex flex-none items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-medium ${filter === k ? "border-ink bg-ink text-inv" : "border-line bg-card"}`}
          >
            {k !== "all" && k !== "ink" && <span className="h-2.5 w-2.5 rounded-full" style={{ background: TABS[k].colour }} />}
            {k === "all" ? "All" : k === "ink" ? "Pencil" : TABS[k].label}
          </button>
        ))}
      </div>
      {!shown.length && <p className="mt-4 text-sm text-muted">{notes.length ? "Nothing with this tab yet." : "No notes in this book yet. Select some text to start."}</p>}
      <div className="mt-3 flex flex-col gap-2.5">
        {shown.map((n) => {
          const t = n.tab ? TABS[n.tab] : null;
          return (
            <button
              key={n.id}
              type="button"
              disabled={!onJump || !n.cfi}
              onClick={() => {
                closeSheet();
                onJump?.(n);
              }}
              className="flex gap-3 rounded-2xl border border-hair bg-card p-3 text-left"
            >
              <span className="w-1 flex-none self-stretch rounded-full" style={{ background: t?.colour ?? "var(--line)" }} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[11px] text-muted">
                  {n.percent !== null ? `${Math.round(Number(n.percent))}%` : n.page ? `p. ${n.page}` : ""}
                  {t && ` · ${t.label}`}
                  {n.kind === "voice" && " · Voice"}
                  {!n.shared && (
                    <span className="ml-auto flex items-center gap-1">
                      <IconLock className="h-3 w-3" />
                      Only you
                    </span>
                  )}
                </span>
                {n.kind === "ink" && n.ink ? (
                  <span className="mt-1 block text-ink">
                    <InkSketch ink={n.ink} max={120} />
                  </span>
                ) : (
                  <>
                    {n.quote && <span className="mt-1 line-clamp-3 block text-sm">{n.quote}</span>}
                    {n.text && <span className="mt-1 line-clamp-3 block text-sm text-muted">{n.text}</span>}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
