"use client";

import { createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Session } from "@/lib/stats";
import { useProfile } from "./profile-provider";

type Ctx = {
  /** Your sessions from the last 100 days. null while loading. */
  sessions: Session[] | null;
  log: (s: { book_id: string; minutes: number; pages: number; started_at: string }) => Promise<boolean>;
};

const StatsContext = createContext<Ctx | null>(null);

export function useStats() {
  const ctx = use(StatsContext);
  if (!ctx) throw new Error("useStats must be used inside StatsProvider");
  return ctx;
}

export function StatsProvider({ children }: { children: ReactNode }) {
  const supabase = supabaseBrowser();
  const { profile } = useProfile();
  const [sessions, setSessions] = useState<Session[] | null>(null);

  useEffect(() => {
    if (!profile) return;
    // The calendar covers 12 weeks; a little extra keeps long streaks right.
    const since = new Date(Date.now() - 100 * 24 * 3600e3).toISOString();
    supabase
      .from("sessions")
      .select("id, book_id, minutes, pages, started_at")
      .eq("user_id", profile.id)
      .gte("started_at", since)
      .order("started_at", { ascending: false })
      .then(({ data }) => setSessions((data as Session[]) ?? []));
  }, [supabase, profile]);

  const log = useCallback<Ctx["log"]>(
    async (s) => {
      const { data, error } = await supabase.from("sessions").insert(s).select("id, book_id, minutes, pages, started_at").single();
      if (error || !data) return false;
      setSessions((xs) => [data as Session, ...(xs ?? [])]);
      return true;
    },
    [supabase],
  );

  return <StatsContext value={{ sessions, log }}>{children}</StatsContext>;
}
