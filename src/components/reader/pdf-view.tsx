"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadPdfjs } from "@/lib/ebooks";
import type { MarkSpec, ReaderHandlers } from "./reader-bits";

const GAP = 12;

/**
 * Where a selection is in a PDF: "pdf:<page>:<first character>:<length>",
 * counted through the page's text. Stored in a note's cfi, like an EPUB CFI.
 */
export const pdfSpot = (page: number, start: number, length: number) => `pdf:${page}:${start}:${length}`;
function parseSpot(s: string) {
  const m = /^pdf:(\d+):(\d+):(\d+)$/.exec(s);
  return m ? { page: Number(m[1]), start: Number(m[2]), length: Number(m[3]) } : null;
}

/**
 * A PDF, scrolled top to bottom. Pages draw as they come near the screen, each
 * with pdf.js's invisible text layer on top so words can be selected (press and
 * hold) and your highlights drawn.
 */
export function PdfView({ file, startPage, handlers, marks = [] }: { file: Blob; startPage?: number; handlers: ReaderHandlers; marks?: MarkSpec[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.414); // height / width of the first page
  const [width, setWidth] = useState(0);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const selectedAt = useRef(0);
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

  // Selected words: watch the selection (and look twice a second, as iPhone
  // doesn't always say), then report the text and where it is on its page.
  useEffect(() => {
    let last = "";
    const check = () => {
      const sel = document.getSelection();
      const el = box.current;
      if (!sel || sel.isCollapsed || !sel.rangeCount || !el || !el.contains(sel.anchorNode)) {
        if (sel?.isCollapsed) last = "";
        return;
      }
      selectedAt.current = Date.now();
      const range = sel.getRangeAt(0);
      const layer = (range.startContainer.parentElement ?? null)?.closest<HTMLElement>("[data-text-page]");
      const text = sel.toString().replace(/\s+/g, " ").trim();
      if (!layer || !text) return;
      const page = Number(layer.dataset.textPage);
      // Characters before the selection on this page.
      const before = document.createRange();
      before.setStart(layer, 0);
      before.setEnd(range.startContainer, range.startOffset);
      const start = before.toString().length;
      const spot = pdfSpot(page, start, sel.toString().length);
      if (spot === last) return;
      last = spot;
      h.current.onSelect(text, () => document.getSelection()?.removeAllRanges(), spot);
    };
    let timer = 0;
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 300);
    };
    document.addEventListener("selectionchange", onChange);
    const poll = window.setInterval(() => document.visibilityState === "visible" && check(), 500);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      window.clearInterval(poll);
      window.clearTimeout(timer);
    };
  }, []);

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
      onClick={(e) => {
        // A tap on one of your highlights opens it.
        const mark = (e.target as HTMLElement).closest<HTMLElement>("[data-mark]");
        if (mark && h.current.onMarkTap) return h.current.onMarkTap(mark.dataset.mark!);
        // Finishing or clearing a selection isn't a tap for the controls.
        const sel = document.getSelection();
        if ((sel && !sel.isCollapsed) || Date.now() - selectedAt.current < 900) return;
        h.current.onToggleChrome();
      }}
      className="h-full overflow-y-auto px-3 pt-16 pb-28"
      data-testid="pdf"
    >
      {doc &&
        width > 0 &&
        Array.from({ length: doc.numPages }, (_, i) => (
          <PdfPage
            key={i}
            doc={doc}
            n={i + 1}
            width={width}
            height={pageH}
            root={root}
            marks={marks.filter((m) => parseSpot(m.cfi)?.page === i + 1)}
          />
        ))}
    </div>
  );
}

function PdfPage({
  doc,
  n,
  width,
  height,
  root,
  marks,
}: {
  doc: PDFDocumentProxy;
  n: number;
  width: number;
  height: number;
  root: HTMLElement | null;
  marks: MarkSpec[];
}) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textBox = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [textReady, setTextReady] = useState(0);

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
    let text: { cancel: () => void } | null = null;
    (async () => {
      const pdfjs = await loadPdfjs();
      const page = await doc.getPage(n);
      if (cancelled || !canvas.current) return;
      const cssScale = width / page.getViewport({ scale: 1 }).width;
      const vp = page.getViewport({ scale: cssScale * Math.min(2, window.devicePixelRatio || 1) });
      const c = canvas.current;
      c.width = vp.width;
      c.height = vp.height;
      task = page.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      await task.promise.catch(() => {});
      // The words, invisible, laid over the picture of the page.
      const tb = textBox.current;
      if (cancelled || !tb) return;
      tb.replaceChildren();
      tb.style.setProperty("--scale-factor", String(cssScale));
      const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: tb, viewport: page.getViewport({ scale: cssScale }) });
      text = layer;
      await layer.render().catch(() => {});
      if (!cancelled) setTextReady((x) => x + 1);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      text?.cancel();
    };
  }, [near, doc, n, width]);

  // Your highlights and underlines on this page, drawn exactly under the words
  // they cover (the words stay tappable to open the note).
  const [boxes, setBoxes] = useState<{ id: string; type: MarkSpec["type"]; colour: string; x: number; y: number; w: number; h: number }[]>([]);
  useEffect(() => {
    const tb = textBox.current;
    const page = holder.current;
    if (!tb || !page || !textReady) return;
    for (const el of tb.querySelectorAll<HTMLElement>("[data-mark]")) delete el.dataset.mark;
    // Measuring where words landed on the page needs the drawn text layer, so this runs after it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!marks.length) return setBoxes([]);
    // Every text node with where it starts, counting through the page's text.
    const nodes: { node: Text; from: number }[] = [];
    const walker = document.createTreeWalker(tb, NodeFilter.SHOW_TEXT);
    let pos = 0;
    for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
      nodes.push({ node: t, from: pos });
      pos += t.length;
    }
    const at = (offset: number) => {
      const hit = nodes.findLast((n) => n.from <= offset) ?? nodes[0];
      return { node: hit.node, offset: Math.min(hit.node.length, Math.max(0, offset - hit.from)) };
    };
    const origin = page.getBoundingClientRect();
    const out: typeof boxes = [];
    for (const m of marks) {
      const spot = parseSpot(m.cfi);
      if (!spot || !nodes.length) continue;
      const a = at(spot.start);
      const b = at(spot.start + spot.length);
      const range = document.createRange();
      range.setStart(a.node, a.offset);
      range.setEnd(b.node, b.offset);
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue;
        out.push({ id: m.id, type: m.type, colour: m.colour, x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
      }
      for (const n of nodes) {
        if (n.from < spot.start + spot.length && n.from + n.node.length > spot.start) (n.node.parentElement as HTMLElement).dataset.mark = m.id;
      }
    }
    setBoxes(out);
  }, [marks, textReady, width]);

  return (
    <div ref={holder} className="relative isolate mx-auto mb-3 overflow-hidden rounded-[6px] bg-white shadow-card" style={{ width, height }}>
      {near && <canvas ref={canvas} aria-label={`Page ${n}`} style={{ width, height }} />}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {boxes.map((b, i) => (
          <span
            key={i}
            className="absolute rounded-[2px]"
            style={
              b.type === "highlight"
                ? { left: b.x, top: b.y, width: b.w, height: b.h, background: `${b.colour}70`, mixBlendMode: "multiply" }
                : { left: b.x, top: b.y + b.h - 2, width: b.w, height: 2, background: b.colour }
            }
          />
        ))}
      </div>
      <div ref={textBox} className="pdf-text" data-text-page={n} />
    </div>
  );
}
