/*
 * How you like your books to look: page-turn style, theme, font, text size,
 * line spacing and margins. Kept on this device, like Apple Books does.
 */

import { useCallback, useSyncExternalStore } from "react";

export type TurnStyle = "curl" | "slide" | "scroll";
export type ReaderThemeKey = "original" | "paper" | "sepia" | "night";
export type ReaderFontKey = "literata" | "lora" | "garamond" | "atkinson" | "poppins";
export type Spacing = "tight" | "normal" | "airy";
export type Margins = "narrow" | "normal" | "wide";

export type ReaderPrefs = {
  turn: TurnStyle;
  theme: ReaderThemeKey;
  font: ReaderFontKey;
  /** Text size, as a percentage of the book's own. */
  size: number;
  spacing: Spacing;
  margins: Margins;
  /** On tablets, keep a wide margin on the side for your notes. */
  marginNotes: boolean;
  /** A soft paper sound when turning pages. */
  sounds: boolean;
};

/** Colours for the page and for the controls around it. */
export type ReaderColours = { page: string; ink: string; muted: string; soft: string; line: string; hl: string; hair: string };

export const THEMES: Record<ReaderThemeKey, { label: string; colours: ReaderColours; dark: boolean }> = {
  original: {
    label: "Original",
    dark: false,
    colours: { page: "#FFFFFF", ink: "#1A1A1A", muted: "#6B6B6B", soft: "#EDEDED", line: "#E2E2E2", hl: "#E4D7BE", hair: "rgba(0,0,0,0.07)" },
  },
  paper: {
    label: "Paper",
    dark: false,
    colours: { page: "#EFE9DF", ink: "#111111", muted: "#6E675C", soft: "#E3DBCD", line: "#DDD3C2", hl: "#E4D7BE", hair: "rgba(60,45,20,0.08)" },
  },
  sepia: {
    label: "Sepia",
    dark: false,
    colours: { page: "#F3E6CC", ink: "#3A2E1F", muted: "#7A6650", soft: "#E8D7B6", line: "#DECBA6", hl: "#E2CC9E", hair: "rgba(80,55,20,0.1)" },
  },
  night: {
    label: "Night",
    dark: true,
    // True black, with soft white text that's easy on the eyes in the dark.
    colours: { page: "#000000", ink: "#D9D4CB", muted: "#8E887E", soft: "#1C1B19", line: "#2A2825", hl: "#4A4234", hair: "rgba(255,255,255,0.08)" },
  },
};

export const FONTS: Record<ReaderFontKey, { label: string; family: string; note: string }> = {
  literata: { label: "Literata", family: "'Literata', Georgia, serif", note: "Made for long reads on screens" },
  lora: { label: "Lora", family: "'Lora', Georgia, serif", note: "Warm and bookish" },
  garamond: { label: "EB Garamond", family: "'EB Garamond', Garamond, Georgia, serif", note: "Classic printed-book feel" },
  atkinson: { label: "Atkinson Hyperlegible", family: "'Atkinson Hyperlegible', system-ui, sans-serif", note: "Extra clear letters" },
  poppins: { label: "Poppins", family: "'Poppins', system-ui, sans-serif", note: "The app's own font" },
};

export const SPACING: Record<Spacing, { label: string; lineHeight: number }> = {
  tight: { label: "Tight", lineHeight: 1.45 },
  normal: { label: "Normal", lineHeight: 1.65 },
  airy: { label: "Airy", lineHeight: 1.9 },
};

/** Side margins around the page, in px (phone, then wider screens). */
export const MARGINS: Record<Margins, { label: string; px: [number, number] }> = {
  narrow: { label: "Narrow", px: [14, 28] },
  normal: { label: "Normal", px: [22, 48] },
  wide: { label: "Wide", px: [34, 84] },
};

/** The room kept for notes in the margin on tablets (single page, two-page spread). */
export const NOTE_MARGIN = { single: 168, spread: 128 };

export const SIZE_MIN = 80;
export const SIZE_MAX = 170;
export const SIZE_STEP = 10;

const KEY = "dogear-reader-prefs";
const OLD_SIZE_KEY = "dogear-reader-size";

function defaults(): ReaderPrefs {
  let dark = false;
  try {
    const t = document.documentElement.dataset.theme; // the app's Appearance setting
    dark = t === "dark" || (!t && matchMedia("(prefers-color-scheme: dark)").matches);
  } catch {}
  let size = 100;
  try {
    const old = Number(localStorage.getItem(OLD_SIZE_KEY));
    if (old >= SIZE_MIN && old <= SIZE_MAX) size = old;
  } catch {}
  return { turn: "curl", theme: dark ? "night" : "paper", font: "literata", size, spacing: "normal", margins: "normal", marginNotes: true, sounds: false };
}

function valid(p: Partial<ReaderPrefs>, d: ReaderPrefs): ReaderPrefs {
  return {
    turn: p.turn && ["curl", "slide", "scroll"].includes(p.turn) ? p.turn : d.turn,
    theme: p.theme && p.theme in THEMES ? p.theme : d.theme,
    font: p.font && p.font in FONTS ? p.font : d.font,
    size: typeof p.size === "number" && p.size >= SIZE_MIN && p.size <= SIZE_MAX ? p.size : d.size,
    spacing: p.spacing && p.spacing in SPACING ? p.spacing : d.spacing,
    margins: p.margins && p.margins in MARGINS ? p.margins : d.margins,
    marginNotes: typeof p.marginNotes === "boolean" ? p.marginNotes : d.marginNotes,
    sounds: typeof p.sounds === "boolean" ? p.sounds : d.sounds,
  };
}

let current: ReaderPrefs | null = null;
const listeners = new Set<() => void>();

function read(): ReaderPrefs {
  if (current) return current;
  const d = defaults();
  try {
    current = valid(JSON.parse(localStorage.getItem(KEY) || "{}"), d);
  } catch {
    current = d;
  }
  return current;
}

function write(next: ReaderPrefs) {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Your reading settings, and a way to change them (saved straight away). */
export function useReaderPrefs(): [ReaderPrefs | null, (patch: Partial<ReaderPrefs>) => void] {
  const prefs = useSyncExternalStore(subscribe, read, () => null);
  const set = useCallback((patch: Partial<ReaderPrefs>) => write({ ...read(), ...patch }), []);
  return [prefs, set];
}

/** The CSS that goes inside the book's page for these settings. */
export function bookCss(p: ReaderPrefs) {
  const c = THEMES[p.theme].colours;
  const font = FONTS[p.font].family;
  const lh = SPACING[p.spacing].lineHeight;
  return {
    body: {
      "font-family": `${font} !important`,
      color: `${c.ink} !important`,
      background: `${c.page} !important`,
      "line-height": `${lh} !important`,
      "-webkit-text-size-adjust": "100% !important",
    },
    "p, li, span, div, blockquote, dd, dt, td, th": {
      "font-family": `${font} !important`,
      color: `${c.ink} !important`,
      "line-height": `${lh} !important`,
      background: "transparent !important",
    },
    "h1, h2, h3, h4, h5, h6": { color: `${c.ink} !important`, "font-family": `${font} !important` },
    a: { color: `${c.ink} !important` },
    // Pictures in Night mode: slightly dimmed so they don't glare.
    img: p.theme === "night" ? { opacity: "0.85" } : {},
    "::selection": { background: `${c.hl}` },
  };
}
