"use client";

import Link from "next/link";
import { TopBar } from "@/components/top-bar";
import { Card, PageTitle } from "@/components/bits";
import { Avatar } from "@/components/avatar";
import { GoalRing } from "@/components/goal-ring";
import { ReadingStats, RecapButton, SavedLines } from "@/components/reading-stats";
import { PrivacyCard } from "@/components/safety-sheets";
import { PushCard } from "@/components/push-card";
import { PublicLinkCard } from "@/components/public-link-card";
import { ChallengesCard } from "@/components/challenges-card";
import { ImportSheet } from "@/components/import-sheet";
import { ReadingPrefsSheet } from "@/components/prefs";
import { EbooksSheet } from "@/components/ebook-sheets";
import { GoalSheet, ProfileSheet } from "@/components/profile-sheets";
import { useProfile } from "@/components/profile-provider";
import { useUi } from "@/components/ui";
import { applyTheme, THEMES, type Theme } from "@/lib/theme";
import { saveErrorText } from "@/lib/profile";
import { finishedThisYear } from "@/lib/books";
import { useShelf } from "@/components/shelf-provider";
import { useFriends } from "@/components/friends-provider";
import { AddFriendsSheet, FriendSheet, PersonRow } from "@/components/friends-sheets";

export default function YouPage() {
  const { profile, updateProfile, signOut } = useProfile();
  const { shelf } = useShelf();
  const { openSheet, closeSheet, toast } = useUi();

  if (!profile) return <TopBar />;

  const done = finishedThisYear(shelf);
  const goal = profile.yearly_goal;

  async function setTheme(theme: Theme) {
    applyTheme(theme); // instant
    const { error } = await updateProfile({ theme });
    if (error) toast("Couldn't save that. Check your connection.");
  }

  return (
    <>
      <TopBar />
      <PageTitle title="Your reading" />

      <div className="mt-[18px] flex items-center gap-[18px] rounded-[26px] border border-hair bg-deep p-5 text-white">
        <GoalRing done={done} goal={goal} />
        <div>
          <h3 className="text-xl leading-[1.2]">
            {done} of {goal} books this year
          </h3>
          <p className="mt-1 mb-2.5 text-[13px] opacity-70">{goal - done > 0 ? `${goal - done} to go` : "Goal reached!"}</p>
          <button
            type="button"
            className="pill border-white/30 text-white"
            onClick={() =>
              openSheet(
                <GoalSheet
                  initial={goal}
                  onSave={async (n) => {
                    const { error } = await updateProfile({ yearly_goal: n });
                    if (error) return toast("Couldn't save your goal. Try again.");
                    closeSheet();
                    toast("Goal saved");
                  }}
                />,
              )
            }
          >
            Change goal
          </button>
        </div>
      </div>

      <RecapButton />
      <ReadingStats />
      <ChallengesCard />

      <Card className="mt-3 flex items-center gap-3.5">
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

      <FriendsCard />
      <PublicLinkCard />

      <Card className="mt-3">
        <div className="text-xs text-muted">Appearance</div>
        <div className="mt-2.5 flex rounded-full bg-soft p-1" role="radiogroup" aria-label="Appearance">
          {THEMES.map((t) => {
            const on = profile.theme === t.value;
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setTheme(t.value)}
                className={`flex-auto rounded-full px-2 py-[9px] text-[13px] font-medium whitespace-nowrap ${on ? "bg-card text-ink shadow-seg" : "text-muted"}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </Card>

      <button
        type="button"
        onClick={() => openSheet(<ReadingPrefsSheet />)}
        className="mt-3 w-full rounded-[22px] border border-hair bg-card p-4 text-left shadow-card"
      >
        <b className="block text-[15px] font-semibold">Reading preferences</b>
        <span className="text-xs text-muted">Favourite books, tropes, genres and spotlights for Discover</span>
      </button>

      <button
        type="button"
        onClick={() => openSheet(<EbooksSheet />)}
        className="mt-3 w-full rounded-[22px] border border-hair bg-card p-4 text-left shadow-card"
      >
        <b className="block text-[15px] font-semibold">Ebooks on this phone</b>
        <span className="text-xs text-muted">Read your own EPUB and PDF files right in Dog-ear</span>
      </button>

      <button
        type="button"
        onClick={() => openSheet(<ImportSheet />)}
        className="mt-3 w-full rounded-[22px] border border-hair bg-card p-4 text-left shadow-card"
      >
        <b className="block text-[15px] font-semibold">Import from Goodreads or StoryGraph</b>
        <span className="text-xs text-muted">Bring your shelf, ratings and finished dates with you</span>
      </button>

      <PushCard />
      <PrivacyCard />

      <SavedLines />

      <div className="mt-4 flex justify-center gap-6">
        <Link href="/reset-password" className="linkbtn text-muted">
          Change password
        </Link>
        <button type="button" className="linkbtn text-muted" onClick={signOut}>
          Sign out
        </button>
      </div>
    </>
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
                    onClick={async () => toast((await accept(p.id)) ? `You and ${p.name || p.username} are friends` : "Couldn't accept. Try again.")}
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
