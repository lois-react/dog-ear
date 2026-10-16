"use client";

import { WrappedBanner } from "@/components/wrapped-entry";
import Link from "next/link";
import { useEffect } from "react";
import { warmDiscover } from "@/lib/discover-data";
import { TopBar } from "@/components/top-bar";
import { Empty, Section } from "@/components/bits";
import { HeroCard } from "@/components/hero-card";
import { NoteDeck } from "@/components/note-deck";
import { useShareQuote } from "@/components/share-sheet";
import { SearchSheet } from "@/components/book-sheets";
import { IconClock, IconFlame, IconTarget } from "@/components/icons";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { finishedThisYear } from "@/lib/books";
import { last7, streak } from "@/lib/stats";
import { useStats } from "@/components/stats-provider";
import { TogetherHome } from "@/components/together-home";
import { ContinueReadingCard } from "@/components/ebook-sheets";

export default function HomePage() {
  const { profile, userId } = useProfile();
  const { shelf } = useShelf();

  // Once Home has settled, quietly prepare Discover so it opens instantly.
  const ready = !!profile && !!userId && shelf !== null;
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      warmDiscover({ userId: userId!, favIds: profile!.favourite_books, shelf }, profile!).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const { openSheet } = useUi();
  const { sessions } = useStats();
  const shareQuote = useShareQuote();
  const reading = (shelf ?? []).filter((e) => e.status === "reading");

  return (
    <>
      <TopBar />

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <Stat icon={<IconFlame />} label="Streak" value={sessions ? streak(sessions) : 0} unit=" days" />
        <Stat icon={<IconTarget />} label="Goal" value={finishedThisYear(shelf)} unit={`/${profile?.yearly_goal ?? "–"}`} />
        <Stat icon={<IconClock />} label="This week" value={sessions ? last7(sessions).minutes : 0} unit=" min" />
      </div>

      <WrappedBanner />
      <ContinueReadingCard />

      <Section title="Currently reading" note={`${reading.length} ${reading.length === 1 ? "book" : "books"}`} />
      {shelf === null ? (
        <div className="h-[220px] rounded-[26px] bg-soft" aria-hidden="true" />
      ) : reading.length ? (
        <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pt-1 pb-2.5">
          {reading.map((e) => (
            <HeroCard key={e.book.id} entry={e} />
          ))}
        </div>
      ) : (
        <button type="button" className="block w-full" onClick={() => openSheet(<SearchSheet />)}>
          <Empty>Tap here to add a book you&apos;re reading.</Empty>
        </button>
      )}

      <TogetherHome />

      <Section title="From your friends" note="Swipe through" />
      <div className="md:mx-auto md:max-w-[560px]">
        <NoteDeck onShare={(n) => shareQuote(n)} />
      </div>
    </>
  );
}

function Stat({ icon, label, value, unit }: { icon: React.ReactNode; label: string; value: number; unit: string }) {
  return (
    <Link href="/you" className="rounded-[18px] border border-hair bg-card px-3.5 py-3 text-left shadow-card">
      <div className="flex items-center gap-[5px] text-[11px] text-muted [&_svg]:h-[13px] [&_svg]:w-[13px]">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 text-xl font-bold tracking-[-0.02em]">
        {value}
        <small className="text-xs font-medium text-muted">{unit}</small>
      </div>
    </Link>
  );
}
