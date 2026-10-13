"use client";

import { useEffect, useRef } from "react";
import type { Book as EpubBook, Rendition, Contents } from "epubjs";
import { readerTheme, type ReaderHandlers } from "./reader-bits";

/**
 * An EPUB, one screen at a time. Swipe or tap the left and right edges to
 * turn the page, tap the middle for the controls, and select text to save a
 * quote.
 */
export function EpubView({
  file,
  startCfi,
  savedLocations,
  fontSize,
  handlers,
}: {
  file: Blob;
  startCfi?: string;
  savedLocations?: string;
  fontSize: number;
  handlers: ReaderHandlers;
}) {
  const el = useRef<HTMLDivElement>(null);
  const rendition = useRef<Rendition | null>(null);
  const h = useRef(handlers);
  useEffect(() => {
    h.current = handlers;
  });

  useEffect(() => {
    let book: EpubBook | null = null;
    let cancelled = false;
    let mapped = false; // percentages are only right once the page map is complete
    let measuring: Promise<unknown> = Promise.resolve();
    (async () => {
      const ePub = (await import("epubjs")).default;
      book = ePub(await file.arrayBuffer());
      if (cancelled || !el.current) return;
      const r = book.renderTo(el.current, {
        width: "100%",
        height: "100%",
        flow: "paginated",
        // Two pages side by side on a wide screen (iPad, computer), one on a phone.
        spread: "auto",
        minSpreadWidth: 900,
        allowScriptedContent: false,
      });
      rendition.current = r;
      h.current.onControls?.({ next: () => r.next(), prev: () => r.prev() });

      // Poppins and the app's colours inside the book's page.
      r.hooks.content.register((c: Contents) => {
        const style = c.document.createElement("style");
        style.textContent = [400, 600, 700]
          .map(
            (w) => `@font-face{font-family:Poppins;font-weight:${w};src:url(${location.origin}/reader/poppins-${w}.woff2) format("woff2")}`,
          )
          .join("");
        c.document.head.appendChild(style);
      });
      const t = readerTheme();
      r.themes.default({
        body: {
          "font-family": "Poppins, sans-serif !important",
          color: `${t.ink} !important`,
          background: `${t.page} !important`,
          "line-height": "1.7 !important",
        },
        "p, li, span, div": { "font-family": "Poppins, sans-serif !important", color: `${t.ink} !important` },
        a: { color: `${t.ink} !important` },
        "::selection": { background: t.hl },
      });
      r.themes.fontSize(`${fontSize}%`);

      // Turning pages: swipe, or tap an edge. Tapping the middle shows the controls.
      let sx = 0;
      let sy = 0;
      r.on("touchstart", (e: TouchEvent) => {
        sx = e.changedTouches[0].screenX;
        sy = e.changedTouches[0].screenY;
      });
      r.on("touchend", (e: TouchEvent) => {
        const dx = e.changedTouches[0].screenX - sx;
        const dy = e.changedTouches[0].screenY - sy;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
          if (dx < 0) r.next();
          else r.prev();
        }
      });
      r.on("click", (e: MouseEvent) => {
        const sel = (e.view as Window | null)?.getSelection?.();
        if (sel && !sel.isCollapsed) return;
        const x = e.screenX - window.screenX;
        const w = window.innerWidth;
        if (x < w * 0.25) r.prev();
        else if (x > w * 0.75) r.next();
        else h.current.onToggleChrome();
      });
      r.on("keyup", (e: KeyboardEvent) => {
        if (e.key === "ArrowRight") r.next();
        if (e.key === "ArrowLeft") r.prev();
      });

      r.on("selected", async (cfiRange: string, contents: Contents) => {
        const range = await book!.getRange(cfiRange);
        const text = range?.toString().replace(/\s+/g, " ").trim();
        if (text) h.current.onSelect(text, () => contents.window.getSelection()?.removeAllRanges());
      });

      r.on("relocated", (loc: { start: { cfi: string; percentage: number }; atEnd: boolean }) => {
        const pct = mapped ? book!.locations.percentageFromCfi(loc.start.cfi) : null;
        h.current.onMove({ cfi: loc.start.cfi, share: pct, atEnd: loc.atEnd });
      });

      measuring = r.display(startCfi || undefined);
      await measuring;
      if (cancelled) return;
      h.current.onReady();

      // A page map makes percentages exact. Work it out once, then reuse it.
      if (savedLocations) book.locations.load(savedLocations);
      else {
        measuring = book.locations.generate(1200);
        await measuring;
        if (!cancelled) h.current.onLocations(book.locations.save());
      }
      mapped = true;
      if (!cancelled) {
        const cur = r.currentLocation() as unknown as { start?: { cfi: string } };
        if (cur?.start?.cfi) h.current.onMove({ cfi: cur.start.cfi, share: book.locations.percentageFromCfi(cur.start.cfi), atEnd: false });
      }
    })();
    return () => {
      cancelled = true;
      rendition.current = null;
      // Closing while the book is still opening or being measured: let that
      // finish first, or the library trips over its own half-cleared parts.
      const b = book;
      if (b)
        b.opened
          .then(() => measuring)
          .then(() => b.destroy())
          .catch(() => {});
    };
    // Only reload when the file changes; size changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  useEffect(() => {
    rendition.current?.themes.fontSize(`${fontSize}%`);
  }, [fontSize]);

  // Arrow keys on a computer, before the book has been tapped.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") rendition.current?.next();
      if (e.key === "ArrowLeft") rendition.current?.prev();
    };
    window.addEventListener("keyup", onKey);
    return () => window.removeEventListener("keyup", onKey);
  }, []);

  return <div ref={el} className="h-full w-full" data-testid="epub" />;
}
