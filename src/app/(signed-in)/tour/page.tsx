"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Cover } from "@/components/cover";
import { Avatar } from "@/components/avatar";
import { LogoMark } from "@/components/logo";
import { IconLock } from "@/components/icons";
import { SearchSheet } from "@/components/book-sheets";
import { AddFriendsSheet } from "@/components/friends-sheets";
import { useProfile } from "@/components/profile-provider";
import { useUi } from "@/components/ui";
import { TABS, TAB_KEYS } from "@/lib/annotations";
import { APP_NAME } from "@/config/app";
import { TOUR_KEY } from "@/lib/profile";

const FRANK = { title: "Frankenstein", author: "Mary Shelley", cover_url: "/covers/frankenstein.jpg" };
const SAMPLE = [
  { title: "Pride and Prejudice", author: "Jane Austen", cover_url: "/covers/pride-and-prejudice.jpg", status: "Reading" },
  { title: "Frankenstein", author: "Mary Shelley", cover_url: "/covers/frankenstein.jpg", status: "Up next" },
  { title: "Jane Eyre", author: "Charlotte Brontë", cover_url: "/covers/jane-eyre.jpg", status: "Read" },
];
const MAYA = { id: "tour-maya", name: "Maya", username: null, avatar_url: "dog:3" };
const NOTE_PAGE = 198;

function Fan() {
  return (
    <div className="relative mx-auto h-[200px] w-[260px]" aria-hidden="true">
      {SAMPLE.map((b, i) => (
        <div
          key={b.title}
          className="absolute bottom-0 w-[110px] animate-[wr-pop_.8s_cubic-bezier(.2,.9,.3,1.3)_both]"
          style={{
            left: 75 + (i - 1) * 70,
            transform: `rotate(${(i - 1) * 9}deg) translateY(${Math.abs(i - 1) * 10}px)`,
            zIndex: 3 - Math.abs(i - 1),
            animationDelay: `${150 + i * 120}ms`,
          }}
        >
          <Cover book={b} className="w-full shadow-pop" style={{ borderRadius: 6 }} />
        </div>
      ))}
    </div>
  );
}

/** The spoiler lock, for real: slide your page past Maya's note to open it. */
function LockDemo() {
  const { toast } = useUi();
  const [page, setPage] = useState(150);
  const [open, setOpen] = useState(false);
  const locked = page < NOTE_PAGE;
  return (
    <div className="mx-auto w-full max-w-[340px]">
      <div className="rounded-[24px] border border-hair bg-card p-5 shadow-card">
        <div className="flex items-center gap-2.5">
          <Avatar person={MAYA} />
          <div className="min-w-0 flex-1">
            <div className="text-sm leading-[1.2] font-semibold">Maya</div>
            <div className="text-xs text-muted">{FRANK.title}</div>
          </div>
          <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-semibold">p. {NOTE_PAGE}</span>
        </div>
        <div className={`relative mt-3 flex min-h-[96px] flex-col justify-center ${open ? "reveal" : ""}`}>
          {locked && !open ? (
            <>
              <div className="lock-blur">
                <div className="h-3 w-[90%] rounded-full bg-soft" />
                <div className="mt-2 h-3 w-[70%] rounded-full bg-soft" />
                <div className="mt-2 h-3 w-[80%] rounded-full bg-soft" />
              </div>
              <span className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-inv">
                <IconLock className="h-3.5 w-3.5" />
                Reach p. {NOTE_PAGE} to read
              </span>
            </>
          ) : (
            <>
              <div className="lock-blur">
                <mark className="quote-mark text-[15px] leading-[1.5] font-semibold">Beware; for I am fearless, and therefore powerful.</mark>
                <p className="mt-2 text-sm text-muted">Chills. The creature gets all the best lines.</p>
              </div>
              <span className="lock-chip absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-inv">
                <IconLock className="h-3.5 w-3.5" />
                Unlocked
              </span>
            </>
          )}
        </div>
      </div>
      <div className="mt-4 rounded-[20px] border border-hair bg-card px-4 py-3 shadow-card">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold">You&apos;re on p. {page}</span>
          <span className="text-xs text-muted">{locked ? "Slide to turn pages" : "Nice"}</span>
        </div>
        <input
          type="range"
          min={150}
          max={230}
          value={page}
          aria-label="Your page"
          data-no-swipe
          onChange={(e) => {
            const p = Number(e.target.value);
            setPage(p);
            if (p >= NOTE_PAGE && !open) {
              setOpen(true);
              toast("You unlocked Maya's note");
            }
          }}
          className="mt-2 w-full accent-[var(--ink)]"
        />
      </div>
    </div>
  );
}

