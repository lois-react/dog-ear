import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ink, TabKey } from "./annotations";

export type NoteKind = "quote" | "thought" | "voice" | "ink";

/**
 * A note as the server sends it. When `locked` is true the server has left
 * out quote, text, audio and date: only author, page and kind come through.
 */
export type Note = {
  id: string;
  user_id: string;
  book_id: string;
  /** Page, or null when the note was written by percent. */
  page: number | null;
  percent: number | null;
  kind: NoteKind;
  locked: boolean;
  quote: string | null;
  text: string | null;
  audio_path: string | null;
  duration: number | null;
  wave: number[] | null;
  created_at: string | null;
  likes: number;
  liked: boolean;
  replies: number;
  // Where it sits in an ebook and how it's drawn there (book_notes only).
  cfi?: string | null;
  tab?: TabKey | null;
  mark?: "highlight" | "underline" | null;
  /** False for private notes, which only their writer sees. */
  shared?: boolean;
  ink?: Ink | null;
  // Present on feed and saved lines.
  book_title?: string;
  book_author?: string;
  book_cover?: string | null;
  book_pages?: number | null;
};

export async function bookNotes(supabase: SupabaseClient, bookId: string): Promise<Note[] | null> {
  const { data, error } = await supabase.rpc("book_notes", { p_book: bookId });
  return error ? null : (data as Note[]);
}

export async function feedNotes(supabase: SupabaseClient): Promise<Note[] | null> {
  const { data, error } = await supabase.rpc("feed_notes");
  return error ? null : (data as Note[]);
}

export async function savedLines(supabase: SupabaseClient): Promise<Note[] | null> {
  const { data, error } = await supabase.rpc("saved_lines");
  return error ? null : (data as Note[]);
}

export function ago(iso: string | null) {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 6e4);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A gentle made-up waveform for notes recorded without one (prototype lv). */
export function fakeWave(id: string, n = 32) {
  let x = 0;
  for (const c of id) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, () => {
    x = (x * 1103515245 + 12345) >>> 0;
    return Math.round((0.2 + ((x >>> 16) % 100) / 125) * 100);
  });
}
