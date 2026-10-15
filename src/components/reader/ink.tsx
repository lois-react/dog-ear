"use client";

import type { Ink, Stroke } from "@/lib/annotations";

/** How thick the pen is at a point, from how hard the Pencil pressed (0 to 1). */
export const penWidth = (w: number, pressure: number) => w * (0.35 + Math.min(1, pressure || 0.5) * 1.3);

/** Draws strokes onto a canvas, offset to where their anchor sits now. */
export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[], ox: number, oy: number, inkColour: string, scale = 1) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of strokes) {
    ctx.strokeStyle = s.c === "currentColor" ? inkColour : s.c;
    const pts = s.p;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(ox + pts[0][0] * scale, oy + pts[0][1] * scale, (penWidth(s.w, pts[0][2]) * scale) / 2, 0, Math.PI * 2);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
      continue;
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      ctx.lineWidth = penWidth(s.w, (a[2] + b[2]) / 2) * scale;
      ctx.beginPath();
      ctx.moveTo(ox + a[0] * scale, oy + a[1] * scale);
      ctx.lineTo(ox + b[0] * scale, oy + b[1] * scale);
      ctx.stroke();
    }
  }
}

/** The box around some strokes, relative to their anchor. */
export function inkBounds(strokes: Stroke[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of strokes)
    for (const [x, y] of s.p) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return x0 === Infinity ? { x0: 0, y0: 0, x1: 1, y1: 1 } : { x0: x0 - 6, y0: y0 - 6, x1: x1 + 6, y1: y1 + 6 };
}

/** A small picture of some Pencil ink, for note lists and margin sketches. */
export function InkSketch({ ink, className = "", max = 160 }: { ink: Ink; className?: string; max?: number }) {
  const b = inkBounds(ink.strokes);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  const k = Math.min(1, max / Math.max(w, h));
  return (
    <svg
      viewBox={`${b.x0} ${b.y0} ${w} ${h}`}
      width={Math.max(24, w * k)}
      height={Math.max(24, h * k)}
      className={className}
      role="img"
      aria-label="Pencil sketch"
    >
      {ink.strokes.map((s, i) => (
        <g key={i} stroke={s.c} strokeLinecap="round" fill="none">
          {s.p.slice(1).map((q, j) => {
            const a = s.p[j];
            return <line key={j} x1={a[0]} y1={a[1]} x2={q[0]} y2={q[1]} strokeWidth={penWidth(s.w, (a[2] + q[2]) / 2)} />;
          })}
        </g>
      ))}
    </svg>
  );
}
