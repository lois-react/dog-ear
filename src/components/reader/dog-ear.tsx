"use client";

import { useLayoutEffect, useState } from "react";
import type { DogEar } from "@/lib/dog-ears";
import type { ReaderApi } from "./reader-bits";

/**
 * The top corner of the page: tap it to fold the corner down (a dog-ear),
 * tap again to unfold. Folded pages are your bookmarks (Contents > Dog-ears).
 */
export function DogEarCorner({
  api,
  ears,
  tick,
  colours,
  onFold,
  onUnfold,
}: {
  api: ReaderApi;
  ears: DogEar[];
  tick: number;
  colours: { page: string; ink: string; dark: boolean };
  onFold: () => void;
  onUnfold: (id: string) => void;
}) {
  const [folded, setFolded] = useState<DogEar | null>(null);
  const [pop, setPop] = useState(0); // replays the fold animation
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- whether the page on screen is folded
    setFolded(ears.find((e) => api.onPage(e.cfi)) ?? null);
  }, [api, ears, tick]);

  const size = 44;
  const under = colours.dark ? "#2a2826" : mix(colours.page, "#000000", 0.13);
  return (
    <button
      type="button"
      aria-label={folded ? "Unfold this page" : "Dog-ear this page"}
      aria-pressed={!!folded}
      onClick={() => {
        if (folded) onUnfold(folded.id);
        else {
          setPop((n) => n + 1);
          onFold();
        }
      }}
      className="absolute right-0 z-[2] grid h-14 w-14 place-items-start justify-end"
      style={{ top: "calc(env(safe-area-inset-top) + 50px)" }}
    >
      <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true" key={pop} className={folded ? "dog-ear-fold" : ""}>
        {folded ? (
          <>
            {/* The page behind the fold, then the folded-over corner with its shadow. */}
            <path d="M0 0H44V44Z" fill={colours.page} />
            <path d="M0 0L44 44H6a6 6 0 01-6-6Z" fill={under} style={{ filter: "drop-shadow(-1px 2px 2px rgba(0,0,0,.25))" }} />
          </>
        ) : (
          <>
            {/* A small turned-up corner, so it's clear the corner can be folded. */}
            <path d="M24 0H44V20Z" fill={colours.ink} fillOpacity="0.1" />
            <path d="M24 0L44 20" stroke={colours.ink} strokeOpacity="0.45" strokeWidth="1.5" />
          </>
        )}
      </svg>
    </button>
  );
}

/** Mixes two hex colours (k = share of the second). */
function mix(a: string, b: string, k: number) {
  const n = (h: string) => parseInt(h.slice(1), 16);
  const [x, y] = [n(a), n(b)];
  const ch = (s: number) => Math.round(((x >> s) & 255) * (1 - k) + ((y >> s) & 255) * k);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}
