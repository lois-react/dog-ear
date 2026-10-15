"use client";

import { useProfile } from "./profile-provider";
import { useUi } from "./ui";
import { HANDWRITING, useHandwriting, type HandKey } from "@/lib/annotations";

const SAMPLE = "Read this twice. Still not over that ending.";

/** Settings: pick the handwriting your margin notes are written in. */
export function HandwritingSheet() {
  const { profile } = useProfile();
  const { toast } = useUi();
  const [hand, setHand] = useHandwriting(profile?.id);
  return (
    <>
      {/* The handwriting fonts (copied into public/reader at build time). */}
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/reader/fonts.css" precedence="default" />
      <h3 className="text-xl">My handwriting</h3>
      <p className="mt-1 text-[13px] text-muted">Your notes in the margins of your books are written in this. Friends see it too.</p>
      <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="Handwriting">
        {(Object.keys(HANDWRITING) as HandKey[]).map((k) => {
          const h = HANDWRITING[k];
          const on = hand === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={async () => {
                const err = await setHand(k);
                if (err) toast(err);
              }}
              className={`rounded-2xl px-4 py-3 text-left ${on ? "bg-ink text-inv" : "border border-hair bg-card"}`}
            >
              <span className={`block text-xs font-semibold ${on ? "opacity-75" : "text-muted"}`}>{h.label}</span>
              <span className="mt-0.5 block leading-tight" style={{ fontFamily: h.family, fontSize: `${20 * h.size}px` }}>
                {SAMPLE}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/** The name of your handwriting, for the Settings row. */
export function HandwritingName() {
  const { profile } = useProfile();
  const [hand] = useHandwriting(profile?.id);
  return <>{HANDWRITING[hand].label}</>;
}
