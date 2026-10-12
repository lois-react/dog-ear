import type { Theme } from "./theme";

export type Profile = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  yearly_goal: number;
  theme: Theme;
};

export const PROFILE_COLUMNS = "id, name, username, avatar_url, yearly_goal, theme";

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
