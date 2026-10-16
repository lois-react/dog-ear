"use client";

import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconX } from "./icons";

/*
 * App-wide bottom sheet and toast, matching the prototype's #sheet and #toast.
 * Any screen can call useUi().openSheet(<Content />) or useUi().toast("Saved").
 */

type Ui = {
  openSheet: (content: ReactNode) => void;
  closeSheet: () => void;
  toast: (message: string) => void;
};

const UiContext = createContext<Ui | null>(null);

export function useUi() {
  const ui = use(UiContext);
  if (!ui) throw new Error("useUi must be used inside UiProvider");
  return ui;
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<ReactNode>(null);
  const [mounted, setMounted] = useState(false); // in the DOM
  const [open, setOpen] = useState(false); // slid up
  const [message, setMessage] = useState("");
  const [showToast, setShowToast] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sheetRef = useRef<HTMLDivElement>(null);

  const openSheet = useCallback((node: ReactNode) => {
    clearTimeout(closeTimer.current);
    setContent(node);
    setMounted(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
  }, []);

  const closeSheet = useCallback(() => {
    setOpen(false);
    closeTimer.current = setTimeout(() => {
      setMounted(false);
      setContent(null);
    }, 320);
  }, []);

  const toast = useCallback((m: string) => {
    setMessage(m);
    setShowToast(true);
    clearTimeout(toastTimer.current);
    // Longer messages stay a little longer, so there is time to read them.
    toastTimer.current = setTimeout(() => setShowToast(false), Math.min(4500, 2200 + m.length * 25));
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeSheet();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mounted, closeSheet]);

  useEffect(() => {
    if (open) sheetRef.current?.focus();
  }, [open]);

  return (
    <UiContext value={{ openSheet, closeSheet, toast }}>
      {children}

      {mounted && (
        <>
          <div
            onClick={closeSheet}
            className={`fixed inset-0 z-10 bg-[rgba(10,10,10,.4)] transition-opacity duration-250 ${open ? "opacity-100" : "opacity-0"}`}
          />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            className={`fixed inset-x-0 bottom-0 z-11 mx-auto max-h-[90%] max-w-[500px] md:max-w-[560px] overflow-y-auto overscroll-contain rounded-t-[28px] bg-bg px-5 pt-2.5 pb-[calc(24px+env(safe-area-inset-bottom,0px))] outline-none transition-transform duration-320 ease-[cubic-bezier(.2,.8,.2,1)] ${open ? "translate-y-0" : "translate-y-[105%]"}`}
          >
            <div className="mx-auto mb-3.5 h-[5px] w-10 rounded-[5px] bg-line" />
            {/* Stays in the top corner while a long sheet scrolls. */}
            <div className="sticky top-0 z-2 flex h-0 justify-end">
              <button
                type="button"
                onClick={closeSheet}
                aria-label="Close"
                className="-mt-3 -mr-1.5 grid h-9 w-9 place-items-center rounded-full bg-soft text-ink"
              >
                <IconX className="h-4 w-4" />
              </button>
            </div>
            {content}
          </div>
        </>
      )}

      <div
        role="status"
        className={`pointer-events-none fixed top-[calc(16px+env(safe-area-inset-top,0px))] left-1/2 z-20 w-max max-w-[min(360px,calc(100vw-32px))] -translate-x-1/2 rounded-[20px] bg-ink px-[18px] py-2.5 text-center text-[13px] leading-[1.4] font-medium text-balance text-inv shadow-pop transition-all duration-300 ${showToast ? "translate-y-0 opacity-100" : "-translate-y-5 opacity-0"}`}
      >
        {message}
      </div>
    </UiContext>
  );
}