function Pill({ icon, title, sub }: { icon: string; title: string; sub: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-[20px] border border-hair bg-card p-3.5 shadow-card">
      <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-soft">
        <svg
          viewBox="0 0 24 24"
          className="h-[21px] w-[21px]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={icon} />
        </svg>
      </span>
      <span>
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="block text-[13px] leading-[1.4] text-muted">{sub}</span>
      </span>
    </div>
  );
}

type Step = { key: string; art: ReactNode; title: string; text: string };

/**
 * A short tour for new people, right after first-run setup: what Pagecove is
 * for, the spoiler lock to try with your own finger, and a first book to add.
 * Can be taken again from Settings.
 */
export default function TourPage() {
  const router = useRouter();
  const { profile } = useProfile();
  const { openSheet } = useUi();
  const [at, setAt] = useState(0);
  const startX = useRef<number | null>(null);
  const first = (profile?.name || profile?.username || "").split(" ")[0];

  const steps: Step[] = [
    {
      key: "hello",
      art: (
        <div className="flex flex-col items-center gap-8">
          <span className="text-ink">
            <LogoMark size={64} />
          </span>
          <Fan />
        </div>
      ),
      title: first ? `Welcome, ${first}.` : `Welcome to ${APP_NAME}.`,
      text: "Read with friends, without spoilers. Here's how it works, in under a minute.",
    },
    {
      key: "shelf",
      art: (
        <div className="mx-auto grid w-full max-w-[330px] grid-cols-3 gap-3">
          {SAMPLE.map((b, i) => (
            <div key={b.title} className="animate-[wr-up_.6s_cubic-bezier(.2,.8,.2,1)_both]" style={{ animationDelay: `${i * 120}ms` }}>
              <Cover book={b} className="w-full shadow-card" style={{ borderRadius: 6 }} />
              <span className="mt-2 block rounded-full bg-card py-1 text-center text-[11px] font-semibold shadow-card">{b.status}</span>
            </div>
          ))}
        </div>
      ),
      title: "Every book, in one place",
      text: "Mark what you're reading, what's up next and what you've finished. Update your page as you go and your streak and yearly goal keep up.",
    },
    {
      key: "lock",
      art: <LockDemo />,
      title: "Notes that wait for you",
      text: `Friends leave quotes, thoughts and voice notes on the page they're on. They stay locked until you get there. Try it: slide to p. ${NOTE_PAGE}.`,
    },
    {
      key: "together",
      art: (
        <div className="mx-auto flex w-full max-w-[340px] flex-col gap-2.5">
          <Pill
            icon="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 8 1 8 5"
            title="Buddy reads"
            sub="Pick a start date and read a book with friends, a few chapters a week."
          />
          <Pill icon="M4 5h16v11H9l-5 4z" title="Book clubs" sub="Up to 50 people, with a chat that's spoiler safe chapter by chapter." />
          <Pill
            icon="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"
            title="Gentle nudges"
            sub="Replies, likes and a note when a friend's thought is just ahead of you."
          />
        </div>
      ),
      title: "Read together",
      text: "Buddy reads and book clubs keep everyone on the same page, without anyone ruining the ending.",
    },
    {
      key: "ebooks",
      art: (
        <div className="mx-auto w-full max-w-[330px] rounded-[24px] border border-hair bg-card p-5 shadow-card">
          <p className="text-[15px] leading-[1.7]">
            It is a truth universally acknowledged, that a{" "}
            <span className="rounded-[3px] px-0.5" style={{ background: `${TABS.quotable.colour}90` }}>
              single man in possession of a good fortune
            </span>
            , must be in want of a wife.
          </p>
          <div className="mt-4 flex gap-1.5">
            {TAB_KEYS.map((k) => (
              <span key={k} className="flex items-center gap-1.5 rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold">
                <i className="h-2.5 w-2.5 rounded-full" style={{ background: TABS[k].colour }} />
                {TABS[k].label}
              </span>
            )).slice(0, 3)}
          </div>
        </div>
      ),
      title: "Bring your own books",
      text: "Upload EPUB and PDF files and read them here. Highlight in colour, write in the margins, and keep up to 3 saved to your account.",
    },
    {
      key: "year",
      art: (
        <div className="mx-auto grid w-full max-w-[330px] grid-cols-3 gap-2.5 text-center">
          {[
            ["9", "day streak", TABS.funny.colour],
            ["3", "badges", TABS.swoon.colour],
            ["12", "books", TABS.quotable.colour],
          ].map(([n, l, c], i) => (
            <div
              key={l}
              className="animate-[wr-pop_.7s_cubic-bezier(.2,.9,.3,1.3)_both] rounded-[20px] p-3 text-[#111]"
              style={{ background: c, animationDelay: `${i * 140}ms` }}
            >
              <div className="text-[30px] leading-none font-bold">{n}</div>
              <div className="mt-1 text-[12px] font-semibold">{l}</div>
            </div>
          ))}
          <div className="col-span-3 rounded-[20px] bg-deep p-4 text-left text-white">
            <div className="text-[11px] font-semibold tracking-[0.08em] text-[#E4D7BE] uppercase">Wrapped</div>
            <div className="text-[17px] font-bold">Your year in books, story by story</div>
          </div>
        </div>
      ),
      title: "Watch your reading grow",
      text: "Streaks, monthly challenges with badges to share, and a Wrapped every quarter and every year.",
    },
    {
      key: "start",
      art: (
        <div className="flex justify-center">
          <span className="text-ink">
            <LogoMark size={84} />
          </span>
        </div>
      ),
      title: "Let's start with a book",
      text: "Add the book you're reading now, and bring a friend or two along.",
    },
  ];
  const last = steps.length - 1;
  const step = steps[at];

  function finish(then?: () => void) {
    try {
      localStorage.removeItem(TOUR_KEY);
    } catch {}
    router.replace("/");
    if (then) setTimeout(then, 350);
  }

  // Arrow keys on a computer or iPad keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setAt((i) => Math.min(last, i + 1));
      if (e.key === "ArrowLeft") setAt((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  return (
    <main
      className="flex min-h-dvh flex-col bg-bg px-6 pt-[calc(14px+env(safe-area-inset-top,0px))] pb-[calc(24px+env(safe-area-inset-bottom,0px))]"
      onPointerDown={(e) => {
        startX.current = (e.target as HTMLElement).closest("[data-no-swipe]") ? null : e.clientX;
      }}
      onPointerUp={(e) => {
        if (startX.current === null) return;
        const dx = e.clientX - startX.current;
        startX.current = null;
        if (dx < -50) setAt((i) => Math.min(last, i + 1));
        if (dx > 50) setAt((i) => Math.max(0, i - 1));
      }}
    >
      <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col">
        <div className="flex h-10 items-center justify-between">
          <div className="flex gap-1.5" aria-hidden="true">
            {steps.map((s, i) => (
              <span key={s.key} className={`h-2 rounded-full transition-all duration-300 ${i === at ? "w-6 bg-ink" : "w-2 bg-soft"}`} />
            ))}
          </div>
          {at < last && (
            <button type="button" onClick={() => finish()} className="px-1 text-sm font-semibold text-muted">
              Skip
            </button>
          )}
        </div>

        <div key={step.key} className="flex flex-1 flex-col justify-center py-6">
          <div className="animate-[wr-up_.6s_cubic-bezier(.2,.8,.2,1)_both]">{step.art}</div>
          <div className="mt-8 animate-[wr-up_.6s_cubic-bezier(.2,.8,.2,1)_both] [animation-delay:150ms]">
            <h1 className="text-[30px] leading-[1.1] font-bold tracking-[-0.02em]">{step.title}</h1>
            <p className="mt-2.5 text-[15px] leading-[1.55] text-muted">{step.text}</p>
          </div>
        </div>

        {at < last ? (
          <div className="flex gap-2.5">
            {at > 0 && (
              <button type="button" onClick={() => setAt(at - 1)} className="rounded-full border border-line px-5 py-3.5 text-[15px] font-semibold">
                Back
              </button>
            )}
            <button type="button" onClick={() => setAt(at + 1)} className="flex-1 rounded-full bg-ink px-5 py-3.5 text-[15px] font-semibold text-inv">
              {at === 0 ? "Show me" : "Next"}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => finish(() => openSheet(<SearchSheet />))}
              className="rounded-full bg-ink px-5 py-3.5 text-[15px] font-semibold text-inv"
            >
              Add a book I&apos;m reading
            </button>
            <button
              type="button"
              onClick={() => finish(() => openSheet(<AddFriendsSheet />))}
              className="rounded-full border border-line px-5 py-3.5 text-[15px] font-semibold"
            >
              Add friends
            </button>
            <button type="button" onClick={() => finish()} className="py-2 text-sm font-semibold text-muted">
              Look around first
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
