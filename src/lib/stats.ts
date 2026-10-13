/* Reading stats from your sessions (prototype streak / last7 / heatHTML). */

export type Session = { id: string; book_id: string; minutes: number; pages: number; started_at: string };

const DAY = 24 * 3600e3;

/** A calendar day in the phone's own time zone, e.g. "2026-9-13". */
export const dayKey = (t: number | string | Date) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Days in a row with at least one session, counting today or yesterday as the latest. */
export function streak(sessions: Session[]) {
  const days = new Set(sessions.map((s) => dayKey(s.started_at)));
  let t = Date.now();
  if (!days.has(dayKey(t))) t -= DAY;
  let n = 0;
  while (days.has(dayKey(t))) {
    n++;
    t -= DAY;
  }
  return n;
}

/** Minutes, pages and which days you read in the last 7 days (today included). */
export function last7(sessions: Session[]) {
  const from = startOfToday() - 6 * DAY;
  const recent = sessions.filter((s) => new Date(s.started_at).getTime() >= from);
  return {
    from,
    minutes: recent.reduce((a, s) => a + s.minutes, 0),
    pages: recent.reduce((a, s) => a + s.pages, 0),
    days: new Set(recent.map((s) => dayKey(s.started_at))),
  };
}

/**
 * 12 weeks of days, Monday first, oldest first, for the reading calendar.
 * Each day: minutes read, or null for days still to come this week.
 */
export function calendar(sessions: Session[]) {
  const today = startOfToday();
  const mins = new Map<string, number>();
  for (const s of sessions) mins.set(dayKey(s.started_at), (mins.get(dayKey(s.started_at)) ?? 0) + s.minutes);
  const mondayOffset = (new Date(today).getDay() + 6) % 7;
  const first = today - mondayOffset * DAY - 11 * 7 * DAY;
  return Array.from({ length: 84 }, (_, i) => {
    const t = first + i * DAY;
    return { t, minutes: t > today ? null : (mins.get(dayKey(t)) ?? 0) };
  });
}
