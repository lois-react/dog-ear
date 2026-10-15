"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState } from "react";
import { useUi } from "./ui";
import { quoteCard } from "@/lib/cards";
import type { Note } from "@/lib/notes";
import { APP_SLUG } from "@/config/app";

/** Preview a 9:16 card, then share it or save it (prototype shareSheet). */
export function ShareSheet({ title, filename, make }: { title: string; filename: string; make: () => Promise<HTMLCanvasElement> }) {
  const { toast } = useUi();
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    make()
      .then((c) => new Promise<Blob | null>((r) => c.toBlob(r, "image/png")))
      .then((blob) => {
        if (!live) return;
        if (!blob) return setFailed(true);
        setFile(new File([blob], filename, { type: "image/png" }));
        setUrl(URL.createObjectURL(blob));
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [make, filename]);

  const canShare = !!file && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch {
      // Closed the share sheet: nothing to do.
    }
  }

  function save() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    toast("Image saved");
  }

  return (
    <>
      <h3 className="text-xl">{title}</h3>
      <div className="text-[13px] text-muted">Sized for Instagram stories</div>
      <div className="mt-3.5 flex justify-center">
        {url ? (
          <img src={url} alt={title} className="w-[62%] rounded-[18px] shadow-[0_20px_40px_-20px_rgba(0,0,0,.6)]" />
        ) : (
          <p className="py-10 text-[13px] text-muted">{failed ? "Couldn't make the card. Try again." : "Making your card…"}</p>
        )}
      </div>
      {url && (
        <div className="mt-5 grid gap-2.5">
          {canShare && (
            <button type="button" className="btn mt-0" onClick={share}>
              Share
            </button>
          )}
          <button
            type="button"
            onClick={save}
            className={canShare ? "w-full rounded-2xl border border-hair bg-card p-[15px] text-[15px] font-semibold shadow-card" : "btn mt-0"}
          >
            Save image
          </button>
          <p className="text-center text-xs text-muted">Or press and hold the image to save it.</p>
        </div>
      )}
    </>
  );
}

/** Opens the share sheet for a quote. */
export function useShareQuote() {
  const { openSheet } = useUi();
  return useCallback(
    (note: Note, book?: { title: string; author: string; cover_url: string | null }) => {
      const title = book?.title ?? note.book_title ?? "";
      const author = book?.author ?? note.book_author ?? "";
      const cover = book?.cover_url ?? note.book_cover ?? null;
      openSheet(
        <ShareSheet
          title="Share this line"
          filename={`${APP_SLUG}-quote.png`}
          make={() => quoteCard({ quote: note.quote ?? "", title, author, cover })}
        />,
      );
    },
    [openSheet],
  );
}
