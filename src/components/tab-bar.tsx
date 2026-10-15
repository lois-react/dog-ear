"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconDiscover, IconHome, IconShelf, IconYou } from "./icons";

const TABS = [
  { href: "/", label: "Home", Icon: IconHome },
  { href: "/discover", label: "Discover", Icon: IconDiscover },
  { href: "/shelf", label: "Shelf", Icon: IconShelf },
  { href: "/you", label: "You", Icon: IconYou },
];

/** The floating black pill tab bar. Only the active tab shows its label. */
export function TabBar() {
  return (
    <Suspense fallback={<Bar pathname={null} />}>
      <LiveBar />
    </Suspense>
  );
}

function LiveBar() {
  return <Bar pathname={usePathname()} />;
}

/** Slides away while you scroll down (so it never sits on top of books), back when you scroll up. */
function useTucked(pathname: string | null) {
  // Remembers which page it was tucked on, so a new page always starts with the bar showing.
  const [tuckedOn, setTuckedOn] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const here = location.pathname;
    const setTucked = (t: boolean) => setTuckedOn(t ? here : undefined);
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const nearBottom = y + window.innerHeight >= document.documentElement.scrollHeight - 40;
      if (y < 40 || nearBottom) setTucked(false);
      else if (y > last + 6) setTucked(true);
      else if (y < last - 6) setTucked(false);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);
  return tuckedOn !== undefined && tuckedOn === pathname;
}

function Bar({ pathname }: { pathname: string | null }) {
  const tucked = useTucked(pathname);
  const active = (href: string) => !!pathname && (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <nav
      aria-label="Main"
      className={`fixed bottom-[calc(14px+env(safe-area-inset-bottom,0px))] left-1/2 z-6 flex -translate-x-1/2 gap-1 rounded-full bg-ink p-1.5 shadow-pop transition-[translate,opacity] duration-300 ${tucked ? "pointer-events-none translate-y-[calc(100%+40px)] opacity-0" : ""}`}
    >
      {TABS.map(({ href, label, Icon }) => {
        const on = active(href);
        return (
          <Link
            key={href}
            href={href}
            aria-label={label}
            aria-current={on ? "page" : undefined}
            className={`flex items-center gap-2 rounded-full px-3.5 py-2.5 text-[13px] font-medium ${on ? "bg-inv text-ink" : "text-inv opacity-60"}`}
          >
            <Icon className="h-[18px] w-[18px]" />
            {on && <span>{label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
