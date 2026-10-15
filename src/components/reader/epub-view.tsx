"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Book as EpubBook, Rendition, Contents, NavItem } from "epubjs";
import { MARGINS, NOTE_MARGIN, THEMES, bookCss, type ReaderPrefs } from "@/lib/reader-prefs";
import { curl, toPath, toPoints, type Pt, type Rect } from "./curl-geometry";
import { playPageTurn } from "@/lib/page-sound";
import type { MarkSpec, ReaderApi, ReaderHandlers, SearchHit, TocItem } from "./reader-bits";

type Dir = "next" | "prev";
type Loc = {
  start: { cfi: string; href: string; displayed: { page: number; total: number } };
  end: { cfi: string; href: string; displayed: { page: number; total: number } };
  atStart?: boolean;
  atEnd?: boolean;
};

const SPREAD_WIDTH = 900; // two pages side by side from this width (iPad in landscape)
const TOP = 56; // room for the controls above and below the page
const BOTTOM = 64;
const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * An EPUB that reads like a real book. Three ways to turn pages:
 * - Curl: hold the right (or left) edge and the paper folds over with your
 *   finger or Apple Pencil, showing the next page underneath. Tap an edge to
 *   turn with the same animation.
 * - Slide: the page slides across, following your finger.
 * - Scroll: one long column, top to bottom.
 * Tap the middle for the controls; select text to annotate it.
 * `marks` are your highlights and underlines; `children` sit over the page
 * (margin notes, Pencil ink) and turn with it.
 */
