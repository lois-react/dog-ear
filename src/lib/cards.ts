/*
 * 9:16 share images for Instagram stories (prototype quoteCard / recapCard),
 * drawn on a canvas on the phone.
 */
import { APP_WORDMARK } from "@/config/app";

const W = 1080;
const H = 1920;

/** Covers from other sites come through /api/cover so the canvas may use them. */
function coverSrc(url: string | null | undefined) {
  if (!url) return null;
  if (url.startsWith("/") || url.startsWith("blob:")) return url;
  return `/api/cover?u=${encodeURIComponent(url)}`;
}

const loadImg = (src: string | null) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    if (!src) return resolve(null);
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = src;
  });

async function fonts() {
  try {
    await Promise.all([document.fonts.load("700 60px Poppins"), document.fonts.load("400 34px Poppins"), document.fonts.load("600 34px Poppins")]);
  } catch {}
}

function wrap(x: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (x.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function blurBg(x: CanvasRenderingContext2D, img: HTMLImageElement | null) {
  if (img) {
    // Drawing tiny then stretching gives a soft blur that works everywhere.
    const t = document.createElement("canvas");
    t.width = 18;
    t.height = 32;
    t.getContext("2d")!.drawImage(img, 0, 0, 18, 32);
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "high";
    x.drawImage(t, -60, -60, W + 120, H + 120);
  } else {
    x.fillStyle = "#4A4640";
    x.fillRect(0, 0, W, H);
  }
}

function drawCover(x: CanvasRenderingContext2D, img: HTMLImageElement | null, cx: number, cy: number, cw: number, ch: number, title: string) {
  x.save();
  x.shadowColor = "rgba(0,0,0,.5)";
  x.shadowBlur = 50;
  x.shadowOffsetY = 24;
  x.beginPath();
  x.roundRect(cx, cy, cw, ch, 12);
  x.fillStyle = "#4A4640";
  x.fill();
  x.restore();
  x.save();
  x.beginPath();
  x.roundRect(cx, cy, cw, ch, 12);
  x.clip();
  if (img) x.drawImage(img, cx, cy, cw, ch);
  else {
    // The plain typographic fallback, as on screen.
    x.fillStyle = "#fff";
    x.textAlign = "left";
    x.font = `700 ${Math.round(cw / 9)}px Poppins, sans-serif`;
    wrap(x, title, cw - 50)
      .slice(0, 5)
      .forEach((l, i) => x.fillText(l, cx + 26, cy + 70 + i * Math.round(cw / 8)));
  }
  x.restore();
}

function canvas() {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  return { c, x: c.getContext("2d")! };
}

export async function quoteCard(q: { quote: string; title: string; author: string; cover: string | null }) {
  const { c, x } = canvas();
  await fonts();
  const img = await loadImg(coverSrc(q.cover));
  blurBg(x, img);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgba(0,0,0,.35)");
  g.addColorStop(1, "rgba(0,0,0,.72)");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  drawCover(x, img, (W - 360) / 2, 250, 360, 540, q.title);
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.font = "600 58px Poppins, sans-serif";
  let y = 940;
  const lines = wrap(x, `“${q.quote}”`, 860);
  for (const l of lines.slice(0, 8)) {
    x.fillText(lines.length > 8 && l === lines[7] ? `${l}…` : l, W / 2, y);
    y += 78;
  }
  x.font = "400 34px Poppins, sans-serif";
  x.fillStyle = "rgba(255,255,255,.8)";
  x.fillText(q.author ? `${q.title}, ${q.author}` : q.title, W / 2, y + 40);
  x.font = "600 30px Poppins, sans-serif";
  x.fillStyle = "rgba(255,255,255,.65)";
  x.fillText(APP_WORDMARK, W / 2, H - 110);
  return c;
}

export async function recapCard(r: {
  name: string;
  finished: { title: string; cover: string | null; rating: number | null }[];
  pages: number;
  minutes: number;
  streak: number;
}) {
  const { c, x } = canvas();
  await fonts();
  const shown = r.finished.slice(0, 6);
  const imgs = await Promise.all(shown.map((b) => loadImg(coverSrc(b.cover))));
  x.fillStyle = "#EFE9DF";
  x.fillRect(0, 0, W, H);
  x.textAlign = "left";
  x.font = "400 34px Poppins, sans-serif";
  x.fillStyle = "#6E675C";
  x.fillText(`${r.name}, your reading so far`, 90, 200);
  x.fillStyle = "#111";
  x.font = "700 96px Poppins, sans-serif";
  x.fillText(`${r.finished.length} ${r.finished.length === 1 ? "book" : "books"}`, 90, 310);
  const cw = 270;
  const ch = 405;
  shown.forEach((b, i) => drawCover(x, imgs[i], 90 + (i % 3) * (cw + 30), 400 + Math.floor(i / 3) * (ch + 40), cw, ch, b.title));
  const stats: [string, string][] = [
    [r.pages.toLocaleString(), "pages"],
    [`${Math.round(r.minutes / 60)} hrs`, "reading"],
    [`${r.streak} days`, "streak"],
  ];
  stats.forEach(([v, l], i) => {
    const sx = 90 + i * 310;
    const sy = 1360;
    x.fillStyle = "#FFFDF9";
    x.beginPath();
    x.roundRect(sx, sy, 280, 190, 28);
    x.fill();
    x.fillStyle = "#111";
    x.font = "700 56px Poppins, sans-serif";
    x.fillText(v, sx + 30, sy + 95);
    x.fillStyle = "#6E675C";
    x.font = "400 30px Poppins, sans-serif";
    x.fillText(l, sx + 30, sy + 145);
  });
  const top = [...r.finished].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0];
  if (top) {
    x.fillStyle = "#111";
    x.font = "400 32px Poppins, sans-serif";
    x.fillText("Favourite so far", 90, 1650);
    x.font = "600 44px Poppins, sans-serif";
    x.fillText(wrap(x, top.title, 900)[0], 90, 1710);
  }
  x.fillStyle = "#111";
  x.font = "600 30px Poppins, sans-serif";
  x.textAlign = "right";
  x.fillText(APP_WORDMARK, W - 90, 1830);
  return c;
}

/** Wrapped: a year or a quarter of reading, for stories. */
export async function wrappedCard(r: {
  name: string;
  label: string;
  books: number;
  hours: number;
  pages: number;
  streak: number;
  personality: string;
  favourite: string | null;
  covers: { title: string; cover: string | null }[];
}) {
  const { c, x } = canvas();
  await fonts();
  const shown = r.covers.slice(0, 6);
  const imgs = await Promise.all(shown.map((b) => loadImg(coverSrc(b.cover))));

  // Ink background with a warm glow, like the Wrapped screens.
  x.fillStyle = "#141311";
  x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(W / 2, 520, 40, W / 2, 520, 900);
  glow.addColorStop(0, "rgba(228,215,190,.22)");
  glow.addColorStop(1, "rgba(228,215,190,0)");
  x.fillStyle = glow;
  x.fillRect(0, 0, W, H);

  x.textAlign = "left";
  x.fillStyle = "#E4D7BE";
  x.font = "600 34px Poppins, sans-serif";
  x.fillText("WRAPPED", 90, 190);
  x.fillStyle = "#FFFDF9";
  x.font = "700 92px Poppins, sans-serif";
  x.fillText(`${r.name}'s ${r.label}`, 90, 300, W - 180);

  // A fan of covers.
  const cw = 250;
  const ch = 375;
  const mid = (shown.length - 1) / 2;
  shown.forEach((b, i) => {
    x.save();
    x.translate(W / 2 + (i - mid) * 135, 790 + Math.abs(i - mid) * 18);
    x.rotate(((i - mid) * 7 * Math.PI) / 180);
    drawCover(x, imgs[i], -cw / 2, -ch / 2, cw, ch, b.title);
    x.restore();
  });

  // Four numbers.
  const tiles: [string, string][] = [
    [String(r.books), r.books === 1 ? "book" : "books"],
    [r.hours.toLocaleString(), r.hours === 1 ? "hour" : "hours"],
    [r.pages.toLocaleString(), "pages"],
    [String(r.streak), "day streak"],
  ];
  tiles.forEach(([v, l], i) => {
    const sx = 90 + (i % 2) * 460;
    const sy = 1110 + Math.floor(i / 2) * 210;
    x.fillStyle = "rgba(255,253,249,.08)";
    x.beginPath();
    x.roundRect(sx, sy, 440, 190, 32);
    x.fill();
    x.fillStyle = "#FFFDF9";
    x.font = "700 72px Poppins, sans-serif";
    x.fillText(v, sx + 36, sy + 102);
    x.fillStyle = "rgba(255,253,249,.65)";
    x.font = "400 32px Poppins, sans-serif";
    x.fillText(l, sx + 36, sy + 152);
  });

  x.fillStyle = "rgba(255,253,249,.65)";
  x.font = "400 32px Poppins, sans-serif";
  x.fillText("Reading personality", 90, 1590);
  x.fillStyle = "#E4D7BE";
  x.font = "700 58px Poppins, sans-serif";
  x.fillText(r.personality, 90, 1660, W - 180);
  if (r.favourite) {
    x.fillStyle = "rgba(255,253,249,.65)";
    x.font = "400 32px Poppins, sans-serif";
    x.fillText(`Favourite: ${wrap(x, r.favourite, 760)[0]}`, 90, 1730);
  }

  x.fillStyle = "#FFFDF9";
  x.font = "600 30px Poppins, sans-serif";
  x.textAlign = "right";
  x.fillText(APP_WORDMARK, W - 90, 1840);
  return c;
}

/** A finished monthly challenge, as a badge for stories. */
export async function badgeCard(b: { name: string; title: string; month: string; year: number; covers: { title: string; cover: string | null }[] }) {
  const { c, x } = canvas();
  await fonts();
  const shown = b.covers.slice(0, 3);
  const imgs = await Promise.all(shown.map((s) => loadImg(coverSrc(s.cover))));
  x.fillStyle = "#EFE9DF";
  x.fillRect(0, 0, W, H);

  // The badge: an ink disc with a highlight ring, month and year inside.
  const cx = W / 2;
  const cy = 560;
  x.save();
  x.shadowColor = "rgba(0,0,0,.25)";
  x.shadowBlur = 60;
  x.shadowOffsetY = 26;
  x.beginPath();
  x.arc(cx, cy, 250, 0, Math.PI * 2);
  x.fillStyle = "#111";
  x.fill();
  x.restore();
  x.beginPath();
  x.arc(cx, cy, 214, 0, Math.PI * 2);
  x.lineWidth = 10;
  x.strokeStyle = "#E4D7BE";
  x.stroke();
  x.textAlign = "center";
  x.fillStyle = "#E4D7BE";
  x.font = "600 40px Poppins, sans-serif";
  x.fillText("CHALLENGE", cx, cy - 70);
  x.fillStyle = "#FFFDF9";
  x.font = "700 104px Poppins, sans-serif";
  x.fillText(b.month.slice(0, 3).toUpperCase(), cx, cy + 40);
  x.fillStyle = "#E4D7BE";
  x.font = "600 44px Poppins, sans-serif";
  x.fillText(String(b.year), cx, cy + 110);

  x.fillStyle = "#6E675C";
  x.font = "400 36px Poppins, sans-serif";
  x.fillText(`${b.name} completed`, cx, 930);
  x.fillStyle = "#111";
  x.font = "700 72px Poppins, sans-serif";
  const lines = wrap(x, b.title, 900).slice(0, 3);
  lines.forEach((l, i) => x.fillText(l, cx, 1030 + i * 88));

  const cw = 240;
  const ch = 360;
  const gap = 36;
  const startX = (W - (shown.length * cw + (shown.length - 1) * gap)) / 2;
  shown.forEach((s, i) => drawCover(x, imgs[i], startX + i * (cw + gap), 1080 + lines.length * 88, cw, ch, s.title));

  x.fillStyle = "#111";
  x.font = "600 30px Poppins, sans-serif";
  x.fillText(APP_WORDMARK, cx, H - 110);
  return c;
}

/**
 * Tab map: the edge of your book, with your coloured tabs sticking out where
 * you highlighted (pink swoon, yellow funny, blue sad, green quotable,
 * purple plot twist), for Instagram stories.
 */
export async function tabMapCard(m: {
  title: string;
  author: string;
  cover: string | null;
  tabs: { at: number; colour: string }[];
  legend: { label: string; colour: string; count: number }[];
}) {
  const { c, x } = canvas();
  await fonts();
  const img = await loadImg(coverSrc(m.cover));
  x.fillStyle = "#EFE9DF";
  x.fillRect(0, 0, W, H);
  x.textAlign = "left";
  x.fillStyle = "#6E675C";
  x.font = "400 34px Poppins, sans-serif";
  x.fillText("My tab map", 90, 150);
  x.fillStyle = "#111";
  x.font = "700 62px Poppins, sans-serif";
  let y = 235;
  for (const l of wrap(x, m.title, 640).slice(0, 2)) {
    x.fillText(l, 90, y);
    y += 74;
  }
  x.fillStyle = "#6E675C";
  x.font = "400 34px Poppins, sans-serif";
  if (m.author) x.fillText(m.author, 90, y + 4);
  drawCover(x, img, W - 90 - 190, 110, 190, 285, m.title);

  // The book's fore-edge: a block of pages, top to bottom is start to end.
  const bx = 300;
  const bw = 380;
  const top = 520;
  const bh = 1100;
  x.fillStyle = "#FFFDF9";
  roundRect(x, bx, top, bw, bh, 18);
  x.fill();
  x.strokeStyle = "rgba(60,45,20,.12)";
  x.lineWidth = 2;
  for (let i = 1; i < 60; i++) {
    const ly = top + (bh * i) / 60;
    x.beginPath();
    x.moveTo(bx + 14, ly);
    x.lineTo(bx + bw - 14, ly);
    x.stroke();
  }
  // Tabs, alternating sides a little so close ones don't hide each other.
  const tabs = [...m.tabs].sort((a, b) => a.at - b.at);
  tabs.forEach((t, i) => {
    const ty = top + 10 + (bh - 46) * Math.min(1, Math.max(0, t.at));
    const right = i % 2 === 0;
    x.fillStyle = t.colour;
    roundRect(x, right ? bx + bw - 12 : bx - 64, ty, 76, 34, 8);
    x.fill();
  });
  x.font = "400 28px Poppins, sans-serif";
  x.fillStyle = "#6E675C";
  x.fillText("Start", bx + bw + 90, top + 20);
  x.fillText("End", bx + bw + 90, top + bh);

  // What the colours mean, and how many of each.
  let ly = top + bh + 120;
  let lx = 90;
  x.font = "600 30px Poppins, sans-serif";
  for (const g of m.legend.filter((l) => l.count)) {
    const label = `${g.label} ${g.count}`;
    const w = x.measureText(label).width + 70;
    if (lx + w > W - 90) {
      lx = 90;
      ly += 56;
    }
    x.fillStyle = g.colour;
    x.beginPath();
    x.arc(lx + 14, ly - 10, 14, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#111";
    x.fillText(label, lx + 38, ly);
    lx += w + 20;
  }
  x.textAlign = "center";
  x.fillStyle = "#111";
  x.font = "600 30px Poppins, sans-serif";
  x.fillText(APP_WORDMARK, W / 2, H - 90);
  return c;
}

function roundRect(x: CanvasRenderingContext2D, rx: number, ry: number, rw: number, rh: number, r: number) {
  x.beginPath();
  x.moveTo(rx + r, ry);
  x.arcTo(rx + rw, ry, rx + rw, ry + rh, r);
  x.arcTo(rx + rw, ry + rh, rx, ry + rh, r);
  x.arcTo(rx, ry + rh, rx, ry, r);
  x.arcTo(rx, ry, rx + rw, ry, r);
  x.closePath();
}
