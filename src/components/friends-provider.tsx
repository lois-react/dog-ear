"use client";

import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Status } from "@/lib/books";
import { useProfile } from "./profile-provider";
import { useShelf } from "./shelf-provider";

export type Person = { id: string; name: string; username: string | null; avatar_url: string | null };
export type Reader = { person: Person; status: Status; current_page: number; progress_mode: "pages" | "percent"; current_percent: number };

type Ctx = {
  friends: Person[] | null;
  incoming: Person[];
  outgoing: Person[];
  /** Anyone we know: you and your friends. */
  person: (id: string) => Person | undefined;
  /** Friends who have this book on their shelf. */
  readers: (bookId: string) => Reader[];
  refresh: () => Promise<void>;
  addByUsername: (username: string) => Promise<string>;
  accept: (id: string) => Promise<boolean>;
  removeFriend: (id: string) => Promise<boolean>;
  inviteLink: () => Promise<string | null>;
};

const FriendsContext = createContext<Ctx | null>(null);

export function useFriends() {
  const ctx = use(FriendsContext);
  if (!ctx) throw new Error("useFriends must be used inside FriendsProvider");
  return ctx;
}

const PERSON = "id, name, username, avatar_url";

/** Your friends, friend requests, and which books your friends are reading. */
export function FriendsProvider({ children }: { children: ReactNode }) {
  const supabase = supabaseBrowser();
  const { profile } = useProfile();
  const { shelf } = useShelf();
  const me = profile?.id;
  const [friends, setFriends] = useState<Person[] | null>(null);
  const [incoming, setIncoming] = useState<Person[]>([]);
  const [outgoing, setOutgoing] = useState<Person[]>([]);
  const [shelves, setShelves] = useState<
    { user_id: string; book_id: string; status: Status; current_page: number; progress_mode: "pages" | "percent"; current_percent: number }[]
  >([]);

  const refresh = useCallback(async () => {
    if (!me) return;
    const { data: rows } = await supabase.from("friendships").select("user_id, friend_id, status");
    const all = rows ?? [];
    const other = (r: { user_id: string; friend_id: string }) => (r.user_id === me ? r.friend_id : r.user_id);
    const ids = Array.from(new Set(all.map(other)));
    const { data: people } = ids.length
      ? await supabase.from("profiles").select(PERSON).in("id", ids)
      : { data: [] as Person[] };
    const byId = new Map((people ?? []).map((p) => [p.id, p as Person]));
    const pick = (f: (r: (typeof all)[number]) => boolean) =>
      all.filter(f).map((r) => byId.get(other(r))).filter((p): p is Person => !!p && !!p.username);
    const accepted = pick((r) => r.status === "accepted");
    setFriends(accepted.sort((a, b) => (a.name || "").localeCompare(b.name || "")));
    setIncoming(pick((r) => r.status === "pending" && r.friend_id === me));
    setOutgoing(pick((r) => r.status === "pending" && r.user_id === me));
    if (accepted.length) {
      const { data: sh } = await supabase
        .from("user_books")
        .select("user_id, book_id, status, current_page, progress_mode, current_percent")
        .in(
          "user_id",
          accepted.map((p) => p.id),
        );
      setShelves(sh ?? []);
    } else setShelves([]);
  }, [supabase, me]);

  useEffect(() => {
    // Load once signed in; reload friends' pages when your own shelf changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the server
    refresh();
  }, [refresh, shelf?.length]);

  const people = useMemo(() => {
    const m = new Map<string, Person>((friends ?? []).map((p) => [p.id, p]));
    for (const p of [...incoming, ...outgoing]) m.set(p.id, p);
    if (profile) m.set(profile.id, { id: profile.id, name: profile.name, username: profile.username, avatar_url: profile.avatar_url });
    return m;
  }, [friends, incoming, outgoing, profile]);

  const person = useCallback((id: string) => people.get(id), [people]);

  const readers = useCallback(
    (bookId: string) =>
      shelves
        .filter((s) => s.book_id === bookId && people.has(s.user_id) && s.user_id !== me)
        .map((s) => ({
          person: people.get(s.user_id)!,
          status: s.status,
          current_page: s.current_page,
          progress_mode: s.progress_mode,
          current_percent: Number(s.current_percent),
        })),
    [shelves, people, me],
  );

  const addByUsername = useCallback(
    async (username: string) => {
      const { data, error } = await supabase.rpc("add_friend", { p_username: username });
      if (error) return "error";
      await refresh();
      return data as string;
    },
    [supabase, refresh],
  );

  const accept = useCallback(
    async (id: string) => {
      const { error } = await supabase.from("friendships").update({ status: "accepted" }).eq("user_id", id).eq("friend_id", me);
      await refresh();
      return !error;
    },
    [supabase, me, refresh],
  );

  const removeFriend = useCallback(
    async (id: string) => {
      const { error } = await supabase
        .from("friendships")
        .delete()
        .or(`and(user_id.eq.${me},friend_id.eq.${id}),and(user_id.eq.${id},friend_id.eq.${me})`);
      await refresh();
      return !error;
    },
    [supabase, me, refresh],
  );

  const inviteLink = useCallback(async () => {
    const { data } = await supabase.rpc("my_invite_code");
    return data ? `${window.location.origin}/invite/${data}` : null;
  }, [supabase]);

  return (
    <FriendsContext
      value={{ friends, incoming, outgoing, person, readers, refresh, addByUsername, accept, removeFriend, inviteLink }}
    >
      {children}
    </FriendsContext>
  );
}
