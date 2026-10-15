/* Dog-eared pages: folded corners that work as private bookmarks. */

import { supabaseBrowser } from "./supabase/client";

export type DogEar = { id: string; cfi: string; percent: number | null; chapter: string | null; excerpt: string | null; created_at: string };

export async function listDogEars(bookId: string): Promise<DogEar[] | null> {
  const { data, error } = await supabaseBrowser()
    .from("dog_ears")
    .select("id, cfi, percent, chapter, excerpt, created_at")
    .eq("book_id", bookId)
    .order("percent", { ascending: true, nullsFirst: false });
  return error ? null : (data as DogEar[]);
}

export async function foldPage(e: { book_id: string; cfi: string; percent: number | null; chapter: string | null; excerpt: string | null }) {
  const { data, error } = await supabaseBrowser()
    .from("dog_ears")
    .insert({
      ...e,
      percent: e.percent === null ? null : Math.round(e.percent * 100) / 100,
      chapter: e.chapter?.slice(0, 200) ?? null,
      excerpt: e.excerpt?.slice(0, 300) ?? null,
    })
    .select("id, cfi, percent, chapter, excerpt, created_at")
    .single();
  if (error) return { error: /relation|dog_ears/.test(error.message) ? "Dog-ears need the Phase 3 database update first." : "Couldn't fold that page. Check your connection." };
  return { ear: data as DogEar };
}

export async function unfoldPage(id: string) {
  const { error } = await supabaseBrowser().from("dog_ears").delete().eq("id", id);
  return error ? "Couldn't unfold that page. Check your connection." : null;
}
