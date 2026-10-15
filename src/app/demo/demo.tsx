"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { Cover } from "@/components/cover";
import { Logo } from "@/components/logo";
import { Section } from "@/components/bits";
import { CloseButton } from "@/components/close-button";
import { IconLock } from "@/components/icons";
import { useUi } from "@/components/ui";
import { APP_NAME } from "@/config/app";

/*
 * "Look around first": a read-only demo with sample books and friends, as in
 * the prototype. Nothing here touches the database or is saved.
 */

const PAGES = 280;
const FRANK = { title: "Frankenstein", author: "Mary Shelley", cover_url: "/covers/frankenstein.jpg" };
const FRIENDS = {
  maya: { id: "demo-maya", name: "Maya", avatar_url: "dog:3" },
  theo: { id: "demo-theo", name: "Theo", avatar_url: "dog:7" },
  you: { id: "demo-you", name: "You", avatar_url: "dog:1" },
};
type Who = keyof typeof FRIENDS;
type DemoNote = { id: string; by: Who; page: number; kind: "quote" | "thought" | "voice"; quote?: string; text?: string; secs?: number; ago: string };

const NOTES: DemoNote[] = [
  { id: "n3", by: "maya", page: 12, kind: "thought", text: "The letters felt slow, but now I get it. Walton is Victor before it all went wrong.", ago: "1d" },
  { id: "n1", by: "theo", page: 44, kind: "voice", secs: 18, ago: "2h" },
  { id: "n4", by: "you", page: 80, kind: "thought", text: "Victor running away the second it opens its eyes. Wow.", ago: "20h" },
  { id: "n5", by: "maya", page: 150, kind: "voice", secs: 24, ago: "9h" },
  {
    id: "n2",
    by: "maya",
    page: 198,
    kind: "quote",
    quote: "Beware; for I am fearless, and therefore powerful.",
    text: "Chills. The creature gets all the best lines.",
    ago: "5h",
  },
];

const SHELF = [
  { title: "Pride and Prejudice", author: "Jane Austen", cover_url: "/covers/pride-and-prejudice.jpg", status: "Reading" },
  { title: "Jane Eyre", author: "Charlotte Brontë", cover_url: "/covers/jane-eyre.jpg", status: "Up next" },
  { title: "Frankenstein", author: "Mary Shelley", cover_url: "/covers/frankenstein.jpg", status: "Reading" },
];

