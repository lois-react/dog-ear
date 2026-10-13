"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadPdfjs } from "@/lib/ebooks";
import type { ReaderHandlers } from "./reader-bits";

const GAP = 12;

/** A PDF, scrolled top to bottom. Pages draw as they come near the screen. */
export function PdfView({ file, startPage, handlers }: { file: Blob; startPage?: number; handlers: ReaderHandlers }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.414); // height / width of the first page
  const [width, setWidth] = useState(0);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const setBox = useCallback((el: HTMLDivElement | null) => {
    box.current = el;
    setRoot(el);
  }, []);
  const h = useRef(handlers);
  useEffect(() => {
    h.current = handlers;
  });

  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    (async () => {
      const pdfjs = await loadPdfjs();
      loaded = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const first = await loaded.getPage(1);
      const vp = first.getViewport({ scale: 1 });
      if (cancelled) return;
      setRatio(vp.height / vp.width);
      setDoc(loaded);
    })();
    return () => {
      cancelled = true;
      loaded?.destroy();
    };
  }, [file]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth - 24));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pageH = width * ratio;

  // Jump to where you left off, once the layout is known.
  const jumped = useRef(false);
  useEffect(() => {
    if (!doc || !pageH || jumped.current || !box.current) return;
    jumped.current = true;
    box.current.scrollTop = Math.max(0, ((startPage ?? 1) - 1) * (pageH + GAP));
    h.current.onReady();
  }, [doc, pageH, startPage]);

  function onScroll() {
    const el = box.current;
    if (!el || !doc || !pageH) return;
    const page = Math.min(doc.numPages, Math.floor((el.scrollTop + el.clientHeight / 3) / (pageH + GAP)) + 1);
    h.current.onMove({
      page,
      pages: doc.numPages,
      share: page / doc.numPages,
      atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 4,
    });
  }

  return (
    <div
      ref={setBox}
      onScroll={onScroll}
      onClick={() => h.current.onToggleChrome()}
      className="h-full overflow-y-auto px-3 pt-16 pb-28"
      data-testid="pdf"
    >
      {doc &&
        width > 0 &&
        Array.from({ length: doc.numPages }, (_, i) => <PdfPage key={i} doc={doc} n={i + 1} width={width} height={pageH} root={root} />)}
    </div>
  );
}

function PdfPage({
  doc,
  n,
  width,
  height,
  root,
}: {
  doc: PDFDocumentProxy;
  n: number;
  width: number;
  height: number;
  root: HTMLElement | null;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root, rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    if (!near || !canvas.current) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      const page = await doc.getPage(n);
      if (cancelled || !canvas.current) return;
      const scale = (width / page.getViewport({ scale: 1 }).width) * Math.min(2, window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale });
      const c = canvas.current;
      c.width = vp.width;
      c.height = vp.height;
      task = page.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      await task.promise.catch(() => {});
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, doc, n, width]);

  return (
    <div ref={holder} className="mx-auto mb-3 overflow-hidden rounded-[6px] bg-white shadow-card" style={{ width, height }}>
      {near && <canvas ref={canvas} aria-label={`Page ${n}`} style={{ width, height }} />}
    </div>
  );
}
