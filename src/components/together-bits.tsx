"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { IconBack } from "./icons";
import { Avatar } from "./avatar";
import type { Member } from "@/lib/together";

/** Back button and title for buddy read and club pages. */
export function TogetherHeader({ kicker, title }: { kicker: string; title: ReactNode }) {
  const router = useRouter();
  return (
    <header className="flex items-center gap-3 pt-[18px]">
      <button
        type="button"
        aria-label="Back"
        onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
        className="grid h-[42px] w-[42px] flex-none place-items-center rounded-full border border-hair bg-card shadow-card"
      >
        <IconBack className="h-[18px] w-[18px]" />
      </button>
      <div className="min-w-0">
        <div className="text-xs text-muted">{kicker}</div>
        <h1 className="truncate text-xl leading-tight">{title}</h1>
      </div>
    </header>
  );
}

export function personOf(m: Member) {
  return { id: m.user_id, name: m.name, username: m.username, avatar_url: m.avatar_url };
}

/** Overlapping avatars of who's in. */
export function Faces({ members, size = 30 }: { members: Member[]; size?: number }) {
  return (
    <span className="flex">
      {members.slice(0, 6).map((m, i) => (
        <span key={m.user_id} className={i ? "-ml-2" : ""}>
          <Avatar person={personOf(m)} size={size} className="border-2 border-card" />
        </span>
      ))}
    </span>
  );
}
