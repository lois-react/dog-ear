"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { bookNotes, type Note } from "@/lib/notes";
import { useUi } from "./ui";

/** Likes or unlikes a note, returning the updated note (or the old one on failure). */
export async function toggleLike(note: Note): Promise<Note> {
  const supabase = supabaseBrowser();
  const { error } = note.liked
    ? await supabase.from("likes").delete().eq("note_id", note.id).eq("user_id", (await supabase.auth.getUser()).data.user?.id ?? "")
    : await supabase.from("likes").insert({ note_id: note.id });
  if (error) return note;
  return { ...note, liked: !note.liked, likes: note.likes + (note.liked ? -1 : 1) };
}

/**
 * A book's notes. Reloads whenever your page or status changes, and when a
 * friend's note goes from locked to open it plays the unlock animation and
 * shows "N notes unlocked" (prototype animateUnlocks).
 */
export function useBookNotes(bookId: string, myPlace: string | undefined, myStatus: string | undefined) {
  const supabase = supabaseBrowser();
  const { toast } = useUi();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [revealing, setRevealing] = useState<Set<string>>(new Set());
  const lockedBefore = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const fresh = await bookNotes(supabase, bookId);
    if (!fresh) return;
    const prev = lockedBefore.current;
    const opened = prev ? fresh.filter((n) => !n.locked && prev.has(n.id)).map((n) => n.id) : [];
    lockedBefore.current = new Set(fresh.filter((n) => n.locked).map((n) => n.id));
    setNotes(fresh);
    if (opened.length) {
      setRevealing(new Set(opened));
      toast(opened.length === 1 ? "1 note unlocked" : `${opened.length} notes unlocked`);
      setTimeout(() => document.querySelector(`[data-note="${opened[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
      setTimeout(() => setRevealing(new Set()), 1400);
    }
  }, [supabase, bookId, toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the server
    load();
  }, [load, myPlace, myStatus]);

  const like = useCallback(async (note: Note) => {
    const updated = await toggleLike(note);
    setNotes((ns) => ns?.map((n) => (n.id === note.id ? updated : n)) ?? ns);
  }, []);

  return { notes, revealing, reload: load, like };
}
