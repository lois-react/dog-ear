"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { IconX } from "./icons";

const KEY = "dogear-moves";

/** Counts page changes inside the app, so Close knows whether "back" stays in Pagecove. */
export function NavTracker() {
  const path = usePathname();
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, String(Number(sessionStorage.getItem(KEY) ?? "-1") + 1));
    } catch {}
  }, [path]);
  return null;
}

/** Back to the previous page if it was inside Pagecove, otherwise to `fallback` (say, when opened from a WhatsApp link). */
export function useGoBack(fallback = "/") {
  const router = useRouter();
  return () => {
    let moves = 0;
    try {
      moves = Number(sessionStorage.getItem(KEY) ?? "0");
    } catch {}
    if (moves > 0) router.back();
    else router.push(fallback);
  };
}

/** Close a standalone page: back to where you came from in the app, or to a fallback. The home-screen app has no back button. */
export function CloseButton({ fallback = "/" }: { fallback?: string }) {
  const close = useGoBack(fallback);
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={close}
      className="grid h-[42px] w-[42px] flex-none place-items-center rounded-full border border-hair bg-card shadow-card"
    >
      <IconX className="h-[18px] w-[18px]" />
    </button>
  );
}
