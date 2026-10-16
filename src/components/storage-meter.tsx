"use client";

import { useEffect, useState } from "react";
import { Card, Section } from "@/components/bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { mb } from "@/lib/ebooks";

type Storage = { used: number; ebooks: number; files: number; people: number; limit: number; stop: number };

/**
 * Admin only: how much of Supabase's free 1 GB of file storage is used (book
 * covers, voice notes, photos and ebooks). At 90% new ebooks stop being saved
 * to accounts and stay on the device, so it never goes over the free plan.
 */
export function StorageMeter() {
  const [s, setS] = useState<Storage | null | "missing">(null);
  useEffect(() => {
    supabaseBrowser()
      .rpc("admin_storage")
      .then(({ data, error }) => setS(error ? "missing" : (data as Storage)));
  }, []);
  if (s === null) return null;
  return (
    <>
      <Section title="Free storage" note={s === "missing" ? undefined : `${Math.round((s.used / s.limit) * 100)}% used`} />
      <Card>
        {s === "missing" ? (
          <p className="text-sm text-muted">Shows once the ebook-files database step has been run.</p>
        ) : (
          <>
            <div className="relative h-2.5 overflow-hidden rounded-full bg-soft">
              <div
                className={`absolute inset-y-0 left-0 rounded-full ${s.used >= s.stop ? "bg-alert" : "bg-ink"}`}
                style={{ width: `${Math.min(100, (s.used / s.limit) * 100)}%` }}
              />
              <span className="absolute inset-y-0 w-0.5 bg-muted" style={{ left: `${(s.stop / s.limit) * 100}%` }} aria-hidden="true" />
            </div>
            <p className="mt-2.5 text-sm">
              {mb(s.used)} of {mb(s.limit)} used
            </p>
            <p className="mt-1 text-xs text-muted">
              Ebooks: {s.files} {s.files === 1 ? "file" : "files"} ({mb(s.ebooks)}) from {s.people} {s.people === 1 ? "person" : "people"}. The rest is
              covers, photos and voice notes.{" "}
              {s.used >= s.stop
                ? "The safety stop is on: new ebooks stay on people's devices until space is freed."
                : "At 90% (the line), new ebooks stay on people's devices so the free plan is never exceeded."}
            </p>
          </>
        )}
      </Card>
    </>
  );
}
