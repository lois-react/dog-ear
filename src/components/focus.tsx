"use client";

import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Cover } from "./cover";
import { IconFire, IconHush, IconRain, IconX } from "./icons";
import { useShelf } from "./shelf-provider";
import { useStats } from "./stats-provider";
import { useUi } from "./ui";
import { useFinishSheet } from "./taste-sheets";
import { setSound, type Sound } from "@/lib/sounds";
import { clock } from "@/lib/notes";
import type { Book, ShelfEntry } from "@/lib/books";

type Ctx = { start: (book: Book, entry: ShelfEntry) => void };
const FocusContext = createContext<Ctx | null>(null);

export function useFocus() {
  const ctx = use(FocusContext);
  if (!ctx) throw new Error("useFocus must be used inside FocusProvider");
  return ctx;
}

type Run = { book: Book; byPercent: boolean; startPage: number; startedAt: string; since: number; acc: number; running: boolean };

/** Reading session, full screen (prototype openFocus / focusEnd / focusSave). */
export function FocusProvider({ children }: { children: ReactNode }) {
  const [run, setRun] = useState<Run | null>(null);
  const start = useCallback((book: Book, entry: ShelfEntry) => {
    const byPercent = entry.progress_mode === "percent";
    // startPage holds the starting percent when tracking by percent.
    const from = byPercent ? Math.round(Number(entry.current_percent)) : entry.current_page;
    setRun({ book, byPercent, startPage: from, startedAt: new Date().toISOString(), since: Date.now(), acc: 0, running: true });
  }, []);
  return (
    <FocusContext value={{ start }}>
      {children}
      {run && <FocusScreen run={run} setRun={setRun} close={() => setRun(null)} />}
    </FocusContext>
  );
}

