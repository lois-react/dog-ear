"use client";

import { useState } from "react";
import { TopBar } from "@/components/top-bar";
import { PageTitle, Section } from "@/components/bits";
import { IconBolt, IconCozy, IconLaughs, IconMoon, IconSearch, IconSwoon, IconTears } from "@/components/icons";
import { useUi } from "@/components/ui";
import { SearchSheet } from "@/components/book-sheets";

const MOODS = [
  { key: "swoony", label: "Swoony", Icon: IconSwoon },
  { key: "funny", label: "Funny", Icon: IconLaughs },
  { key: "cry", label: "A good cry", Icon: IconTears },
  { key: "dark", label: "Dark and spooky", Icon: IconMoon },
  { key: "cozy", label: "Cozy", Icon: IconCozy },
  { key: "short", label: "Short reads", Icon: IconBolt },
];

// Phase 1: the Discover layout. Mood, trope and friends' picks fill in at Phase 5.
export default function DiscoverPage() {
  const { openSheet } = useUi();
  const [mood, setMood] = useState("swoony");

  return (
    <>
      <TopBar />
      <PageTitle title="Discover" sub="Find your next read by how you want to feel." />

      <button
        type="button"
        onClick={() => openSheet(<SearchSheet />)}
        className="mt-4 flex w-full items-center gap-2.5 rounded-2xl border border-hair bg-card px-4 py-3.5 text-left text-sm text-muted shadow-card"
      >
        <IconSearch className="h-[18px] w-[18px]" />
        Search title or author
      </button>

      <Section title="What's your mood?" />
      <div className="grid grid-cols-3 gap-2.5">
        {MOODS.map(({ key, label, Icon }) => {
          const on = key === mood;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => setMood(key)}
              className={`flex flex-col items-start gap-2 rounded-[18px] px-2.5 py-3.5 text-left text-[13px] font-semibold shadow-card ${on ? "border border-transparent bg-ink text-inv" : "border border-hair bg-card"}`}
            >
              <Icon className="h-5 w-5" />
              {label}
            </button>
          );
        })}
      </div>
      <p className="py-2.5 text-[13px] text-muted">Nothing here yet.</p>

      <Section title="Your friends loved" note="not on your shelf" />
      <p className="py-2.5 text-[13px] text-muted">Nothing here yet.</p>
    </>
  );
}
