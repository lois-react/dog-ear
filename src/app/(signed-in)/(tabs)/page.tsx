"use client";

import Link from "next/link";
import { TopBar } from "@/components/top-bar";
import { Empty, Section } from "@/components/bits";
import { IconClock, IconFlame, IconTarget } from "@/components/icons";
import { useProfile } from "@/components/profile-provider";

// Phase 1: the Home layout with honest empty states. Books, notes and stats
// fill in from Phase 2 onwards.
export default function HomePage() {
  const { profile } = useProfile();

  return (
    <>
      <TopBar />

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <Stat icon={<IconFlame />} label="Streak" value={0} unit=" days" />
        <Stat icon={<IconTarget />} label="Goal" value={0} unit={`/${profile?.yearly_goal ?? "–"}`} />
        <Stat icon={<IconClock />} label="This week" value={0} unit=" min" />
      </div>

      <Section title="Currently reading" note="0 books" />
      <Empty>Pick a book to start.</Empty>

      <Section title="From your friends" note="Swipe through" />
      <Empty>Notes from friends show up here as you read together.</Empty>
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