export function EpubView({
  file,
  startCfi,
  savedLocations,
  prefs,
  handlers,
  marks = [],
  penMode = false,
  children,
}: {
  file: Blob;
  startCfi?: string;
  savedLocations?: string;
  prefs: ReaderPrefs;
  handlers: ReaderHandlers;
  marks?: MarkSpec[];
  penMode?: boolean;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const topLayer = useRef<HTMLDivElement>(null);
  const topTarget = useRef<HTMLDivElement>(null);
  const underLayer = useRef<HTMLDivElement>(null);
  const underTarget = useRef<HTMLDivElement>(null);
  const flapSvg = useRef<SVGSVGElement>(null);
  const flapPoly = useRef<SVGPolygonElement>(null);
  const flapGrad = useRef<SVGLinearGradientElement>(null);
  const shadePoly = useRef<SVGPolygonElement>(null);
  const shadeGrad = useRef<SVGLinearGradientElement>(null);

  const h = useRef(handlers);
  const p = useRef(prefs);
  useEffect(() => {
    h.current = handlers;
    p.current = prefs;
  });

  // Everything the page-turning needs, outside React so it can run every frame.
  const st = useRef({
    book: null as EpubBook | null,
    a: null as Rendition | null, // the page you see
    b: null as Rendition | null, // the page underneath (next or previous), for curl and slide
    loc: null as Loc | null,
    cfi: startCfi ?? "",
    mapped: false,
    measuring: Promise.resolve() as Promise<unknown>,
    toc: [] as TocItem[],
    neighbour: { key: "", ready: Promise.resolve() as Promise<unknown>, ok: false },
    busy: false,
    drag: null as null | {
      dir: Dir;
      id: number;
      x0: number;
      y0: number;
      t0: number;
      corner: Pt;
      finger: Pt;
      moved: boolean;
      last: { x: number; t: number };
      /** False at the first or last page (or mid-turn): a tap can still open a note. */
      canTurn: boolean;
    },
    frame: 0,
    selectedAt: 0, // when text was last selected (a tap right after is clearing it, not turning)
    compare: null as null | ((a: string, b: string) => number),
    lastSelection: "" as string | undefined,
  });

  const mode = prefs.turn === "scroll" ? "scroll" : "pages";
  // Bumped each time the book is laid out afresh, so marks get drawn again.
  const [gen, setGen] = useState(0);

  /* ---------- Opening the book (once per file) ---------- */
  useEffect(() => {
    const s = st.current;
    let cancelled = false;
    (async () => {
      const mod = await import("epubjs");
      const ePub = mod.default;
      const cfi = new mod.EpubCFI();
      s.compare = (a: string, b: string) => cfi.compare(a, b);
      const book = ePub(await file.arrayBuffer());
      if (cancelled) return book.destroy();
      s.book = book;
      await book.ready;
      if (cancelled) return;
      const flat: TocItem[] = [];
      const walk = (items: NavItem[], depth: number) =>
        items.forEach((i) => {
          flat.push({ label: i.label.trim(), href: i.href, depth });
          if (i.subitems?.length) walk(i.subitems, depth + 1);
        });
      walk(book.navigation?.toc ?? [], 0);
      s.toc = flat;
      window.dispatchEvent(new Event("pc-book-open"));
    })();
    return () => {
      cancelled = true;
      const b = s.book;
      s.book = null;
      if (b)
        b.ready
          .then(() => s.measuring)
          .then(() => b.destroy())
          .catch(() => {});
    };
  }, [file]);

  /* ---------- Showing it: a rendition per layer, rebuilt when the turn style changes between pages and scroll ---------- */
  useEffect(() => {
    const s = st.current;
    let cancelled = false;
    let made: Rendition[] = [];

    function styleRendition(r: Rendition) {
      r.hooks.content.register((c: Contents) => {
        // Watch the selection ourselves: iPhone doesn't always announce it.
        let timer = 0;
        c.document.addEventListener("selectionchange", () => {
          if (r !== s.a) return;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => checkSelection(c), 300);
        });
        const link = c.document.createElement("link");
        link.rel = "stylesheet";
        link.href = `${location.origin}/reader/fonts.css`;
        c.document.head.appendChild(link);
        // Sideways finger movement is for turning pages, not scrolling the page.
        const touch = c.document.createElement("style");
        touch.textContent = "html,body{touch-action:pan-y pinch-zoom}";
        c.document.head.appendChild(touch);
      });
      r.themes.default(bookCss(p.current) as never);
      r.themes.fontSize(`${p.current.size}%`);
    }

    function make(el: HTMLElement): Rendition {
      const r = s.book!.renderTo(el, {
        width: "100%",
        height: "100%",
        allowScriptedContent: false,
        ...(mode === "scroll"
          ? { manager: "continuous", flow: "scrolled", spread: "none" }
          : { flow: "paginated", spread: "auto", minSpreadWidth: SPREAD_WIDTH }),
      });
      styleRendition(r);
      made.push(r);
      return r;
    }

    async function start() {
      if (!s.book || !topTarget.current) return;
      const a = make(topTarget.current);
      s.a = a;
      s.neighbour = { key: "", ready: Promise.resolve(), ok: false };
      if (mode === "pages" && underTarget.current) s.b = make(underTarget.current);

      h.current.onControls?.(api);

      // Swipes and taps that land on the words themselves (the edges have their own areas).
      let sx = 0;
      let sy = 0;
      let st0 = 0;
      let touchMs = 0; // how long the last touch was held
      const selecting = (w: Window | null | undefined) => {
        const sel = w?.getSelection?.();
        return !!sel && !sel.isCollapsed;
      };
      a.on("touchstart", (e: TouchEvent) => {
        sx = e.changedTouches[0].clientX;
        sy = e.changedTouches[0].clientY;
        st0 = Date.now();
      });
      a.on("touchend", (e: TouchEvent) => {
        touchMs = Date.now() - st0;
        if (mode === "scroll" || e.touches.length) return;
        // Selecting text (or dragging its handles) never turns the page.
        if (selecting((e.target as Node | null)?.ownerDocument?.defaultView)) return;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2 && touchMs < 500) turn(dx < 0 ? "next" : "prev");
      });
      a.on("click", (e: MouseEvent) => {
        if (selecting(e.view as Window | null)) return;
        // Just had text selected: this tap clears it, nothing else.
        if (Date.now() - s.selectedAt < 900) {
          s.lastSelection = "";
          return;
        }
        // A long press is for selecting words, never a tap.
        if (touchMs > 450 && Date.now() - st0 < 2000) return;
        const fr = ((e.view as Window | null)?.frameElement as HTMLElement | null)?.getBoundingClientRect();
        if (!fr) return h.current.onToggleChrome();
        const x = fr.left + e.clientX;
        // A tap on one of your highlights or margin notes opens it.
        if (tapThrough(x, fr.top + e.clientY)) return;
        // A quick tap near the sides turns the page; the middle shows the controls.
        const b = box.current?.getBoundingClientRect();
        const rel = b ? (x - b.left) / b.width : 0.5;
        if (mode === "pages" && rel < 0.15) turn("prev");
        else if (mode === "pages" && rel > 0.85) turn("next");
        else h.current.onToggleChrome();
      });
      a.on("keyup", onKey);
      a.on("relocated", (loc: Loc) => {
        s.loc = loc;
        s.cfi = loc.start.cfi;
        report();
        h.current.onView?.();
        if (mode === "pages") setTimeout(() => prepare("next"), 120);
      });

      a.on("resized", () => h.current.onView?.());
      s.measuring = a.display(s.cfi || undefined);
      await s.measuring;
      if (cancelled) return;
      setGen((g) => g + 1);
      h.current.onReady();

      // A page map makes percentages exact. Work it out once, then reuse it.
      if (!s.mapped) {
        const book = s.book;
        if (savedLocations) book.locations.load(savedLocations);
        else {
          s.measuring = book.locations.generate(1200);
          await s.measuring;
          if (cancelled || !s.book) return;
          h.current.onLocations(book.locations.save());
        }
        s.mapped = true;
        report();
      }
    }

    const onOpen = () => start();
    if (s.book?.isOpen) start();
    else window.addEventListener("pc-book-open", onOpen, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("pc-book-open", onOpen);
      made.forEach((r) => {
        try {
          r.destroy();
        } catch {}
      });
      made = [];
      s.a = null;
      s.b = null;
    };
    // Rebuilt only when switching between pages and scroll; other settings apply below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, mode]);

  /** Reports newly selected text (and where it is) to the reader screen. */
  function checkSelection(c: Contents) {
    const s = st.current;
    const sel = c.window?.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      s.lastSelection = ""; // cleared: the same words can be picked again
      return;
    }
    s.selectedAt = Date.now();
    const text = sel.toString().replace(/\s+/g, " ").trim();
    if (!text) return;
    let cfi: string | undefined;
    try {
      cfi = c.cfiFromRange(sel.getRangeAt(0));
    } catch {}
    const id = cfi ?? text;
    if (id === s.lastSelection) return;
    s.lastSelection = id;
    h.current.onSelect(text, () => c.window.getSelection()?.removeAllRanges(), cfi);
  }

  // iPhone doesn't always tell the page when text is selected inside the
  // book, so look twice a second while the book is open.
  useEffect(() => {
    const t = setInterval(() => {
      const a = st.current.a;
      if (!a || document.visibilityState !== "visible") return;
      for (const c of a.getContents() as unknown as Contents[]) checkSelection(c);
    }, 500);
    return () => clearInterval(t);
  }, []);

  /* ---------- Settings that apply without reopening the book ---------- */
  const typography = `${prefs.theme}|${prefs.font}|${prefs.spacing}|${prefs.size}|${prefs.margins}|${prefs.marginNotes}`;
  useEffect(() => {
    const s = st.current;
    const rs = [s.a, s.b].filter(Boolean) as Rendition[];
    if (!rs.length) return;
    rs.forEach((r) => {
      r.themes.default(bookCss(p.current) as never);
      r.themes.fontSize(`${p.current.size}%`);
    });
    // Text reflows; settle, then keep your place.
    const t = setTimeout(() => {
      rs.forEach((r) => {
        try {
          (r as unknown as { resize: () => void }).resize();
        } catch {}
      });
      s.neighbour.key = "";
      if (s.cfi) s.a?.display(s.cfi).then(() => h.current.onView?.());
    }, 250);
    return () => clearTimeout(t);
  }, [typography]);

  /* ---------- Your highlights and underlines ---------- */
  const dark = THEMES[prefs.theme].dark;
  useEffect(() => {
    const s = st.current;
    const rs = [s.a, s.b].filter(Boolean) as Rendition[];
    for (const r of rs)
      for (const m of marks) {
        // Underlines draw their own black lines, so their colour comes from CSS (globals.css, .pc-underline).
        const styles =
          m.type === "highlight"
            ? { fill: m.colour, "fill-opacity": dark ? "0.42" : "0.5", style: `mix-blend-mode:${dark ? "screen" : "multiply"}` }
            : { style: `--mark:${m.colour}` };
        try {
          // Taps are matched to marks by tapThrough(), so the edges and the page behave the same.
          r.annotations[m.type](m.cfi, { id: m.id }, () => {}, `pc-${m.type}`, styles);
        } catch {}
      }
    return () => {
      for (const r of rs)
        for (const m of marks)
          try {
            r.annotations.remove(m.cfi, m.type);
          } catch {}
    };
  }, [marks, gen, dark]);

  /* ---------- Where you are ---------- */
  function report() {
    const s = st.current;
    const loc = s.loc;
    if (!loc || !s.book) return;
    const share = s.mapped ? s.book.locations.percentageFromCfi(loc.start.cfi) : null;
    const left = loc.end.displayed ? Math.max(0, loc.end.displayed.total - loc.end.displayed.page) : null;
    h.current.onMove({ cfi: loc.start.cfi, share, atEnd: !!loc.atEnd, pagesLeft: left, chapter: chapterOf(loc.start.href) });
  }

  function chapterOf(href: string) {
    const toc = st.current.toc;
    const file = href.split("#")[0];
    const hit = toc.find((t) => t.href.split("#")[0] === file);
    if (hit) return hit.label;
    // Not in the contents: the last chapter that comes before it.
    const spine = (st.current.book?.spine as unknown as { spineItems?: { href: string }[] })?.spineItems ?? [];
    const at = spine.findIndex((i) => i.href === file);
    for (let i = at - 1; i >= 0; i--) {
      const prev = toc.find((t) => t.href.split("#")[0] === spine[i].href);
      if (prev) return prev.label;
    }
    return null;
  }

  /* ---------- The page underneath ---------- */
  function prepare(dir: Dir) {
    const s = st.current;
    const b = s.b;
    if (!b || !s.cfi) return Promise.resolve(false);
    const key = `${s.cfi}|${dir}`;
    if (s.neighbour.key === key) return s.neighbour.ready.then(() => s.neighbour.ok);
    s.neighbour = { key, ok: false, ready: Promise.resolve() };
    s.neighbour.ready = b
      .display(s.cfi)
      .then(() => (dir === "next" ? b.next() : b.prev()))
      .then(() => {
        if (s.neighbour.key === key) s.neighbour.ok = true;
      })
      .catch(() => {});
    return s.neighbour.ready.then(() => s.neighbour.ok);
  }

  /* ---------- Geometry of the page(s) on screen ---------- */
  function pages(): { all: Rect; spread: boolean; mid: number } {
    const r = box.current!.getBoundingClientRect();
    const spread = r.width >= SPREAD_WIDTH && mode === "pages";
    return { all: { x0: 0, y0: 0, x1: r.width, y1: r.height }, spread, mid: r.width / 2 };
  }

  function turningPage(dir: Dir): Rect {
    const { all, spread, mid } = pages();
    if (!spread) return all;
    return dir === "next" ? { ...all, x0: mid } : { ...all, x1: mid };
  }

  /* ---------- Drawing a frame of the curl or slide ---------- */
  function draw(dir: Dir, finger: Pt | null, corner: Pt | null) {
    const s = st.current;
    const top = topLayer.current;
    const under = underLayer.current;
    if (!top || !under) return;
    const style = p.current.turn;
    if (!finger || !corner) {
      top.style.clipPath = "";
      top.style.transform = "";
      under.style.transform = "";
      under.style.visibility = "hidden";
      flapSvg.current?.setAttribute("visibility", "hidden");
      return;
    }
    under.style.visibility = s.neighbour.ok ? "visible" : "hidden";
    if (style === "slide") {
      const w = pages().all.x1;
      const dx = finger.x - corner.x;
      top.style.transform = `translate3d(${dx}px,0,0)`;
      under.style.transform = `translate3d(${dx + (dir === "next" ? w : -w)}px,0,0)`;
      return;
    }
    const page = turningPage(dir);
    const c = curl(page, corner, finger);
    if (!c) return draw(dir, null, null);
    const { all, spread, mid } = pages();
    const rest = spread ? (dir === "next" ? { ...all, x1: mid } : { ...all, x0: mid }) : null;
    const restPath = rest ? `M${rest.x0} ${rest.y0}H${rest.x1}V${rest.y1}H${rest.x0}Z` : "";
    // An empty path would mean "no clipping", so a fully turned page clips to nothing.
    top.style.clipPath = `path('${restPath}${toPath(c.keep) || "M0 0Z"}')`;
    const svg = flapSvg.current!;
    svg.setAttribute("visibility", "visible");
    flapPoly.current!.setAttribute("points", toPoints(c.flap));
    // The back of the paper: darker in the fold, lighter where it catches the light.
    const reach = Math.max(40, c.travel / 2);
    const g = flapGrad.current!;
    g.setAttribute("x1", String(c.mid.x));
    g.setAttribute("y1", String(c.mid.y));
    g.setAttribute("x2", String(c.mid.x + c.normal.x * reach));
    g.setAttribute("y2", String(c.mid.y + c.normal.y * reach));
    // A soft shadow cast on the page underneath, along the fold.
    const sh = shadeGrad.current!;
    const depth = Math.min(46, 10 + c.travel / 8);
    sh.setAttribute("x1", String(c.mid.x));
    sh.setAttribute("y1", String(c.mid.y));
    sh.setAttribute("x2", String(c.mid.x - c.normal.x * depth));
    sh.setAttribute("y2", String(c.mid.y - c.normal.y * depth));
    shadePoly.current!.setAttribute("points", toPoints(lifted(page, c)));
  }

  // The part of the page that has lifted away (where the shadow falls).
  function lifted(page: Rect, c: NonNullable<ReturnType<typeof curl>>): Pt[] {
    return c.flap.map((q) => {
      const s = (q.x - c.mid.x) * c.normal.x + (q.y - c.mid.y) * c.normal.y;
      return { x: q.x - 2 * s * c.normal.x, y: q.y - 2 * s * c.normal.y };
    });
  }

  function cornerFor(dir: Dir, y: number): Pt {
    const page = turningPage(dir);
    // Holding near the top or bottom lifts that corner; the middle lifts the edge.
    const h0 = page.y1 - page.y0;
    const cy = y < page.y0 + h0 * 0.2 ? page.y0 : y > page.y1 - h0 * 0.2 ? page.y1 : y;
    return { x: dir === "next" ? page.x1 : page.x0, y: cy };
  }

  // Where the finger ends up when the page has turned all the way over.
  function endFor(dir: Dir, corner: Pt): Pt {
    const page = turningPage(dir);
    if (p.current.turn === "slide") {
      const w = pages().all.x1;
      return { x: corner.x + (dir === "next" ? -w : w), y: corner.y };
    }
    const w = page.x1 - page.x0;
    return { x: dir === "next" ? page.x1 - 2 * w : page.x0 + 2 * w, y: corner.y };
  }

  function animate(dir: Dir, from: Pt, to: Pt, corner: Pt, ms: number): Promise<void> {
    const s = st.current;
    return new Promise((resolve) => {
      if (reducedMotion()) return resolve();
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        const k = ease(t);
        // A little lift in the middle of the turn, like real paper.
        const arc = p.current.turn === "curl" ? Math.sin(Math.PI * k) * -24 * (corner.y > pages().all.y1 / 2 ? 1 : -1) : 0;
        draw(dir, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k + arc }, corner);
        if (t < 1) s.frame = requestAnimationFrame(step);
        else resolve();
      };
      s.frame = requestAnimationFrame(step);
    });
  }

  async function commit(dir: Dir) {
    const s = st.current;
    const a = s.a;
    if (!a) return;
    if (p.current.sounds) playPageTurn();
    await (dir === "next" ? a.next() : a.prev());
    // Let the new page paint before uncovering it.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    draw(dir, null, null);
  }

  function blocked(dir: Dir) {
    const loc = st.current.loc;
    return dir === "next" ? !!loc?.atEnd : !!loc?.atStart;
  }

  /** Turns a page with the chosen animation (taps, keys, buttons, quick swipes). */
  async function turn(dir: Dir) {
    const s = st.current;
    const a = s.a;
    if (!a || s.busy) return;
    if (mode === "scroll" || reducedMotion() || blocked(dir)) {
      if (p.current.sounds && mode !== "scroll" && !blocked(dir)) playPageTurn();
      if (dir === "next") a.next();
      else a.prev();
      return;
    }
    s.busy = true;
    try {
      const ok = await prepare(dir);
      if (!ok) {
        await (dir === "next" ? a.next() : a.prev());
        return;
      }
      const { all } = pages();
      const corner = cornerFor(dir, all.y1 * 0.92);
      const start = { x: corner.x + (dir === "next" ? -6 : 6), y: corner.y - 4 };
      await animate(dir, start, endFor(dir, corner), corner, p.current.turn === "curl" ? 520 : 320);
      await commit(dir);
    } finally {
      s.busy = false;
    }
  }

  /* ---------- Holding an edge: the page follows your finger or Pencil ---------- */
  function onDown(e: React.PointerEvent, dir: Dir) {
    const s = st.current;
    if (mode === "scroll") return;
    const canTurn = !s.busy && !blocked(dir);
    const r = box.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    s.drag = {
      dir,
      id: e.pointerId,
      x0: x,
      y0: y,
      t0: performance.now(),
      corner: cornerFor(dir, y),
      finger: { x, y },
      moved: false,
      last: { x, t: performance.now() },
      canTurn,
    };
    if (canTurn) prepare(dir);
  }

  function onMove(e: React.PointerEvent) {
    const s = st.current;
    const d = s.drag;
    if (!d || e.pointerId !== d.id || !d.canTurn) return;
    const r = box.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 8) return;
    if (!d.moved) {
      d.moved = true;
      s.busy = true;
    }
    d.last = { x: d.finger.x, t: performance.now() };
    // The finger may start a little in from the edge; the paper still starts at the edge.
    d.finger = { x: d.corner.x + (x - d.x0), y: d.corner.y + (y - d.y0) };
    cancelAnimationFrame(s.frame);
    s.frame = requestAnimationFrame(() => draw(d.dir, d.finger, d.corner));
  }

  async function onUp(e: React.PointerEvent) {
    const s = st.current;
    const d = s.drag;
    if (!d || e.pointerId !== d.id) return;
    s.drag = null;
    if (!d.moved) {
      // A tap: on a note in the margin or a highlight near the edge, open that; otherwise turn.
      // Holding still for a while isn't a tap, so it doesn't turn the page.
      if (tapThrough(e.clientX, e.clientY) || !d.canTurn || performance.now() - d.t0 > 450) return;
      if (Date.now() - s.selectedAt < 900) return; // clearing a selection, not turning
      return void turn(d.dir);
    }
    const page = turningPage(d.dir);
    const w = p.current.turn === "slide" ? pages().all.x1 : page.x1 - page.x0;
    const pulled = d.dir === "next" ? d.corner.x - d.finger.x : d.finger.x - d.corner.x;
    const speed = (d.finger.x - d.last.x) / Math.max(1, performance.now() - d.last.t); // px per ms
    const flick = d.dir === "next" ? speed < -0.35 : speed > 0.35;
    const go = (pulled > w * 0.3 || flick) && (await prepare(d.dir));
    try {
      if (go) {
        await animate(d.dir, d.finger, endFor(d.dir, d.corner), d.corner, 260);
        await commit(d.dir);
      } else {
        await animate(d.dir, d.finger, { x: d.corner.x, y: d.corner.y }, d.corner, 220);
        draw(d.dir, null, null);
      }
    } finally {
      s.busy = false;
    }
  }

  // Taps in the page's own margins (outside the words): quick ones turn the page.
  const marginTap = useRef<{ x: number; y: number; t: number } | null>(null);
  function onMarginDown(e: React.PointerEvent) {
    marginTap.current = e.target === topLayer.current ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }
  function onMarginUp(e: React.PointerEvent) {
    const m = marginTap.current;
    marginTap.current = null;
    if (!m || e.target !== topLayer.current || penMode) return;
    if (performance.now() - m.t > 450 || Math.hypot(e.clientX - m.x, e.clientY - m.y) > 10) return;
    if (Date.now() - st.current.selectedAt < 900) return; // clearing a selection, not turning
    if (tapThrough(e.clientX, e.clientY)) return;
    const b = box.current!.getBoundingClientRect();
    const rel = (e.clientX - b.left) / b.width;
    if (mode === "pages" && rel < 0.15) turn("prev");
    else if (mode === "pages" && rel > 0.85) turn("next");
    else h.current.onToggleChrome();
  }

  /** Opens whatever of yours is under a tap (a margin note, a highlight). True if something was there. */
  function tapThrough(x: number, y: number) {
    const top = topLayer.current;
    if (!top) return false;
    const inside = (r: DOMRect) => x >= r.left && x <= r.right && y >= r.top - 3 && y <= r.bottom + 3;
    for (const b of top.querySelectorAll<HTMLButtonElement>("button"))
      if (inside(b.getBoundingClientRect())) {
        b.click();
        return true;
      }
    for (const g of top.querySelectorAll<SVGGElement>("g[data-id]"))
      if ([...g.querySelectorAll("rect")].some((r) => inside(r.getBoundingClientRect()))) {
        h.current.onMarkTap?.(g.dataset.id!);
        return true;
      }
    return false;
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowRight") turn("next");
    if (e.key === "ArrowLeft") turn("prev");
  }
  useEffect(() => {
    window.addEventListener("keyup", onKey);
    return () => window.removeEventListener("keyup", onKey);
  });

  /* ---------- What the reader screen can ask for ---------- */
  const api: ReaderApi = {
    next: () => turn("next"),
    prev: () => turn("prev"),
    goTo: async (target: string) => {
      const s = st.current;
      await s.a?.display(target);
    },
    toc: () => st.current.toc,
    search: async (q: string) => {
      const book = st.current.book;
      if (!book || q.trim().length < 2) return [];
      const items = (book.spine as unknown as { spineItems: SpineItem[] }).spineItems;
      const hits: SearchHit[] = [];
      for (const item of items) {
        try {
          await item.load(book.load.bind(book));
          for (const f of item.find(q.trim())) hits.push({ cfi: f.cfi, excerpt: f.excerpt.trim(), chapter: chapterOf(item.href) });
          item.unload();
        } catch {}
        if (hits.length >= 200) break;
      }
      return hits;
    },
    rect: (cfi: string) => {
      const a = st.current.a;
      const b = box.current?.getBoundingClientRect();
      if (!a || !b) return null;
      let range: Range | null = null;
      try {
        range = (a as unknown as { getRange: (c: string) => Range | null }).getRange(cfi);
      } catch {}
      const doc = range?.startContainer.ownerDocument;
      const frame = (doc?.defaultView?.frameElement as HTMLElement | null)?.getBoundingClientRect();
      if (!range || !frame) return null;
      const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
      const x = frame.left + r.left - b.left;
      const y = frame.top + r.top - b.top;
      if (x + r.width <= 0 || x >= b.width || y >= b.height || y + r.height <= 0) return null;
      return { x, y, w: r.width, h: r.height };
    },
    anchorAt: (x: number, y: number) => {
      const a = st.current.a;
      const b = box.current?.getBoundingClientRect();
      if (!a || !b || !topTarget.current) return null;
      const frames = [...topTarget.current.querySelectorAll("iframe")];
      // Ink is often in the margin: look for the nearest words, moving in towards the page.
      const mid = b.width / 2;
      for (let step = 0; step < 40; step++) {
        const px = b.left + x + Math.sign(mid - x) * step * 14;
        const py = b.top + y + (step % 2 ? 6 : -6) * Math.floor(step / 6);
        for (const fr of frames) {
          const fb = fr.getBoundingClientRect();
          if (px < fb.left || px > fb.right || py < fb.top || py > fb.bottom || px < b.left || px > b.right) continue;
          const doc = fr.contentDocument;
          if (!doc) continue;
          const range = caretAt(doc, px - fb.left, py - fb.top);
          if (!range) continue;
          const node = range.startContainer;
          if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? "").trim()) continue;
          const len = (node.textContent ?? "").length;
          const o = range.startOffset;
          if (o < len) range.setEnd(node, o + 1);
          else if (o > 0) range.setStart(node, o - 1);
          else continue;
          const contents = (a.getContents() as unknown as Contents[]).find((cc) => cc.document === doc);
          if (!contents) continue;
          const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
          return { cfi: contents.cfiFromRange(range), x: fb.left + r.left - b.left, y: fb.top + r.top - b.top };
        }
      }
      return null;
    },
    frame: () => {
      const b = box.current?.getBoundingClientRect();
      const cs = topLayer.current ? getComputedStyle(topLayer.current) : null;
      return {
        w: b?.width ?? 0,
        h: b?.height ?? 0,
        left: cs ? parseFloat(cs.paddingLeft) : 0,
        right: cs ? parseFloat(cs.paddingRight) : 0,
        spread: (b?.width ?? 0) >= SPREAD_WIDTH && mode === "pages",
      };
    },
    onPage: (cfi: string) => {
      const s = st.current;
      const loc = s.loc;
      if (!loc || !s.compare) return false;
      try {
        return s.compare(cfi, loc.start.cfi) >= 0 && s.compare(cfi, loc.end.cfi) <= 0;
      } catch {
        return false;
      }
    },
    here: () => {
      const s = st.current;
      const loc = s.loc;
      if (!loc || !s.book) return null;
      let excerpt = "";
      try {
        const r = (s.a as unknown as { getRange: (c: string) => Range | null })?.getRange(loc.start.cfi);
        const node = r?.startContainer;
        excerpt = (node?.textContent ?? "").slice(r?.startOffset ?? 0).replace(/\s+/g, " ").trim().slice(0, 140);
      } catch {}
      return {
        cfi: loc.start.cfi,
        share: s.mapped ? s.book.locations.percentageFromCfi(loc.start.cfi) : null,
        chapter: chapterOf(loc.start.href),
        excerpt,
      };
    },
    layout: () => {
      const b = box.current?.getBoundingClientRect();
      const q = p.current;
      return `${Math.round(b?.width ?? 0)}x${Math.round(b?.height ?? 0)}|${q.size}|${q.font}|${q.spacing}|${q.margins}|${q.marginNotes}|${mode}`;
    },
    flash: (cfi: string) => {
      const a = st.current.a;
      if (!a) return;
      a.annotations.highlight(cfi, {}, () => {}, "pc-hit", { fill: "#E9C46A", "fill-opacity": "0.45" });
      setTimeout(() => a.annotations.remove(cfi, "highlight"), 4000);
    },
  };

  const c = THEMES[prefs.theme].colours;
  const [mx, mxWide] = MARGINS[prefs.margins].px;
  // Side margins: wider on tablets, and wider still on the side kept for your notes.
  const notes = prefs.marginNotes;
  const tablet = notes ? Math.max(mxWide, NOTE_MARGIN.single) : mxWide;
  const spread = notes ? Math.max(mxWide, NOTE_MARGIN.spread) : mxWide;
  const marginCss =
    `[data-testid=epub]{--pc-ml:${mx}px;--pc-mr:${mx}px}` +
    `@media (min-width:768px){[data-testid=epub]{--pc-ml:${mxWide}px;--pc-mr:${tablet}px}}` +
    (mode === "pages" ? `@media (min-width:${SPREAD_WIDTH}px){[data-testid=epub]{--pc-ml:${spread}px;--pc-mr:${spread}px}}` : "");
  const pad = `calc(${TOP}px + env(safe-area-inset-top)) var(--pc-mr) calc(${BOTTOM}px + env(safe-area-inset-bottom)) var(--pc-ml)`;
  const layerStyle = { padding: pad, background: c.page } as const;

  return (
    <div
      ref={box}
      className="relative h-full w-full overflow-hidden"
      style={{ background: c.page }}
      data-testid="epub"
    >
      <style>{marginCss}</style>
      {mode === "pages" && (
        <div ref={underLayer} className="absolute inset-0" style={{ ...layerStyle, visibility: "hidden" }} aria-hidden="true">
          <div ref={underTarget} className="mx-auto h-full w-full max-w-[1200px]" />
        </div>
      )}
      <div
        ref={topLayer}
        className="absolute inset-0 will-change-transform"
        style={layerStyle}
        onPointerDown={onMarginDown}
        onPointerUp={onMarginUp}
      >
        <div ref={topTarget} className="mx-auto h-full w-full max-w-[1200px]" />
        {children}
      </div>

      {/* The back of the turning page, and its shadow. */}
      <svg ref={flapSvg} className="pointer-events-none absolute inset-0 h-full w-full" visibility="hidden" aria-hidden="true">
        <defs>
          <linearGradient ref={shadeGrad} id="pc-shade" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#000" stopOpacity={THEMES[prefs.theme].dark ? 0.6 : 0.28} />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient ref={flapGrad} id="pc-flap" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={THEMES[prefs.theme].dark ? "#1a1a1a" : shade(c.page, 0.86)} />
            <stop offset="0.35" stopColor={THEMES[prefs.theme].dark ? "#262626" : shade(c.page, 0.97)} />
            <stop offset="1" stopColor={THEMES[prefs.theme].dark ? "#1e1e1e" : c.page} />
          </linearGradient>
          <filter id="pc-flap-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="6" floodOpacity={THEMES[prefs.theme].dark ? 0.7 : 0.22} />
          </filter>
        </defs>
        <polygon ref={shadePoly} fill="url(#pc-shade)" />
        <polygon ref={flapPoly} fill="url(#pc-flap)" filter="url(#pc-flap-shadow)" />
      </svg>

      {/* The page edges: hold and drag to turn, or tap. */}
      {mode === "pages" &&
        !penMode &&
        (["prev", "next"] as const).map((dir) => (
          <div
            key={dir}
            role="button"
            tabIndex={-1}
            aria-label={dir === "prev" ? "Previous page" : "Next page"}
            onPointerDown={(e) => onDown(e, dir)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            // Only the outer margin: the words themselves stay free for selecting.
            className={`absolute top-0 bottom-0 touch-none select-none ${dir === "prev" ? "left-0" : "right-0"}`}
            style={{ width: `min(56px, max(26px, var(${dir === "prev" ? "--pc-ml" : "--pc-mr"})))` }}
            data-testid={`edge-${dir}`}
          />
        ))}
    </div>
  );
}

type SpineItem = {
  href: string;
  load: (request: unknown) => Promise<unknown>;
  unload: () => void;
  find: (q: string) => { cfi: string; excerpt: string }[];
};

/** A colour a little darker (k < 1), for the shading on the back of the page. */
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) =>
    Math.round(v * k)
      .toString(16)
      .padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/** The text position under a point, in Safari and Chrome (caretRangeFromPoint) or Firefox. */
function caretAt(doc: Document, x: number, y: number): Range | null {
  const d = doc as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  if (doc.caretRangeFromPoint) return doc.caretRangeFromPoint(x, y);
  const pos = d.caretPositionFromPoint?.(x, y);
  if (!pos) return null;
  const r = doc.createRange();
  r.setStart(pos.offsetNode, pos.offset);
  return r;
}
