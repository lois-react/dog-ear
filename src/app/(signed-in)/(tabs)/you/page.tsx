"use client";

import Link from "next/link";
import { TopBar } from "@/components/top-bar";
import { Card, PageTitle } from "@/components/bits";
import { Avatar } from "@/components/avatar";
import { GoalRing } from "@/components/goal-ring";
import { GoalSheet, ProfileSheet } from "@/components/profile-sheets";
import { useProfile } from "@/components/profile-provider";
import { useUi } from "@/components/ui";
import { applyTheme, THEMES, type Theme } from "@/lib/theme";
import { saveErrorText } from "@/lib/profile";
import { finishedThisYear } from "@/lib/books";
import { useShelf } from "@/components/shelf-provider";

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
