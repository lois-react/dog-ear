/*
 * Remembers the last profile, shelf, friends and sessions on this phone, so
 * the app can show them instantly when it opens and refresh quietly behind.
 * Kept per account and cleared on sign out. Never holds friends' note text.
 */

const PREFIX = "dogear-cache:v1:";

export function readCache<T>(name: string, userId: string): T | null {
  try {
    const raw = localStorage.getItem(`${PREFIX}${userId}:${name}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeCache(name: string, userId: string, value: unknown) {
  try {
    localStorage.setItem(`${PREFIX}${userId}:${name}`, JSON.stringify(value));
  } catch {
    // Full or blocked storage: the app simply loads from the server next time.
  }
}

export function clearCache() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("dogear-cache:")) localStorage.removeItem(k);
  } catch {}
}

/** Like readCache, but ignores anything older than maxAgeMs. */
export function readFresh<T>(name: string, userId: string, maxAgeMs: number): T | null {
  const hit = readCache<{ t: number; v: T }>(name, userId);
  return hit && Date.now() - hit.t < maxAgeMs ? hit.v : null;
}

export function writeFresh(name: string, userId: string, value: unknown) {
  writeCache(name, userId, { t: Date.now(), v: value });
}
