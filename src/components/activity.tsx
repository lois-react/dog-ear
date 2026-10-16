"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "./avatar";
import { Cover } from "./cover";
import { LogoMark } from "./logo";
import { useFriends, type Person } from "./friends-provider";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { BOOK_COLUMNS, type Book } from "@/lib/books";
import { ago } from "@/lib/notes";

type Item = {
  id: string;
  actor_id: string;
  kind:
    | "like"
    | "reply"
    | "friend_request"
    | "friend_accepted"
    | "invite"
    | "started"
    | "finished"
    | "buddy_invite"
    | "club_invite"
    | "checkpoint"
    | "club_like"
    | "club_comment"
    | "club_announcement"
    | "buddy_message"
    | "buddy_like"
    | "buddy_comment"
    | "nudge";
  book_id: string | null;
  buddy_id?: string | null;
  club_id?: string | null;
  detail?: string | null;
  /** Where a nudge from Pagecove opens. */
  link?: string | null;
  created_at: string;
  read_at: string | null;
};

/** How many unread items you have; refreshes every minute and when the app comes back. */
export function useUnread() {
  const [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    const { count: n } = await supabaseBrowser()
      .from("activity")
      .select("id", { count: "exact", head: true })
      .is("read_at", null);
    setCount(n ?? 0);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the server
    refresh();
    const t = setInterval(refresh, 60_000);
    const onShow = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("dogear:activity-read", refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("dogear:activity-read", refresh);
    };
  }, [refresh]);
  return count;
}

