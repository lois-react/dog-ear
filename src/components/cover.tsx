"use client";

import { useState, type CSSProperties } from "react";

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
export function Cover({
  book,
  className = "",
  style,
  thumb = false,
  eager = false,
}: {
  book: CoverBook;
  className?: string;
  style?: CSSProperties;
  /** Shown small (lists, rows): fetch a smaller image. */
  thumb?: boolean;
  /** On screen straight away: load it first rather than when scrolled to. */
  eager?: boolean;
}) {
  // A cover that won't load shows the plain title card instead of a broken image.
  const [failed, setFailed] = useState<string | null>(null);
  if (book.cover_url && failed !== book.cover_url) {
    // Only downloads when it's about to come on screen.
    return (
      <div className={`cv img ${className}`} style={style}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={sized(book.cover_url, thumb)}
          alt={`Cover of ${book.title}`}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          decoding="async"
          draggable={false}
          className="cv-fade"
          // Fade in once loaded (already-loaded images show at once).
          ref={(el) => {
            if (el?.complete) el.classList.add("in");
          }}
          onLoad={(e) => e.currentTarget.classList.add("in")}
          onError={() => setFailed(book.cover_url!)}
        />
      </div>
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

/**
 * Every cover goes through our own cached address (/api/cover): Open Library
 * is often slow, and this way Vercel keeps each cover close to readers and
 * the app keeps covers on the phone after the first time (public/sw.js).
 * Small covers use Open Library's smaller size.
 */
export function coverSrc(url: string, thumb = false) {
  if (url.startsWith("/") || url.startsWith("blob:") || url.startsWith("data:")) return url;
  const u = thumb ? url.replace(/^(https:\/\/covers\.openlibrary\.org\/b\/[a-z]+\/[^-]+)-L\.jpg$/, "$1-M.jpg") : url;
  return `/api/cover?u=${encodeURIComponent(u)}`;
}

const sized = coverSrc;

/** Fetches covers in the background so they're already on the phone when shown. */
export function prefetchCovers(urls: (string | null | undefined)[], thumb = true) {
  for (const u of urls) {
    if (!u) continue;
    const img = new Image();
    img.decoding = "async";
    img.src = coverSrc(u, thumb);
  }
}