export function Demo() {
  const { toast } = useUi();
  const [page, setPage] = useState(96);
  const [revealing, setRevealing] = useState<Set<string>>(new Set());
  const last = useRef(96);

  function move(p: number) {
    const opened = NOTES.filter((n) => n.by !== "you" && n.page > last.current && n.page <= p).map((n) => n.id);
    last.current = Math.max(last.current, p);
    setPage(p);
    if (opened.length) {
      setRevealing(new Set(opened));
      toast(opened.length === 1 ? "1 note unlocked" : `${opened.length} notes unlocked`);
      setTimeout(() => setRevealing(new Set()), 1400);
    }
  }

  const pct = (page / PAGES) * 100;
  const markerAt = NOTES.findIndex((n) => n.page > page);

  return (
    <main className="mx-auto max-w-[460px] px-5 pt-5 pb-16 md:max-w-[640px]">
      <div className="flex items-center justify-between">
        <Logo />
        <CloseButton fallback="/signin" />
      </div>
      <div className="mt-4 rounded-2xl bg-hl px-4 py-3 text-[13px]">
        <b className="font-semibold">You&apos;re looking around.</b> These are sample books and friends; nothing here is saved.
      </div>

      <Section title="Currently reading" note="try the slider" />
      <div className="rounded-[26px] bg-[#111] p-5 text-white">
        <div className="flex items-center gap-4">
          <Cover book={FRANK} className="w-[86px] flex-none" />
          <div className="min-w-0">
            <div className="text-xs text-white/60">{Math.round(pct)}% read</div>
            <div className="text-2xl leading-tight font-bold">{FRANK.title}</div>
            <div className="text-sm text-white/70">{FRANK.author}</div>
          </div>
        </div>
        <div className="mt-5 flex items-baseline justify-between">
          <span className="text-lg font-bold">
            p. {page} <span className="text-sm font-normal text-white/60">of {PAGES}</span>
          </span>
          <span className="flex">
            {(["maya", "theo"] as const).map((w, i) => (
              <span key={w} className={i ? "-ml-2" : ""} title={`${FRIENDS[w].name} is on p. ${w === "maya" ? 210 : 64}`}>
                <Avatar person={FRIENDS[w]} size={28} className="border-2 border-[#111]" />
              </span>
            ))}
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={PAGES}
          value={page}
          aria-label="Your page"
          onChange={(e) => move(Number(e.target.value))}
          className="mt-2 w-full accent-[#FFFDF9]"
        />
        <p className="mt-1 text-xs text-white/60">Maya is on p. 210 and Theo on p. 64. Slide past a note&apos;s page to unlock it.</p>
      </div>

      <Section title="Notes in the margins" note={`${NOTES.length} so far`} />
      <div className="flex flex-col gap-3">
        {NOTES.map((n, i) => (
          <div key={n.id}>
            {i === markerAt && <Marker page={page} />}
            <NoteCard note={n} locked={n.by !== "you" && n.page > page} revealing={revealing.has(n.id)} />
          </div>
        ))}
        {markerAt === -1 && <Marker page={page} />}
      </div>

      <Section title="Your shelf" />
      <div className="grid grid-cols-3 gap-3">
        {SHELF.map((b) => (
          <div key={b.title}>
            <Cover book={b} />
            <div className="mt-1.5 line-clamp-2 text-[11px] leading-[1.25] font-semibold">{b.title}</div>
            <div className="text-[11px] text-muted">{b.status}</div>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-[26px] border border-hair bg-card p-6 text-center shadow-card">
        <h2 className="text-xl">Read with your friends</h2>
        <p className="mt-1.5 text-[13px] text-muted">
          Track your books, save the lines you love, and see friends&apos; notes as you reach their page. {APP_NAME} is invite-only for now, so
          you&apos;ll need a code from a friend.
        </p>
        <Link href="/signin" className="btn mt-5 block">
          Create your account
        </Link>
      </div>
    </main>
  );
}

function Marker({ page }: { page: number }) {
  return (
    <div className="my-1 flex justify-center">
      <span className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-semibold text-inv">You&apos;re on p. {page}</span>
    </div>
  );
}

function NoteCard({ note, locked, revealing }: { note: DemoNote; locked: boolean; revealing: boolean }) {
  const who = FRIENDS[note.by];
  return (
    <div className="flex flex-col rounded-[24px] border border-hair bg-card p-5 shadow-card">
      <div className="flex items-center gap-2.5">
        <Avatar person={who} />
        <div className="min-w-0">
          <div className="truncate text-sm leading-[1.2] font-semibold">{who.name}</div>
          <div className="text-xs text-muted">{locked ? "" : `${note.ago} ago`}</div>
        </div>
        <span className="ml-auto rounded-full bg-soft px-2.5 py-1 text-xs font-semibold">p. {note.page}</span>
      </div>
      <div className="flex flex-col gap-2.5 pt-3 pb-1">
        {locked || revealing ? (
          <div className={`relative flex min-h-[90px] flex-col justify-center ${revealing ? "reveal" : ""}`}>
            <div className="lock-blur">{revealing ? <Body note={note} /> : <Placeholder />}</div>
            <span className="lock-chip absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-inv">
              <IconLock className="h-3.5 w-3.5" />
              {revealing ? "Unlocked" : `Reach p. ${note.page} to read`}
            </span>
          </div>
        ) : (
          <Body note={note} />
        )}
      </div>
    </div>
  );
}

function Body({ note }: { note: DemoNote }) {
  if (note.kind === "quote")
    return (
      <>
        <p className="m-0 text-lg leading-normal font-medium tracking-[-0.01em]">
          <mark className="quote-mark">{note.quote}</mark>
        </p>
        {note.text && <p className="m-0 text-[15px] text-muted">{note.text}</p>}
      </>
    );
  if (note.kind === "thought") return <p className="m-0 text-[19px] leading-[1.45] font-medium tracking-[-0.01em]">{note.text}</p>;
  return (
    <div className="flex items-center gap-3 rounded-full bg-soft py-1.5 pr-4 pl-1.5">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-ink text-inv">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
      </span>
      <span className="flex h-[30px] flex-1 items-center gap-0.5" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <i key={i} className="min-h-[3px] flex-1 rounded-[3px] bg-muted opacity-60" style={{ height: `${30 + ((i * 37) % 70)}%` }} />
        ))}
      </span>
      <span className="text-xs text-muted">0:{String(note.secs ?? 0).padStart(2, "0")}</span>
    </div>
  );
}

function Placeholder() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <span className="h-4 w-[92%] rounded bg-hl" />
      <span className="h-4 w-[78%] rounded bg-hl" />
      <span className="h-4 w-[60%] rounded bg-hl" />
    </div>
  );
}
