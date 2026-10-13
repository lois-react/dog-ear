/** What the EPUB and PDF views tell the reader screen. */
export type ReaderHandlers = {
  onReady: () => void;
  /** share is 0 to 1, or null while an EPUB's page map is still being worked out. */
  onMove: (p: { cfi?: string; page?: number; pages?: number; share: number | null; atEnd: boolean }) => void;
  onSelect: (text: string, clear: () => void) => void;
  onToggleChrome: () => void;
  onLocations: (json: string) => void;
  /** Page-turn controls, for the buttons around the book (EPUB only). */
  onControls?: (c: { next: () => void; prev: () => void }) => void;
};

/** The app's current colours (light or dark), for drawing inside the book. */
export function readerTheme() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { page: v("--card", "#fffdf9"), ink: v("--ink", "#111111"), muted: v("--muted", "#6e675c"), hl: v("--hl", "#e4d7be") };
}
