/*
 * Annotating on the book: highlight colours (your coloured tabs), handwriting
 * for margin notes, Apple Pencil ink, and saving them as notes. Notes made in
 * the reader are private until you share them.
 */

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "./supabase/client";

export type TabKey = "swoon" | "funny" | "sad" | "quotable" | "twist";

/** Your coloured tabs: each highlight colour means something. */
export const TABS: Record<TabKey, { label: string; colour: string; name: string }> = {
  swoon: { label: "Swoon", colour: "#F29BBE", name: "Pink" },
  funny: { label: "Funny", colour: "#F5CF5B", name: "Yellow" },
  sad: { label: "Sad", colour: "#86BDE8", name: "Blue" },
  quotable: { label: "Quotable", colour: "#8FD19A", name: "Green" },
  twist: { label: "Plot twist", colour: "#BB9DF0", name: "Purple" },
};
export const TAB_KEYS = Object.keys(TABS) as TabKey[];

export type HandKey = "caveat" | "kalam" | "patrick" | "gochi" | "reenie" | "homemade";

export const HANDWRITING: Record<HandKey, { label: string; family: string; size: number }> = {
  caveat: { label: "Caveat", family: "'Caveat', cursive", size: 1.15 },
  kalam: { label: "Kalam", family: "'Kalam', cursive", size: 1 },
  patrick: { label: "Patrick Hand", family: "'Patrick Hand', cursive", size: 1.05 },
  gochi: { label: "Gochi Hand", family: "'Gochi Hand', cursive", size: 1.05 },
  reenie: { label: "Reenie Beanie", family: "'Reenie Beanie', cursive", size: 1.3 },
  homemade: { label: "Homemade Apple", family: "'Homemade Apple', cursive", size: 0.85 },
};
export const DEFAULT_HAND: HandKey = "caveat";

/**
 * Apple Pencil ink, pinned to a spot in the text. Points are in pixels from
 * that spot, as laid out when drawn (`layout`); if the layout has changed a
 * lot since (another font size or page width), it shows as a margin sketch.
 */
export type Stroke = { c: string; w: number; p: [number, number, number][] };
export type Ink = { v: 1; layout: string; strokes: Stroke[] };

export const INK_COLOURS = [
  { key: "ink", label: "Ink", colour: "currentColor" },
  { key: "red", label: "Red", colour: "#D2453B" },
  { key: "blue", label: "Blue", colour: "#2F6FD6" },
  { key: "green", label: "Green", colour: "#2E9A57" },
];

/** What gets saved for a note made in the reader. */
export type NewAnnotation = {
  book_id: string;
  page: number | null;
  percent: number | null;
  kind: "quote" | "thought" | "voice" | "ink";
  cfi: string;
  quote?: string | null;
  text?: string | null;
  tab?: TabKey | null;
  mark?: "highlight" | "underline" | null;
  ink?: Ink | null;
  audio_path?: string | null;
  duration?: number | null;
  wave?: number[] | null;
  shared?: boolean;
};

export async function saveAnnotation(a: NewAnnotation): Promise<{ id?: string; error?: string }> {
  const { data, error } = await supabaseBrowser()
    .from("notes")
    .insert({ shared: false, ...a, quote: a.quote?.slice(0, 2000) ?? null, text: a.text?.slice(0, 2000) ?? null })
    .select("id")
    .single();
  if (error) return { error: error.message.includes("column") ? "Ask Lois to run the Phase 2 database step first." : "Couldn't save that. Check your connection." };
  return { id: data.id as string };
}

export async function updateAnnotation(id: string, patch: Partial<Pick<NewAnnotation, "tab" | "mark" | "text" | "shared" | "ink">>) {
  const { error } = await supabaseBrowser().from("notes").update(patch).eq("id", id);
  return error ? "Couldn't save that. Check your connection." : null;
}

export async function deleteAnnotation(id: string) {
  const { error } = await supabaseBrowser().from("notes").delete().eq("id", id);
  return error ? "Couldn't remove that. Check your connection." : null;
}

/* ---------- Handwriting ---------- */

let mine: HandKey | null = null;
const handListeners = new Set<(h: HandKey) => void>();

/** Your chosen handwriting (from your profile), and a way to change it. */
export function useHandwriting(userId: string | null | undefined): [HandKey, (h: HandKey) => Promise<string | null>] {
  const [hand, setHand] = useState<HandKey>(mine ?? DEFAULT_HAND);
  useEffect(() => {
    handListeners.add(setHand);
    if (userId && !mine)
      Promise.resolve(supabaseBrowser().from("profiles").select("handwriting").eq("id", userId).maybeSingle()).then(({ data }) => {
        const h = (data?.handwriting as HandKey | null) ?? null;
        if (h && h in HANDWRITING) {
          mine = h;
          handListeners.forEach((l) => l(h));
        }
      });
    return () => {
      handListeners.delete(setHand);
    };
  }, [userId]);
  const change = useCallback(
    async (h: HandKey) => {
      if (!userId) return null;
      const before = mine;
      mine = h;
      handListeners.forEach((l) => l(h));
      const { error } = await supabaseBrowser().from("profiles").update({ handwriting: h }).eq("id", userId);
      if (!error) return null;
      // Didn't save: go back to what you had.
      mine = before;
      handListeners.forEach((l) => l(before ?? DEFAULT_HAND));
      return /permission|handwriting|column/i.test(error.message)
        ? "Couldn't save your handwriting yet: the database needs a small update."
        : "Couldn't save that. Check your connection.";
    },
    [userId],
  );
  return [hand, change];
}

/** Friends' handwriting, so their margin notes look like theirs. */
export async function handwritingOf(ids: string[]): Promise<Record<string, HandKey>> {
  if (!ids.length) return {};
  const { data } = await supabaseBrowser().from("profiles").select("id, handwriting").in("id", ids);
  const out: Record<string, HandKey> = {};
  for (const r of (data as { id: string; handwriting: HandKey | null }[] | null) ?? []) if (r.handwriting) out[r.id] = r.handwriting;
  return out;
}

/* ---------- Export ---------- */

/** Your notes for a book as Markdown, in reading order. */
export function notesMarkdown(
  book: { title: string; author: string },
  notes: { kind: string; quote: string | null; text: string | null; tab?: TabKey | null; page: number | null; percent: number | null; duration: number | null }[],
) {
  const lines = [`# ${book.title}`, book.author ? `*${book.author}*` : "", "", `My notes, exported from Pagecove.`, ""];
  for (const n of notes) {
    if (n.kind === "ink") continue;
    const where = n.percent !== null ? `${Math.round(Number(n.percent))}%` : n.page ? `p. ${n.page}` : "";
    const tab = n.tab ? TABS[n.tab].label : null;
    lines.push(`## ${[where, tab].filter(Boolean).join(" · ") || "Note"}`, "");
    if (n.quote) lines.push(...n.quote.split("\n").map((l) => `> ${l}`), "");
    if (n.text) lines.push(n.text, "");
    if (n.kind === "voice") lines.push(`*Voice note${n.duration ? `, ${n.duration}s` : ""}*`, "");
  }
  return lines.join("\n");
}
