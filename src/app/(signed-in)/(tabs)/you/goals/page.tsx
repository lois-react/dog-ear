"use client";

import { GoalRing } from "@/components/goal-ring";
import { ReadingStats, RecapButton } from "@/components/reading-stats";
import { ChallengesCard } from "@/components/challenges-card";
import { WrappedCard } from "@/components/wrapped-entry";
import { GoalSheet } from "@/components/profile-sheets";
import { TogetherHeader } from "@/components/together-bits";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { finishedThisYear } from "@/lib/books";

/** Reading goals: your yearly goal, stats, calendar, challenges and recap. */
export default function GoalsPage() {
  const { profile, updateProfile } = useProfile();
  const { shelf } = useShelf();
  const { openSheet, closeSheet, toast } = useUi();
  if (!profile) return <TogetherHeader kicker="You" title="Reading goals" />;
  const done = finishedThisYear(shelf);
  const goal = profile.yearly_goal;

  return (
    <>
      <TogetherHeader kicker="You" title="Reading goals" />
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

      <WrappedCard />
      <RecapButton />
      <ReadingStats />
      <ChallengesCard />
    </>
  );
}
