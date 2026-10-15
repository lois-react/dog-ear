/*
 * The shapes behind the page curl. Hold a page corner and drag: the page
 * folds along the line halfway between the corner and your finger. What's
 * on the corner's side of that line has lifted off (showing the next page
 * underneath), and it lies back over the page, mirrored, as the paper's back.
 */

export type Pt = { x: number; y: number };
export type Rect = { x0: number; y0: number; x1: number; y1: number };

export type Curl = {
  /** The part of the turning page still lying flat. */
  keep: Pt[];
  /** The lifted part, mirrored over the page: the back of the paper. */
  flap: Pt[];
  /** Where the fold is, and which way the paper lifts (towards the finger). */
  mid: Pt;
  normal: Pt;
  /** How far the corner has travelled, 0 at rest. */
  travel: number;
};

const sub = (a: Pt, b: Pt) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const len = (a: Pt) => Math.hypot(a.x, a.y);

const corners = (r: Rect): Pt[] => [
  { x: r.x0, y: r.y0 },
  { x: r.x1, y: r.y0 },
  { x: r.x1, y: r.y1 },
  { x: r.x0, y: r.y1 },
];

/** Keeps the part of a polygon where side(point) >= 0 (Sutherland-Hodgman). */
function clip(poly: Pt[], side: (p: Pt) => number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

/**
 * Paper can't stretch: the finger's point is kept within reach of the spine
 * (the page's other edge), as a real page would be.
 */
export function constrain(page: Rect, corner: Pt, p: Pt): Pt {
  const spineX = corner.x === page.x1 ? page.x0 : page.x1;
  const w = page.x1 - page.x0;
  const h = page.y1 - page.y0;
  let q = { ...p };
  for (const [anchor, reach] of [
    [{ x: spineX, y: corner.y }, w],
    [{ x: spineX, y: corner.y === page.y0 ? page.y1 : page.y0 }, Math.hypot(w, h)],
  ] as const) {
    const d = sub(q, anchor);
    const l = len(d);
    if (l > reach) q = { x: anchor.x + (d.x / l) * reach, y: anchor.y + (d.y / l) * reach };
  }
  return q;
}

/** The curl for a page held at `corner` and pulled to `finger`. */
export function curl(page: Rect, corner: Pt, finger: Pt): Curl | null {
  const p = constrain(page, corner, finger);
  const d = sub(p, corner);
  const travel = len(d);
  if (travel < 0.5) return null;
  const normal = { x: d.x / travel, y: d.y / travel };
  const mid = { x: (corner.x + p.x) / 2, y: (corner.y + p.y) / 2 };
  const side = (q: Pt) => dot(sub(q, mid), normal);
  const box = corners(page);
  const keep = clip(box, side);
  const lifted = clip(box, (q) => -side(q));
  const flap = lifted.map((q) => {
    const s = side(q);
    return { x: q.x - 2 * s * normal.x, y: q.y - 2 * s * normal.y };
  });
  return { keep, flap, mid, normal, travel };
}

export const toPath = (poly: Pt[]) =>
  poly.length ? `M${poly.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join("L")}Z` : "";

export const toPoints = (poly: Pt[]) => poly.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");