/** The bell's sheet (prototype activitySheet). */
export function ActivitySheet() {
  const { closeSheet, toast } = useUi();
  const { accept } = useFriends();
  const { setStatus } = useShelf();
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [books, setBooks] = useState<Map<string, Book>>(new Map());
  const [clubs, setClubs] = useState<Map<string, string>>(new Map());
  const [done, setDone] = useState<Set<string>>(new Set());

  useEffect(() => {
    (async () => {
      const supabase = supabaseBrowser();
      const { data } = await supabase
        .from("activity")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      const list = (data as Item[]) ?? [];
      const actorIds = [...new Set(list.map((i) => i.actor_id))];
      const bookIds = [
        ...new Set(list.map((i) => i.book_id).filter((b): b is string => !!b)),
      ];
      const clubIds = [
        ...new Set(list.map((i) => i.club_id).filter((c): c is string => !!c)),
      ];
      const [{ data: ps }, { data: bs }, { data: cs }] = await Promise.all([
        actorIds.length
          ? supabase
              .from("profiles")
              .select("id, name, username, avatar_url")
              .in("id", actorIds)
          : Promise.resolve({ data: [] }),
        bookIds.length
          ? supabase.from("books").select(BOOK_COLUMNS).in("id", bookIds)
          : Promise.resolve({ data: [] }),
        clubIds.length
          ? supabase.from("clubs").select("id, name").in("id", clubIds)
          : Promise.resolve({ data: [] }),
      ]);
      setClubs(
        new Map(
          ((cs as { id: string; name: string }[]) ?? []).map((c) => [
            c.id,
            c.name,
          ]),
        ),
      );
      setPeople(new Map(((ps as Person[]) ?? []).map((p) => [p.id, p])));
      setBooks(new Map(((bs as Book[]) ?? []).map((b) => [b.id, b])));
      setItems(list);
      // Opening the bell marks everything as seen.
      if (list.some((i) => !i.read_at)) {
        await supabase
          .from("activity")
          .update({ read_at: new Date().toISOString() })
          .is("read_at", null);
        window.dispatchEvent(new Event("dogear:activity-read"));
      }
    })();
  }, []);

  function open(i: Item) {
    const to = i.link
      ? i.link
      : i.buddy_id
        ? `/buddy/${i.buddy_id}`
        : i.club_id
          ? `/club/${i.club_id}`
          : i.book_id
            ? `/book/${i.book_id}`
            : null;
    if (!to) return;
    closeSheet();
    router.push(to);
  }

  return (
    <>
      <h3 className="text-xl">Activity</h3>
      <div className="mt-2">
        {items?.map((i) => {
          const who = people.get(i.actor_id);
          const book = i.book_id ? books.get(i.book_id) : undefined;
          const title = (
            <b className="font-semibold">{book?.title ?? "a book"}</b>
          );
          const club = (
            <b className="font-semibold">
              {(i.club_id && clubs.get(i.club_id)) || "your book club"}
            </b>
          );
          const text = {
            like: <>liked your note on {title}</>,
            reply: <>replied to your note on {title}</>,
            friend_request: <>wants to be friends</>,
            friend_accepted: <>is now your friend</>,
            invite: <>invited you to read {title} together</>,
            started: <>started {title}</>,
            finished: <>finished {title}</>,
            buddy_invite: <>invited you to a buddy read of {title}</>,
            club_invite: (
              <>
                invited you to the book club{" "}
                <b className="font-semibold">{i.detail}</b>
              </>
            ),
            checkpoint: (
              <>
                Buddy read stop tomorrow: reach {i.detail} in {title}
              </>
            ),
            club_like: <>liked your post in {club}</>,
            club_comment: <>commented on your post in {club}</>,
            club_announcement: <>posted an announcement in {club}</>,
            buddy_message: <>wrote in your buddy read of {title}</>,
            buddy_like: <>liked your message in the buddy read of {title}</>,
            buddy_comment: (
              <>commented on your message in the buddy read of {title}</>
            ),
            nudge: <>{i.detail}</>,
          }[i.kind];
          const fromApp = i.kind === "nudge";
          return (
            <div
              key={i.id}
              className="flex items-center gap-3 border-b border-line py-3 last:border-0"
            >
              {fromApp ? (
                <LogoMark size={36} className="flex-none text-ink" />
              ) : (
                <Avatar person={who ?? { id: i.actor_id, name: "?" }} />
              )}
              <button
                type="button"
                className="flex-1 text-left text-sm leading-[1.4]"
                onClick={() => open(i)}
                disabled={!i.link && !i.book_id && !i.buddy_id && !i.club_id}
              >
                {i.kind !== "checkpoint" && !fromApp && (
                  <b className="font-semibold">
                    {who?.name || who?.username || "Someone"}
                  </b>
                )}{" "}
                {text}
                <span className="block text-xs text-muted">
                  {ago(i.created_at)}
                </span>
              </button>
              {i.kind === "friend_request" && !done.has(i.id) && (
                <button
                  type="button"
                  className="rounded-full bg-ink px-3.5 py-[7px] text-[13px] font-semibold text-inv"
                  onClick={async () => {
                    if (await accept(i.actor_id)) {
                      setDone((d) => new Set(d).add(i.id));
                      toast(`You and ${who?.name || "they"} are friends`);
                    } else toast("Couldn't accept. Try again.");
                  }}
                >
                  Accept
                </button>
              )}
              {i.kind === "invite" && book && !done.has(i.id) && (
                <button
                  type="button"
                  className="pill"
                  onClick={async () => {
                    const { error } = await setStatus(book, "want");
                    if (error) return toast(error);
                    setDone((d) => new Set(d).add(i.id));
                    toast("Added to Up next");
                  }}
                >
                  Add to Up next
                </button>
              )}
              {(i.kind === "buddy_invite" || i.kind === "club_invite") && (
                <button type="button" className="pill" onClick={() => open(i)}>
                  See invite
                </button>
              )}
              {book &&
                !["invite", "buddy_invite", "club_invite"].includes(i.kind) && (
                  <button
                    type="button"
                    onClick={() => open(i)}
                    aria-label={`Open ${book.title}`}
                    className="w-[30px] flex-none"
                  >
                    <Cover
                      thumb
                      book={book}
                      style={{ borderRadius: 3, padding: 2 }}
                    />
                  </button>
                )}
            </div>
          );
        })}
        {items && !items.length && (
          <p className="py-6 text-center text-[13px] text-muted">
            Nothing new yet. Likes, replies and friends&apos; reading show up
            here.
          </p>
        )}
        {!items && (
          <p className="py-6 text-center text-[13px] text-muted">Loading…</p>
        )}
      </div>
    </>
  );
}
