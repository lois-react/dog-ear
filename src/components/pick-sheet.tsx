"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Cover } from "./cover";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import type { ShelfEntry } from "@/lib/books";

/** "Can't decide?": shuffles through your Up next pile and lands on one. */
export function PickSheet({ pile }: { pile: ShelfEntry[] }) {
  const { setStatus } = useShelf();
  const { closeSheet, toast } = useUi();
  const router = useRouter();
  const [shown, setShown] = useState(0);
  const [done, setDone] = useState(false);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pick = Math.floor(Math.random() * pile.length);
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (reduce || pile.length === 1) {
      timers.push(setTimeout(() => (setShown(pick), setDone(true)), 0));
    } else {
      // Fast at first, then slowing down, like a wheel coming to rest.
      let t = 0;
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        t += 60 + i * i * 2.2;
        const last = i === steps - 1;
        timers.push(setTimeout(() => (setShown(last ? pick : (pick + i + 1) % pile.length), last && setDone(true)), t));
      }
    }
    return () => timers.forEach(clearTimeout);
  }, [pile, round]);

  const e = pile[shown];

  async function start() {
    setBusy(true);
    const { error } = await setStatus(e.book, "reading");
    setBusy(false);
    if (error) return toast(error);
    closeSheet();
    router.push(`/book/${e.book.id}`);
    toast(`Enjoy ${e.book.title}`);
  }

  return (
    <>
      <h3 className="text-xl">{done ? "Your next read" : "Picking…"}</h3>
      <div className="text-[13px] text-muted">From your Up next pile of {pile.length}.</div>
      <div className="mt-5 flex flex-col items-center" aria-live="polite">
        <div key={done ? `done-${round}` : "spin"} className={`w-[150px] ${done ? "pick-pop" : ""}`}>
          <Cover book={e.book} />
        </div>
        <div className={`mt-3.5 text-center transition-opacity ${done ? "opacity-100" : "opacity-0"}`}>
          <b className="block text-[17px] font-semibold">{e.book.title}</b>
          <span className="text-[13px] text-muted">{e.book.author}</span>
        </div>
      </div>
      <button type="button" className="btn mt-6" disabled={!done || busy} onClick={start}>
        Start reading
      </button>
      {pile.length > 1 && (
        <div className="mt-1 text-center">
          <button
            type="button"
            className="linkbtn text-muted"
            disabled={!done}
            onClick={() => {
              setDone(false);
              setRound((r) => r + 1);
            }}
          >
            Pick again
          </button>
        </div>
      )}
    </>
  );
}
