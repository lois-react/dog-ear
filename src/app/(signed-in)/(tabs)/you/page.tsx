"use client";

import Link from "next/link";
import { TopBar } from "@/components/top-bar";
import { Card } from "@/components/bits";
import { Avatar } from "@/components/avatar";
import { SavedLines } from "@/components/reading-stats";
import { ProfileSheet } from "@/components/profile-sheets";
import { useProfile } from "@/components/profile-provider";
import { useStats } from "@/components/stats-provider";
import { useUi } from "@/components/ui";
import { saveErrorText } from "@/lib/profile";
import { finishedThisYear } from "@/lib/books";
import { streak } from "@/lib/stats";
import { useShelf } from "@/components/shelf-provider";
import { useFriends } from "@/components/friends-provider";
import { AddFriendsSheet, FriendSheet, PersonRow } from "@/components/friends-sheets";
import { InviteCodesCard } from "@/components/invite-codes";

/** You: your profile, the way into your goals and settings, friends and saved lines. */
export default function YouPage() {
  const { profile, updateProfile } = useProfile();
  const { shelf } = useShelf();
  const { sessions } = useStats();
  const { openSheet, closeSheet, toast } = useUi();

  if (!profile) return <TopBar />;
  const done = finishedThisYear(shelf);
  const days = sessions ? streak(sessions) : 0;

  return (
    <>
      <TopBar />
      <Card className="mt-4 flex items-center gap-3.5">
        <Avatar person={profile} size={52} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{profile.name || profile.username}</div>
          <div className="truncate text-[13px] text-muted">@{profile.username}</div>
        </div>
        <button
          type="button"
          className="pill"
          onClick={() =>
            openSheet(
              <ProfileSheet
                profile={profile}
                onSave={async (patch) => {
                  const { error } = await updateProfile(patch);
                  if (error?.code === "23505") return "That username is taken. Try another.";
                  if (error) return saveErrorText(error);
                  closeSheet();
                  toast("Profile saved");
                  return null;
                }}
              />,
            )
          }
        >
          Edit profile
        </button>
      </Card>

      <div className="mt-3 overflow-hidden rounded-[22px] border border-hair bg-card shadow-card">
        <NavRow
          href="/you/goals"
          title="Reading goals"
          sub={`${done} of ${profile.yearly_goal} books this year${days ? ` · ${days}-day streak` : ""}`}
        />
        <NavRow href="/you/settings" title="Settings" sub="Appearance, notifications, privacy, ebooks and more" />
      </div>

      <FriendsCard />
      <InviteCodesCard />
      <SavedLines />
    </>
  );
}

function NavRow({ href, title, sub }: { href: string; title: string; sub: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-0">
      <span className="min-w-0 flex-1">
        <b className="block text-[15px] font-semibold">{title}</b>
        <span className="block truncate text-xs text-muted">{sub}</span>
      </span>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-[18px] w-[18px] flex-none text-muted"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 5l7 7-7 7" />
      </svg>
    </Link>
  );
}

/** Your friends and friend requests. */
function FriendsCard() {
  const { friends, incoming, accept, removeFriend } = useFriends();
  const { openSheet, toast } = useUi();
  return (
    <Card className="mt-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs text-muted">Friends</span>
        <span className="text-xs text-muted">{friends?.length ?? ""}</span>
      </div>

      {incoming.length > 0 && (
        <div className="mt-2.5 flex flex-col gap-2">
          {incoming.map((p) => (
            <PersonRow
              key={p.id}
              person={p}
              right={
                <span className="flex gap-1.5">
                  <button
                    type="button"
                    className="rounded-full bg-ink px-3.5 py-[7px] text-[13px] font-semibold text-inv"
                    onClick={async () =>
                      toast((await accept(p.id)) ? `You and ${p.name || p.username} are friends` : "Couldn't accept. Try again.")
                    }
                  >
                    Accept
                  </button>
                  <button type="button" className="pill" onClick={() => removeFriend(p.id)} aria-label={`Decline ${p.name}`}>
                    Decline
                  </button>
                </span>
              }
            />
          ))}
        </div>
      )}

      <div className="mt-2.5 flex flex-col gap-2">
        {friends?.map((p) => (
          <PersonRow key={p.id} person={p} onClick={() => openSheet(<FriendSheet person={p} />)} />
        ))}
        {friends && !friends.length && !incoming.length && (
          <p className="text-[13px] text-muted">Add friends to read together. Their notes unlock as you reach their page.</p>
        )}
      </div>

      <button type="button" className="btn mt-3.5 py-[13px]" onClick={() => openSheet(<AddFriendsSheet />)}>
        Add friends
      </button>
    </Card>
  );
}
