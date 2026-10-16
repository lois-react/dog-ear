import type { Theme } from "./theme";

export type Profile = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  yearly_goal: number;
  theme: Theme;
  is_private: boolean;
  favourite_books: string[];
  fav_tropes: string[];
  fav_genres: string[];
  spotlights: string[];
  onboarded: boolean;
};

const BASE_COLUMNS = "id, name, username, avatar_url, yearly_goal, theme, is_private";
export const PROFILE_COLUMNS = `${BASE_COLUMNS}, favourite_books, fav_tropes, fav_genres, spotlights, onboarded`;
/** For a database that hasn't had the Phase 8 setup step yet. */
export const LEGACY_PROFILE_COLUMNS = BASE_COLUMNS;
export const LEGACY_DEFAULTS = { favourite_books: [], fav_tropes: [], fav_genres: [], spotlights: [], onboarded: true };

/** Set when first-run setup finishes, so the welcome tour shows once; cleared when it ends. */
export const TOUR_KEY = "dogear-tour";

/**
 * A ?next= value we're willing to send someone to after sign-in: only a path
 * on this site, never off to another website. Must start with a single "/"
 * followed by a normal character (not "/" or "\", which browsers treat as a
 * link to another site), and hold no backslashes or control characters.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || next.length > 512) return null;
  if (!/^\/[^/\\]/.test(next)) return null;
  if (/[\\\u0000-\u001f]/.test(next)) return null;
  return next;
}

/** Lowercase letters, numbers and underscores, 3 to 20 characters. */
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

/** Turns whatever someone types into a valid-looking username as they type. */
export function cleanUsername(raw: string) {
  return raw
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 20);
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/**
 * Message for a failed profile save. A real connection problem gets the
 * friendly line; anything else shows the database's reason, so a screenshot
 * is enough to find the cause.
 */
export function saveErrorText(error: { code?: string; message: string }) {
  if (!error.code || /fetch|network/i.test(error.message)) return "Couldn't save. Check your connection and try again.";
  return `Couldn't save (${error.code}: ${error.message}).`;
}
