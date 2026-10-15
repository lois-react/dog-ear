"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * A thin bar along the top the moment you tap a link to another page, so a
 * tap always shows it worked, even while the page is on its way.
 */
export function NavProgress() {
  const path = usePathname();
  const [going, setGoing] = useState<string | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      setGoing(url.pathname);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Arrived (or gave up after a while): hide it.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the new page has arrived
    setGoing(null);
  }, [path]);
  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => setGoing(null), 10000);
    return () => clearTimeout(t);
  }, [going]);

  if (!going) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] overflow-hidden" role="progressbar" aria-label="Opening the page">
      <div className="nav-progress h-full bg-ink" />
    </div>
  );
}
