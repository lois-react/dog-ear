"use client";

import { useState } from "react";
import { FormError } from "./form";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { findCovers, readExport, type ImportRow } from "@/lib/import";

type Step = { kind: "pick" } | { kind: "ready"; app: string; rows: ImportRow[]; skipped: number } | { kind: "working"; text: string };

/** Bring your books in from Goodreads or StoryGraph. */
export function ImportSheet() {
  const { shelf, reload } = useShelf();
  const { closeSheet, toast } = useUi();
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    const parsed = readExport(await file.text());
    if (!parsed) return setError("That doesn't look like a Goodreads or StoryGraph export. Check you picked the .csv file.");
    // Leave out books you already have.
    const have = new Set((shelf ?? []).map((e) => `${e.book.title}|${e.book.author}`.toLowerCase()));
    const fresh = parsed.rows.filter((r) => !have.has(`${r.title}|${r.author}`.toLowerCase()));
    setStep({ kind: "ready", app: parsed.app, rows: fresh, skipped: parsed.rows.length - fresh.length });
  }

  async function run(rows: ImportRow[]) {
    setStep({ kind: "working", text: "Finding covers…" });
    await findCovers(rows, (n) => setStep({ kind: "working", text: `Finding covers… ${n} of ${rows.filter((r) => r.isbn).length}` }));
    let added = 0;
    for (let i = 0; i < rows.length; i += 200) {
      setStep({ kind: "working", text: `Adding books… ${Math.min(i + 200, rows.length)} of ${rows.length}` });
      const { data, error: e } = await supabaseBrowser().rpc("import_books", { p_rows: rows.slice(i, i + 200) });
      if (e) {
        setStep({ kind: "pick" });
        return setError("The import stopped part way. Try again: books already added won't be doubled.");
      }
      added += Number(data) || 0;
    }
    await reload();
    closeSheet();
    toast(`Added ${added} ${added === 1 ? "book" : "books"} to your shelf`);
  }

  const count = (rows: ImportRow[], s: ImportRow["status"]) => rows.filter((r) => r.status === s).length;

  return (
    <>
      <h3 className="text-xl">Import your books</h3>
      <div className="text-[13px] text-muted">From Goodreads or StoryGraph: your books, what you&apos;re reading, ratings and when you finished.</div>

      {step.kind === "pick" && (
        <>
          <div className="mt-4 rounded-2xl bg-soft px-4 py-3 text-[13px] leading-[1.5]">
            <b className="font-semibold">Goodreads:</b> My Books, then Import and export, then Export library. Download the file.
            <br />
            <b className="font-semibold">StoryGraph:</b> Manage account, then Export StoryGraph library. Download the file.
          </div>
          <label className="btn mt-5 block cursor-pointer text-center">
            Choose the export file
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <p className="mt-2 text-center text-xs text-muted">The file is read on your phone. Friends aren&apos;t notified about imported books.</p>
        </>
      )}

      {step.kind === "ready" && (
        <>
          <div className="mt-4 rounded-2xl border border-hair bg-card p-4 text-sm shadow-card">
            <b className="font-semibold">From {step.app}:</b> {step.rows.length} {step.rows.length === 1 ? "book" : "books"} to add
            <div className="mt-1 text-[13px] text-muted">
              {count(step.rows, "read")} finished, {count(step.rows, "reading")} reading, {count(step.rows, "want")} up next
              {count(step.rows, "dnf") ? `, ${count(step.rows, "dnf")} did not finish` : ""}
              {step.skipped ? `. ${step.skipped} already on your shelf.` : "."}
            </div>
          </div>
          <button type="button" className="btn mt-5" disabled={!step.rows.length} onClick={() => run(step.rows)}>
            Import {step.rows.length} {step.rows.length === 1 ? "book" : "books"}
          </button>
        </>
      )}

      {step.kind === "working" && <p className="py-8 text-center text-[13px] text-muted" role="status">{step.text}</p>}

      <FormError message={error} />
    </>
  );
}
