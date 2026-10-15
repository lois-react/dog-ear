"use client";

import Link from "next/link";
import { Avatar } from "./avatar";
import { IconBell, IconSearch } from "./icons";
import { useProfile } from "./profile-provider";
import { useUi } from "./ui";
import { greeting } from "@/lib/profile";
import { SearchSheet } from "./book-sheets";
import { ActivitySheet, useUnread } from "./activity";

/** Avatar and greeting on the left, search and activity on the right (prototype .tb). */
/** Avatar and greeting, the bell, and (on Discover only) search. */
export function TopBar({ search = false }: { search?: boolean }) {
  const { profile } = useProfile();
  const { openSheet } = useUi();
  const unread = useUnread();
  if (!profile) return <TopBarSkeleton />;

  const first = (profile.name || profile.username || "").split(" ")[0];

  return (
    <header className="flex items-center gap-3 pt-[18px] pb-1">
      <Link href="/you" className="flex min-w-0 flex-1 items-center gap-2.5" aria-label="Your profile">
        <Avatar person={profile} />
        <span className="min-w-0">
          <span className="block text-xs leading-[1.2] text-muted">{greeting()}</span>
          <span className="block truncate text-[15px] leading-[1.25] font-semibold">{first}</span>
        </span>
      </Link>
      {search && (
        <IconButton label="Search books" onClick={() => openSheet(<SearchSheet />)}>
          <IconSearch className="h-[19px] w-[19px]" />
        </IconButton>
      )}
      <IconButton label={unread ? `Activity, ${unread} new` : "Activity"} onClick={() => openSheet(<ActivitySheet />)}>
        <IconBell className="h-[19px] w-[19px]" />
        {unread > 0 && <span className="absolute top-2 right-[9px] h-2 w-2 rounded-full border-2 border-card bg-alert" />}
      </IconButton>
    </header>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="relative grid h-[42px] w-[42px] flex-none place-items-center rounded-full border border-hair bg-card text-ink shadow-card"
    >
      {children}
    </button>
  );
}

function TopBarSkeleton() {
  return (
    <header className="flex items-center gap-3 pt-[18px] pb-1" aria-hidden="true">
      <span className="h-9 w-9 rounded-full bg-soft" />
      <span className="flex-1">
        <span className="block h-2.5 w-20 rounded bg-soft" />
        <span className="mt-1.5 block h-3 w-14 rounded bg-soft" />
      </span>
      <span className="h-[42px] w-[42px] rounded-full bg-soft" />
      <span className="h-[42px] w-[42px] rounded-full bg-soft" />
    </header>
  );
}
