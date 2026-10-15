"use client";

import { useState, type ReactNode } from "react";
import { useUi } from "@/components/ui";
import {
  FONTS,
  MARGINS,
  SIZE_MAX,
  SIZE_MIN,
  SIZE_STEP,
  SPACING,
  THEMES,
  useReaderPrefs,
  type ReaderPrefs,
  type TurnStyle,
} from "@/lib/reader-prefs";
import type { ReaderApi, SearchHit } from "./reader-bits";
import type { DogEar } from "@/lib/dog-ears";

const TURNS: { key: TurnStyle; label: string; note: string }[] = [
  { key: "curl", label: "Curl", note: "Paper folds over as you drag" },
  { key: "slide", label: "Slide", note: "Pages slide across" },
  { key: "scroll", label: "Scroll", note: "One long page, top to bottom" },
];

/** A row of options, one picked (like the Appearance switch in Settings). */
function Segmented<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: { key: T; label: string }[];
  onPick: (v: T) => void;
}) {
  return (
    <div className="mt-2 flex rounded-full bg-soft p-1" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onPick(o.key)}
          className={`flex-auto rounded-full px-2 py-[9px] text-[13px] font-medium whitespace-nowrap ${value === o.key ? "bg-card text-ink shadow-seg" : "text-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <div className="mt-5 text-xs font-semibold tracking-[0.02em] text-muted">{children}</div>;
}

/** The "Aa" panel: page turn, theme, font, size, spacing and margins. */
export function AppearanceSheet() {
  const [prefs, set] = useReaderPrefs();
  if (!prefs) return null;
  const size = (d: number) => set({ size: Math.max(SIZE_MIN, Math.min(SIZE_MAX, prefs.size + d * SIZE_STEP)) });
  return (
    <>
      <h3 className="text-xl">Appearance</h3>

      <Label>Theme</Label>
      <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Theme">
        {(Object.keys(THEMES) as ReaderPrefs["theme"][]).map((k) => {
          const t = THEMES[k];
          const on = prefs.theme === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => set({ theme: k })}
              className="flex flex-col items-center gap-1.5 text-xs font-medium"
            >
              <span
                className={`grid h-14 w-full place-items-center rounded-2xl text-lg font-semibold ${on ? "ring-2 ring-ink ring-offset-2 ring-offset-card" : "border border-line"}`}
                style={{ background: t.colours.page, color: t.colours.ink, fontFamily: FONTS[prefs.font].family }}
              >
                Aa
              </span>
              {t.label}
            </button>
          );
        })}
      </div>

      <Label>Font</Label>
      <div className="mt-2 flex flex-col gap-1.5" role="radiogroup" aria-label="Font">
        {(Object.keys(FONTS) as ReaderPrefs["font"][]).map((k) => {
          const f = FONTS[k];
          const on = prefs.font === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => set({ font: k })}
              className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left ${on ? "bg-ink text-inv" : "border border-hair bg-card"}`}
            >
              <span className="w-9 flex-none text-[22px] leading-none" style={{ fontFamily: f.family }}>
                Aa
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{f.label}</span>
                <span className={`block text-xs ${on ? "opacity-75" : "text-muted"}`}>{f.note}</span>
              </span>
            </button>
          );
        })}
      </div>

      <Label>Text size</Label>
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          aria-label="Smaller text"
          onClick={() => size(-1)}
          disabled={prefs.size <= SIZE_MIN}
          className="grid h-11 w-11 flex-none place-items-center rounded-full border border-hair bg-card text-[13px] font-semibold shadow-card disabled:opacity-40"
        >
          A
        </button>
        <input
          type="range"
          aria-label="Text size"
          min={SIZE_MIN}
          max={SIZE_MAX}
          step={SIZE_STEP}
          value={prefs.size}
          onChange={(e) => set({ size: Number(e.target.value) })}
          className="h-11 min-w-0 flex-1 accent-current"
        />
        <button
          type="button"
          aria-label="Bigger text"
          onClick={() => size(1)}
          disabled={prefs.size >= SIZE_MAX}
          className="grid h-11 w-11 flex-none place-items-center rounded-full border border-hair bg-card text-[19px] font-semibold shadow-card disabled:opacity-40"
        >
          A
        </button>
      </div>

      <Label>Line spacing</Label>
      <Segmented
        label="Line spacing"
        value={prefs.spacing}
        options={(Object.keys(SPACING) as ReaderPrefs["spacing"][]).map((k) => ({ key: k, label: SPACING[k].label }))}
        onPick={(spacing) => set({ spacing })}
      />

      <Label>Margins</Label>
      <Segmented
        label="Margins"
        value={prefs.margins}
        options={(Object.keys(MARGINS) as ReaderPrefs["margins"][]).map((k) => ({ key: k, label: MARGINS[k].label }))}
        onPick={(margins) => set({ margins })}
      />

      <Label>Turning pages</Label>
      <Segmented label="Turning pages" value={prefs.turn} options={TURNS} onPick={(turn) => set({ turn })} />
      <p className="mt-2 text-xs text-muted">
        {TURNS.find((t) => t.key === prefs.turn)!.note}. On an iPad held sideways you see two pages, like an open book.
      </p>

      <Switch
        label="Page-turn sound"
        sub="A soft paper sound when you turn a page"
        on={prefs.sounds}
        onChange={(sounds) => set({ sounds })}
      />
      <Switch
        label="Room for notes on tablets"
        sub="A wide margin beside the text for your notes"
        on={prefs.marginNotes}
        onChange={(marginNotes) => set({ marginNotes })}
      />
    </>
  );
}