function FocusScreen({ run, setRun, close }: { run: Run; setRun: (r: Run) => void; close: () => void }) {
  const { book } = run;
  const router = useRouter();
  const { setPage, setPercent } = useShelf();
  const { log } = useStats();
  const { toast } = useUi();
  const finishSheet = useFinishSheet();
  const [now, setNow] = useState(() => Date.now());
  const [sound, setSnd] = useState<Sound>("off");
  const [ending, setEnding] = useState(false);
  const [page, setPageValue] = useState("");
  const [saving, setSaving] = useState(false);
  const wake = useRef<WakeLockSentinel | null>(null);

  const elapsed = run.acc + (run.running ? (now - run.since) / 1000 : 0);
  const max = run.byPercent ? 100 : (book.pages ?? 20000);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    document.body.style.overflow = "hidden";
    // Keep the screen on while reading, where the phone allows it.
    navigator.wakeLock?.request("screen").then((w) => (wake.current = w)).catch(() => {});
    return () => {
      clearInterval(t);
      document.body.style.overflow = "";
      setSound("off");
      wake.current?.release().catch(() => {});
    };
  }, []);

  function pick(k: Sound) {
    setSnd(k);
    setSound(k);
  }

  function pause() {
    if (run.running) setRun({ ...run, acc: elapsed, running: false });
    else setRun({ ...run, since: Date.now(), running: true });
  }

  function done() {
    const secs = elapsed;
    setRun({ ...run, acc: secs, running: false });
    setSound("off");
    setSnd("off");
    // A guess to start from: about 0.8 pages a minute.
    const pagesGuess = Math.max(1, Math.round((secs / 60) * 0.8));
    if (run.byPercent) {
      const step = book.pages ? Math.max(1, Math.round((pagesGuess / book.pages) * 100)) : 1;
      setPageValue(String(Math.min(100, run.startPage + step)));
    } else {
      const est = run.startPage + pagesGuess;
      setPageValue(String(book.pages ? Math.min(book.pages, est) : est));
    }
    setEnding(true);
  }

  async function save() {
    const p = Math.max(run.startPage, Math.min(max, Math.round(Number(page) || run.startPage)));
    setSaving(true);
    // Pages read: straight from pages, or worked out from percent when the page count is known.
    const pagesRead = run.byPercent ? (book.pages ? Math.round(((p - run.startPage) / 100) * book.pages) : 0) : p - run.startPage;
    const ok = await log({
      book_id: book.id,
      minutes: Math.min(720, Math.max(1, Math.round(run.acc / 60))),
      pages: Math.max(0, Math.min(5000, pagesRead)),
      started_at: run.startedAt,
    });
    const r = run.byPercent ? await setPercent(book, p) : await setPage(book, p);
    setSaving(false);
    if (!ok || r.error) return toast("Couldn't save the session. Try again.");
    close();
    router.push(`/book/${book.id}`);
    toast("Session saved");
    if (r.finished) finishSheet(book);
  }

  const n = Math.max(run.startPage, Math.min(max, Math.round(Number(page) || run.startPage)));

  return (
    <div role="dialog" aria-modal="true" aria-label="Reading session" className="fixed inset-0 z-30 flex animate-[fadein_.35s_ease] flex-col items-center justify-center overflow-hidden px-7 pt-[calc(30px+env(safe-area-inset-top,0px))] pb-[calc(30px+env(safe-area-inset-bottom,0px))] text-center text-white">
      <div
        aria-hidden="true"
        className="absolute -inset-[60px] scale-[1.2] bg-[#333] bg-cover bg-center blur-[40px] saturate-[1.3]"
        style={book.cover_url ? { backgroundImage: `url("${book.cover_url}")` } : { backgroundColor: "#4A4640" }}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-black/55" />
      <button
        type="button"
        onClick={close}
        aria-label="Close without saving"
        className="absolute top-[calc(14px+env(safe-area-inset-top,0px))] right-4 z-2 grid h-10 w-10 place-items-center rounded-full bg-white/16"
      >
        <IconX className="h-[18px] w-[18px]" />
      </button>

      <div className="relative z-1 flex w-full max-w-[380px] flex-col items-center">
        <Cover book={book} className="w-[120px]" style={{ boxShadow: "0 26px 40px -16px rgba(0,0,0,.8)" }} />

        {!ending ? (
          <>
            <div className="mt-[18px] text-sm opacity-80">Reading {book.title}</div>
            <div className="mt-2.5 mb-1 text-[64px] leading-none font-semibold tracking-[-0.03em] tabular-nums" aria-live="off">
              {clock(elapsed)}
            </div>
            <div className="text-[13px] opacity-70">
              Started {run.byPercent ? `at ${run.startPage}%` : `on p. ${run.startPage}`}. Phone down, book up.
            </div>
            <div className="mt-[22px] flex justify-center gap-2">
              {(
                [
                  ["rain", "Rain", IconRain],
                  ["fire", "Fireplace", IconFire],
                  ["off", "Silence", IconHush],
                ] as const
              ).map(([k, label, Icon]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={sound === k}
                  onClick={() => pick(k)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium ${sound === k ? "bg-white text-[#111]" : "bg-white/12 text-white"}`}
                >
                  <Icon className="h-[15px] w-[15px]" />
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-[34px] flex w-full gap-3">
              <button type="button" onClick={pause} className="flex-1 rounded-[18px] bg-white/16 p-4 text-[15px] font-semibold backdrop-blur-[8px]">
                {run.running ? "Pause" : "Resume"}
              </button>
              <button type="button" onClick={done} className="flex-1 rounded-[18px] bg-white p-4 text-[15px] font-semibold text-[#111]">
                I&apos;m done
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mt-[18px] text-sm opacity-80">You read for {Math.max(1, Math.round(run.acc / 60))} min</div>
            <div className="mt-3.5 text-[13px] opacity-70">{run.byPercent ? "How far did you get (%)?" : "Which page did you get to?"}</div>
            <div className="mt-4 flex items-center gap-4">
              <button type="button" aria-label="One page back" onClick={() => setPageValue(String(Math.max(run.startPage, n - 1)))} className="h-[52px] w-[52px] rounded-full bg-white/16 text-[26px] leading-none">
                −
              </button>
              <input
                type="number"
                inputMode="numeric"
                aria-label="Page"
                value={page}
                min={run.startPage}
                max={max}
                onChange={(e) => setPageValue(e.target.value)}
                className="w-[120px] border-0 bg-transparent text-center text-[48px] font-semibold tracking-[-0.02em] text-white outline-none"
              />
              <button type="button" aria-label="One page forward" onClick={() => setPageValue(String(Math.min(max, n + 1)))} className="h-[52px] w-[52px] rounded-full bg-white/16 text-[26px] leading-none">
                +
              </button>
            </div>
            <div className="mt-[34px] flex w-full">
              <button type="button" disabled={saving} onClick={save} className="flex-1 rounded-[18px] bg-white p-4 text-[15px] font-semibold text-[#111]">
                {saving ? "Saving…" : "Save session"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
