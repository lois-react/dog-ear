"use client";

import { useState } from "react";
import { Avatar } from "./avatar";
import { FormError } from "./form";
import { useFriends, type Person } from "./friends-provider";
import { useUi } from "./ui";
import { cleanUsername } from "@/lib/profile";
import { APP_NAME } from "@/config/app";

const ADD_RESULT: Record<string, string> = {
  requested: "Request sent. You'll be friends once they accept.",
  accepted: "You're now friends.",
  already_friends: "You're already friends.",
  already_requested: "You've already asked. Waiting for them to accept.",
  not_found: "No one has that username. Check the spelling.",
  self: "That's you!",
  error: "Couldn't send the request. Try again.",
};

/** Invite link and add-by-username. */
export function AddFriendsSheet() {
  const { addByUsername, inviteLink, outgoing } = useFriends();
  const { toast } = useUi();
  const [username, setUsername] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function share() {
    const link = await inviteLink();
    if (!link) return toast("Couldn't make your link. Try again.");
    const text = `Read with me on ${APP_NAME}. Our notes stay locked until we each reach the page.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: APP_NAME, text, url: link });
        return;
      } catch {
        // Fell through: closed the share sheet, or sharing isn't allowed here.
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      toast("Invite link copied");
    } catch {
      window.prompt("Copy your invite link", link);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (username.length < 3) return setResult("Type their username.");
    setBusy(true);
    const r = await addByUsername(username);
    setBusy(false);
    setResult(ADD_RESULT[r] ?? ADD_RESULT.error);
    if (r === "requested" || r === "accepted") setUsername("");
  }

  return (
    <>
      <h3 className="text-xl">Add friends</h3>
      <div className="text-[13px] text-muted">Friends see each other&apos;s notes as they read, without spoilers.</div>

      <button type="button" className="btn mt-5" onClick={share}>
        Share your invite link
      </button>
      <p className="mt-2 text-center text-xs text-muted">Anyone who opens it can add you straight away.</p>

      <form onSubmit={add} noValidate>
        <label className="field-label" htmlFor="friend-username">
          Or add by username
        </label>
        <div className="flex gap-2">
          <div className="flex flex-1 items-center gap-1 rounded-[14px] border border-line bg-card px-3.5">
            <span className="text-base text-muted" aria-hidden="true">
              @
            </span>
            <input
              id="friend-username"
              className="w-full border-0 bg-transparent py-3 text-base outline-none"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="their username"
              value={username}
              onChange={(e) => {
                setUsername(cleanUsername(e.target.value));
                setResult(null);
              }}
            />
          </div>
          <button type="submit" disabled={busy} className="rounded-[14px] bg-ink px-[18px] font-semibold text-inv disabled:opacity-50">
            Add
          </button>
        </div>
      </form>
      {result && (
        <p role="status" className="mt-2.5 text-[13px] font-medium">
          {result}
        </p>
      )}

      {outgoing.length > 0 && (
        <>
          <span className="field-label">Waiting for them to accept</span>
          <div className="flex flex-col gap-2">
            {outgoing.map((p) => (
              <PersonRow key={p.id} person={p} right={<span className="text-xs text-muted">Sent</span>} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** A friend's row; tap to remove them. */
export function FriendSheet({ person }: { person: Person }) {
  const { removeFriend } = useFriends();
  const { closeSheet, toast } = useUi();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <div className="flex items-center gap-3.5">
        <Avatar person={person} size={56} friend />
        <div>
          <h3 className="text-xl">{person.name || person.username}</h3>
          <div className="text-[13px] text-muted">@{person.username}</div>
        </div>
      </div>
      <FormError message={error} />
      <button
        type="button"
        className="btn mt-5"
        onClick={async () => {
          if (!(await removeFriend(person.id))) return setError("Couldn't remove them. Try again.");
          closeSheet();
          toast(`Removed ${person.name || person.username}`);
        }}
      >
        Remove friend
      </button>
      <p className="mt-2 text-center text-xs text-muted">You&apos;ll stop seeing each other&apos;s notes and shelves.</p>
    </>
  );
}

export function PersonRow({ person, right, onClick }: { person: Person; right?: React.ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <Avatar person={person} friend />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{person.name || person.username}</span>
        <span className="block truncate text-xs text-muted">@{person.username}</span>
      </span>
      {right}
    </>
  );
  const cls = "flex w-full items-center gap-3 rounded-2xl border border-hair bg-card px-3 py-2.5 text-left";
  return onClick ? (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
