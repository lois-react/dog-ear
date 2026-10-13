"use client";

import { IconStar } from "./icons";

/**
 * Five stars with halves (prototype starRow). Tap a star for a whole star,
 * tap the same star again for a half.
 */
export function Stars({ value, onChange, size = 30 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  return (
    <div className="flex gap-1" role={onChange ? "radiogroup" : "img"} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <button
            key={i}
            type="button"
            disabled={!onChange}
            aria-label={`${i} stars`}
            onClick={() => onChange?.(value === i ? i - 0.5 : i)}
            className="relative p-0.5"
            style={{ width: size + 4, height: size + 4 }}
          >
            <IconStar className="[&_path]:fill-soft" style={{ width: size, height: size }} />
            <span className="absolute top-0.5 left-0.5 overflow-hidden" style={{ width: fill * size, height: size }}>
              <IconStar className="[&_path]:fill-ink" style={{ width: size, height: size, maxWidth: "none" }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