function Switch({ label, sub, on, onChange }: { label: string; sub: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="mt-5 flex w-full items-center gap-3 text-left">
      <span className="flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
      <span className={`relative h-[30px] w-[50px] flex-none rounded-full transition-colors ${on ? "bg-ink" : "bg-soft"}`}>
        <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-card shadow-seg transition-[left] ${on ? "left-[23px]" : "left-[3px]"}`} />
      </span>
    </button>
  );
}

/** The book's table of contents. */
export function ContentsSheet({
  api,
  current,
  ears = [],
  onUnfold,
  onFold,
}: {
  api: ReaderApi;
  current: string | null;
  ears?: DogEar[];
  onUnfold?: (id: string) => void;
  /** Fold the page on screen now. */
  onFold?: () => void;
}) {
  const { closeSheet } = useUi();
  const [tab, setTab] = useState<"chapters" | "ears">("chapters");
  const toc = api.toc();
  return (
    <>
      <h3 className="text-xl">Contents</h3>
      <div className="mt-3">
        <Segmented
          label="Show"
          value={tab}
          options={[
            { key: "chapters", label: "Chapters" },
            { key: "ears", label: `Dog-ears${ears.length ? ` (${ears.length})` : ""}` },
          ]}
          onPick={setTab}
        />
      </div>
      {tab === "ears" && (
        <div className="mt-3 flex flex-col">
          {onFold && (
            <button type="button" className="btn mb-2" onClick={() => (onFold(), closeSheet())}>
              Dog-ear this page
            </button>
          )}
          {!ears.length && (
            <p className="text-sm text-muted">
              No folded pages yet. Tap the button above, or the top-right corner of a page, to fold its corner down like in a real book.
            </p>
          )}
          {ears.map((e) => (
            <div key={e.id} className="flex items-center gap-2 border-b border-hair">
              <button
                type="button"
                className="min-w-0 flex-1 py-3 text-left"
                onClick={async () => {
                  closeSheet();
                  await api.goTo(e.cfi);
                }}
              >
                <span className="block text-xs text-muted">
                  {[e.chapter, e.percent !== null ? `${Math.round(Number(e.percent))}%` : null].filter(Boolean).join(" · ")}
                </span>
                {e.excerpt && <span className="mt-0.5 line-clamp-2 block text-sm">{e.excerpt}</span>}
              </button>
              {onUnfold && (
                <button type="button" className="pill flex-none" onClick={() => onUnfold(e.id)}>
                  Unfold
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {tab === "chapters" && !toc.length && <p className="mt-2 text-sm text-muted">This book doesn&apos;t list its chapters.</p>}
      <nav className={`mt-3 flex flex-col ${tab === "chapters" ? "" : "hidden"}`} aria-label="Chapters">
        {toc.map((t, i) => {
          const on = current !== null && t.label === current;
          return (
            <button
              key={`${t.href}-${i}`}
              type="button"
              aria-current={on ? "true" : undefined}
              onClick={async () => {
                closeSheet();
                await api.goTo(t.href);
              }}
              className={`border-b border-hair py-3 text-left text-sm ${on ? "font-semibold" : ""}`}
              style={{ paddingLeft: t.depth * 16 }}
            >
              {t.label}
            </button>
          );
        })}
      </nav>
    </>
  );
}

/** Find words in the book and jump to them. */
export function SearchBookSheet({ api }: { api: ReaderApi }) {
  const { closeSheet } = useUi();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true);
    setHits(await api.search(q));
    setBusy(false);
  }

  return (
    <>
      <h3 className="text-xl">Search this book</h3>
      <form onSubmit={run} className="mt-3 flex gap-2" role="search">
        <label htmlFor="book-q" className="sr-only">
          Words to find
        </label>
        <input
          id="book-q"
          className="field mt-0 min-w-0 flex-1"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="A word or phrase"
          enterKeyHint="search"
          autoFocus
        />
        <button type="submit" className="pill flex-none" disabled={busy || q.trim().length < 2}>
          {busy ? "Looking…" : "Search"}
        </button>
      </form>
      {hits && (
        <p className="mt-3 text-xs text-muted" aria-live="polite">
          {hits.length ? `${hits.length >= 200 ? "200+" : hits.length} ${hits.length === 1 ? "match" : "matches"}` : "No matches in this book."}
        </p>
      )}
      <div className="mt-1 flex flex-col">
        {hits?.map((h, i) => (
          <button
            key={`${h.cfi}-${i}`}
            type="button"
            className="border-b border-hair py-3 text-left"
            onClick={async () => {
              closeSheet();
              await api.goTo(h.cfi);
              api.flash(h.cfi);
            }}
          >
            {h.chapter && <span className="block text-xs text-muted">{h.chapter}</span>}
            <span className="block text-sm">{highlight(h.excerpt, q.trim())}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function highlight(text: string, q: string) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-hl px-0.5 text-ink">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
