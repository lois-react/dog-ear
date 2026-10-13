"use client";

import { useCallback, useEffect, useState } from "react";
import { FormError } from "./form";
import { IconLaughs, IconSpice, IconSwoon, IconTears } from "./icons";
import { Stars } from "./stars";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { COMMON_TROPES, VIBES, type VibeKey, type Vibes } from "@/lib/taste";
import type { Book } from "@/lib/books";

export const VIBE_ICON: Record<VibeKey, typeof IconSwoon> = { swoon: IconSwoon, spice: IconSpice, laughs: IconLaughs, tears: IconTears };

/** Opens the finish sheet a moment after the page settles (prototype setTimeout(finishSheet, 350)). */
export function useFinishSheet() {
  const { openSheet } = useUi();
  return useCallback((book: Book) => setTimeout(() => openSheet(<FinishSheet book={book} />), 350), [openSheet]);
}

/**
 * "You finished it!" (or "Your vibes"): half-star rating and the vibe check
 * (prototype finishSheet).
 */
export function FinishSheet({ book, onSaved }: { book: Book; onSaved?: () => void }) {
  const { entry, setRating } = useShelf();
  const { closeSheet, toast } = useUi();
  const mine = entry(book.id);
  const finished = mine?.status === "read";
  const [rating, setR] = useState(mine?.rating ? Number(mine.rating) : 0);
  const [vibes, setVibes] = useState<Vibes>({ swoon: 0, spice: 0, laughs: 0, tears: 0 });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabaseBrowser()
      .from("vibes")
      .select("swoon, spice, laughs, tears")
      .eq("book_id", book.id)
      .maybeSingle()
      .then(({ data }) => data && setVibes(data as Vibes));
  }, [book.id]);

  async function save() {
    setSaving(true);
    setError(null);
    const supabase = supabaseBrowser();
    const { error: vErr } = await supabase.from("vibes").upsert({ book_id: book.id, ...vibes }, { onConflict: "user_id,book_id" });
    const rErr = finished && rating ? (await setRating(book, rating)).error : null;
    setSaving(false);
    if (vErr || rErr) return setError("Couldn't save. Check your connection and try again.");
    closeSheet();
    toast("Saved");
    window.dispatchEvent(new Event("dogear:vibes")); // book pages refresh their vibe check
    onSaved?.();
  }

  return (
    <>
      <h3 className="text-xl">{finished ? "You finished it!" : "Your vibes"}</h3>
      <div className="text-[13px] text-muted">How did {book.title} make you feel?</div>

      {finished && (
        <>
          <div className="grid grid-cols-[70px_1fr] items-center gap-2.5 border-b border-line py-2.5">
            <span className="text-sm font-medium">Rating</span>
            <Stars value={rating} onChange={setR} />
          </div>
          <div className="mt-1 mb-1 ml-20 text-[11px] text-muted">Tap a star twice for a half</div>
        </>
      )}

      {VIBES.map(([k, label]) => {
        const Icon = VIBE_ICON[k];
        return (
          <div key={k} className="grid grid-cols-[70px_1fr] items-center gap-2.5 border-b border-line py-2.5 last-of-type:border-0">
            <span className="text-sm font-medium">{label}</span>
            <span className="flex gap-1" role="radiogroup" aria-label={label}>
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={vibes[k] === i}
                  aria-label={`${label} ${i}`}
                  onClick={() => setVibes((v) => ({ ...v, [k]: v[k] === i ? i - 1 : i }))}
                  className="rounded-[10px] p-1.5 active:scale-125"
                >
                  <Icon className={`h-[26px] w-[26px] transition-opacity ${vibes[k] >= i ? "opacity-100" : "opacity-[.18]"}`} />
                </button>
              ))}
            </span>
          </div>
        );
      })}

      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={saving} onClick={save}>
        {saving ? "Saving…" : "Save"}
      </button>
    </>
  );
}

/** Add tropes to a book: suggestions or your own words. */
export function TropeSheet({ book, existing, onAdded }: { book: Book; existing: string[]; onAdded: () => void }) {
  const { closeSheet, toast } = useUi();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const have = new Set(existing.map((t) => t.toLowerCase()));

  async function add(trope: string) {
    const t = trope.trim().replace(/\s+/g, " ").slice(0, 40);
    if (t.length < 2) return;
    setBusy(true);
    const { error } = await supabaseBrowser().from("book_tropes").insert({ book_id: book.id, trope: t });
    setBusy(false);
    if (error && error.code !== "23505") return toast("Couldn't add that. Try again.");
    closeSheet();
    toast(`Added ${t}`);
    onAdded();
  }

  return (
    <>
      <h3 className="text-xl">Add a trope</h3>
      <div className="text-[13px] text-muted">Help friends find {book.title} by the kind of story it is.</div>
      <div className="mt-4 flex flex-wrap gap-2">
        {COMMON_TROPES.filter((t) => !have.has(t.toLowerCase())).map((t) => (
          <button
            key={t}
            type="button"
            disabled={busy}
            onClick={() => add(t)}
            className="rounded-full border-[1.5px] border-line bg-card px-3.5 py-2 text-[13px] font-medium"
          >
            {t}
          </button>
        ))}
      </div>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(text);
        }}
      >
        <input className="field flex-1" type="text" maxLength={40} placeholder="Or type your own" aria-label="Your own trope" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy || text.trim().length < 2} className="rounded-[14px] bg-ink px-[18px] font-semibold text-inv disabled:opacity-50">
          Add
        </button>
      </form>
    </>
  );
}
