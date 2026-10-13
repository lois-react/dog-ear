"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Empty } from "@/components/bits";
import { CloseButton } from "@/components/close-button";
import { useFriends, type Person } from "@/components/friends-provider";
import { useUi } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Opened from a friend's invite link: add each other in one tap. */
export function InviteView() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { refresh, friends } = useFriends();
  const { toast } = useUi();
  const [owner, setOwner] = useState<Person | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabaseBrowser()
      .rpc("invite_owner", { p_code: code })
      .then(({ data }) => setOwner((data as Person[] | null)?.[0] ?? null));
  }, [code]);

  if (owner === undefined) return null;
  if (owner === null)
    return (
      <main className="mx-auto max-w-[460px] px-5 pt-5">
        <div className="flex justify-end">
          <CloseButton />
        </div>
        <Empty className="mt-4">This invite link doesn&apos;t work any more. Ask your friend for a new one.</Empty>
      </main>
    );

  const first = owner.name?.split(" ")[0] || owner.username;
  const already = friends?.some((f) => f.id === owner.id);

  async function add() {
    setBusy(true);
    const { data } = await supabaseBrowser().rpc("accept_invite", { p_code: code });
    setBusy(false);
    if (data === "self") return toast("That's your own invite link. Share it with friends.");
    if (data !== "accepted") return toast("Couldn't add them. Try again.");
    await refresh();
    toast(`You and ${first} are friends`);
    router.replace("/");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[460px] flex-col items-center justify-center px-5 pb-16 text-center">
      <Avatar person={owner} size={88} friend />
      <h1 className="mt-5 text-[26px] leading-[1.15] tracking-[-0.02em]">{first} invited you to read together</h1>
      <p className="mt-2 text-[13px] text-muted">
        Friends see each other&apos;s notes in the margins, and each note stays locked until you reach its page.
      </p>
      {already ? (
        <button type="button" className="btn mt-7" onClick={() => router.replace("/")}>
          You&apos;re already friends. Go to Home
        </button>
      ) : (
        <button type="button" className="btn mt-7" disabled={busy} onClick={add}>
          {busy ? "Adding…" : `Add ${first} as a friend`}
        </button>
      )}
      {!already && (
        <button type="button" className="linkbtn mt-1 text-muted" onClick={() => router.replace("/")}>
          Not now
        </button>
      )}
    </main>
  );
}
