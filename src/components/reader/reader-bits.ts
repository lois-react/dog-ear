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
  onSelect: (text: string, clear: () => void) => void;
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
};
