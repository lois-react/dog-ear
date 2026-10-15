import type { SupabaseClient } from "@supabase/supabase-js";

export type TogetherItem = {
  kind: "buddy" | "club";
  id: string;
  book_id: string | null;
  name: string | null;
  starts_on: string | null;
  weeks: number | null;
  joined: boolean;
  members: number;
  invited_by: string;
};

/** Someone in a buddy read or club, with how far they are in its book. */
export type Member = {
  user_id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  joined: boolean;
  status: string | null;
  current_page: number | null;
  current_percent: number | null;
  progress_mode: "pages" | "percent" | null;
  /** Book clubs only: owner (started it), admin, moderator or member. */
  role?: ClubRole;
};

export type ClubRole = "owner" | "admin" | "moderator" | "member";
export const ROLE_LABEL: Record<ClubRole, string> = { owner: "Started it", admin: "Admin", moderator: "Moderator", member: "Member" };

export type BuddyRead = { id: string; book_id: string; created_by: string; starts_on: string; weeks: number };
export type Club = { id: string; name: string; created_by: string; book_id: string | null };

export type ClubPost = {
  id: string;
  user_id: string;
  chapter: number | null;
  text: string | null;
  locked: boolean;
  at_page: number | null;
  at_percent: number | null;
  book_pages: number | null;
  created_at: string | null;
  /** Book clubs only. */
  pinned?: boolean;
  announcement?: boolean;
  likes?: number;
  liked?: boolean;
  replies?: number;
};

/** A comment on a club post; locked ones come without their words. */
export type PostComment = {
  id: string;
  user_id: string;
  text: string | null;
  locked: boolean;
  at_page: number | null;
  at_percent: number | null;
  book_pages: number | null;
  created_at: string;
};

export const CLUB_MAX = 50;
export const BUDDY_MAX = 10;

export async function myTogether(supabase: SupabaseClient): Promise<TogetherItem[]> {
  const { data } = await supabase.rpc("my_together");
  return (data as TogetherItem[]) ?? [];
}

/** A date like "2026-10-13" as local midnight (no time zone surprises). */
export function day(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type Checkpoint = { week: number; due: Date; page: number | null; percent: number; label: string };

/** Splits the book evenly into weekly stops. Each is due on the last day of its week. */
export function checkpoints(starts_on: string, weeks: number, pages: number | null): Checkpoint[] {
  const start = day(starts_on);
  return Array.from({ length: weeks }, (_, i) => {
    const week = i + 1;
    const due = new Date(start);
    due.setDate(due.getDate() + week * 7 - 1);
    const page = pages ? Math.ceil((pages * week) / weeks) : null;
    const percent = Math.round((100 * week) / weeks);
    return { week, due, page, percent, label: page ? `p. ${page}` : `${percent}%` };
  });
}

export const shortDate = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** Which week we're in (1-based), 0 before the start, weeks + 1 after the end. */
export function currentWeek(starts_on: string, weeks: number, today: Date) {
  const days = Math.floor((today.getTime() - day(starts_on).getTime()) / 86_400_000);
  if (days < 0) return 0;
  return Math.min(weeks + 1, Math.floor(days / 7) + 1);
}

/** A member's place in the book as a share from 0 to 1, or null if unknown. */
export function share(m: Member, pages: number | null) {
  if (m.status === "read") return 1;
  if (m.progress_mode === "percent" && m.current_percent != null) return m.current_percent / 100;
  if (m.current_page != null && pages) return Math.min(1, m.current_page / pages);
  return null;
}

export function memberWhere(m: Member) {
  if (m.status === "read") return "Finished";
  if (m.progress_mode === "percent" && m.current_percent != null) return `${Math.round(m.current_percent)}%`;
  if (m.current_page != null && m.status) return `p. ${m.current_page}`;
  return m.joined ? "Not started" : "Invited";
}
