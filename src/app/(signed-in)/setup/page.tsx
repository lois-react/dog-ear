"use client";

import { TOUR_KEY } from "@/lib/profile";
import { useState } from "react";
import { FormError } from "@/components/form";
import { PageTitle } from "@/components/bits";
import {
  ChipPicker,
  FavBooksPicker,
  GENRE_OPTIONS,
  SPOTLIGHT_OPTIONS,
  TROPE_OPTIONS,
  usePrefsDraft,
  useSavePrefs,
  type Prefs,
} from "@/components/prefs";

const STEPS = [
  { title: "Your 3 favourite books", sub: "The ones you'd press into a friend's hands. Pick up to three." },
  { title: "Tropes you love", sub: "Pick as many as you like. We'll put these first on Discover." },
  { title: "What you like to read", sub: "Genres, and any spotlights you'd like. Discover only shows the ones you pick." },
];

/** First-run setup: favourite books, tropes, and what you like to read. Every step can be skipped. */
export default function SetupPage() {
  const [draft, setDraft] = usePrefsDraft();
  const save = useSavePrefs();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!draft) return null;
  const set = (patch: Partial<Prefs>) => setDraft({ ...draft, ...patch });
  const last = step === STEPS.length - 1;

  async function finish(p: Prefs) {
    setBusy(true);
    setError(null);
    // The welcome tour comes next (WelcomeGate opens it).
    try {
      localStorage.setItem(TOUR_KEY, "1");
    } catch {}
    const e = await save(p);
    setBusy(false);
    if (e) setError(e);
    // WelcomeGate moves on (Home, or the invite link they arrived with).
  }

  function next() {
    if (last) finish(draft!);
    else setStep(step + 1);
  }

  function skip() {
    const cleared: Prefs = [
      { ...draft!, picks: [] },
      { ...draft!, tropes: [] },
      { ...draft!, genres: [], spotlights: [] },
    ][step];
    setDraft(cleared);
    if (last) finish(cleared);
    else setStep(step + 1);
  }

  return (
    <main className="mx-auto max-w-[460px] px-5 pt-6 pb-10">
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? "w-6 bg-ink" : i < step ? "w-1.5 bg-ink" : "w-1.5 bg-soft"}`} />
          ))}
        </div>
        <button type="button" className="linkbtn text-muted" disabled={busy} onClick={skip}>
          Skip
        </button>
      </div>

      <PageTitle title={STEPS[step].title} sub={STEPS[step].sub} />

      <div className="mt-5">
        {step === 0 && <FavBooksPicker picks={draft.picks} onChange={(picks) => set({ picks })} />}
        {step === 1 && <ChipPicker label="Tropes" options={TROPE_OPTIONS} value={draft.tropes} onChange={(tropes) => set({ tropes })} />}
        {step === 2 && (
          <>
            <div className="mb-2.5 text-sm font-semibold">Genres</div>
            <ChipPicker label="Genres" options={GENRE_OPTIONS} value={draft.genres} onChange={(genres) => set({ genres })} />
            <div className="mt-6 mb-1 text-sm font-semibold">Spotlights</div>
            <div className="mb-2.5 text-xs text-muted">Optional. You can change these any time on the You tab.</div>
            <ChipPicker
              label="Spotlights"
              options={SPOTLIGHT_OPTIONS}
              value={draft.spotlights}
              onChange={(spotlights) => set({ spotlights })}
            />
          </>
        )}
      </div>

      <FormError message={error} />
      <button type="button" className="btn mt-7" disabled={busy} onClick={next}>
        {busy ? "Saving…" : last ? "Start reading" : "Continue"}
      </button>
      {step > 0 && (
        <div className="mt-1 text-center">
          <button type="button" className="linkbtn text-muted" disabled={busy} onClick={() => setStep(step - 1)}>
            Back
          </button>
        </div>
      )}
    </main>
  );
}
