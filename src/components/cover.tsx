import type { CSSProperties } from "react";

export type CoverBook = {
  title: string;
  author?: string | null;
  cover_url?: string | null;
};

/**
 * A book cover. Shows the real cover image when there is one, otherwise the
 * prototype's plain typographic fallback (title and author on a dark card).
 * Never draw or illustrate covers.
 */
export function Cover({ book, className = "", style }: { book: CoverBook; className?: string; style?: CSSProperties }) {
  if (book.cover_url) {
    return (
      <div
        role="img"
        aria-label={`Cover of ${book.title}`}
        className={`cv img ${className}`}
        style={{ backgroundImage: `url("${book.cover_url}")`, ...style }}
      />
    );
  }
  return (
    <div className={`cv ${className}`} style={{ "--c": "#4A4640", "--a": "#fff", ...style } as CSSProperties}>
      <span className="o" />
      <div className="t">{book.title}</div>
      {book.author && <div className="a">{book.author}</div>}
    </div>
  );
}
