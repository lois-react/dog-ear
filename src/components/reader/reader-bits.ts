/** What the EPUB and PDF views tell the reader screen. */
export type ReaderHandlers = {
  onReady: () => void;
  /** share is 0 to 1, or null while an EPUB's page map is still being worked out. */
  onMove: (p: {
    cfi?: string;
    page?: number;
    pages?: number;
    share: number | null;
    atEnd: boolean;
    /** Pages left in this chapter, and its name (EPUB only). */
    pagesLeft?: number | null;
    chapter?: string | null;
  }) => void;
  /** Text you selected, with where it is (an EPUB CFI range) when known. */
  onSelect: (text: string, clear: () => void, cfi?: string) => void;
  /** You tapped one of your highlights or underlines. */
  onMarkTap?: (id: string) => void;
  /** The page on screen changed, or was laid out again: redraw anything placed over it. */
  onView?: () => void;
  onToggleChrome: () => void;
  onLocations: (json: string) => void;
  /** Ways to move around the book, for the controls around it (EPUB only). */
  onControls?: (api: ReaderApi) => void;
};

export type TocItem = { label: string; href: string; depth: number };
export type SearchHit = { cfi: string; excerpt: string; chapter: string | null };

export type ReaderApi = {
  next: () => void;
  prev: () => void;
  goTo: (target: string) => Promise<void>;
  toc: () => TocItem[];
  search: (q: string) => Promise<SearchHit[]>;
  /** Briefly highlights a passage (a search result you jumped to). */
  flash: (cfi: string) => void;
  /** Where a passage is on screen now (relative to the book area), or null if it's not on this page. */
  rect: (cfi: string) => { x: number; y: number; w: number; h: number } | null;
  /** The spot in the text under a point (book area coordinates), for pinning Pencil ink. */
  anchorAt: (x: number, y: number) => { cfi: string; x: number; y: number } | null;
  /** The book area's size and margins right now. */
  frame: () => { w: number; h: number; left: number; right: number; spread: boolean };
  /** Whether a spot in the book is on the page(s) showing now. */
  onPage: (cfi: string) => boolean;
  /** Where the page on screen starts, for a dog-ear. */
  here: () => { cfi: string; share: number | null; chapter: string | null; excerpt: string } | null;
  /** A short description of the current layout; ink drawn in another layout shows as a sketch. */
  layout: () => string;
};

/** A highlight or underline to draw in the book. */
export type MarkSpec = { id: string; cfi: string; type: "highlight" | "underline"; colour: string };
