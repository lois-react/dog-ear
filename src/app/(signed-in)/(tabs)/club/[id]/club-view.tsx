"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Card, Empty, Section } from "@/components/bits";
import { Cover } from "@/components/cover";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { ClubBookSheet, InviteMoreSheet } from "@/components/together-sheets";
import { Conversation } from "@/components/conversation";
import { Faces, TogetherHeader, personOf } from "@/components/together-bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { progressLabel, type Book } from "@/lib/books";
import { CLUB_MAX, memberWhere, type Club, type ClubPost, type Member } from "@/lib/together";
import { APP_NAME, shareOrigin } from "@/config/app";

/** A book club: who's in, what you're reading, and the chapter-by-chapter discussion. */
export function ClubView() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useProfile();
  const { loadBook, entry, setStatus } = useShelf();
  const { openSheet, toast } = useUi();
  const router = useRouter();
  const [club, setClub] = useState<Club | null | undefined>(undefined);
  const [book, setBook] = useState<Book | null>(null);
  const [people, setPeople] = useState<Member[]>([]);
  const [posts, setPosts] = useState<ClubPost[] | null>(null);
  const [allMembers, setAllMembers] = useState(false);

  const load = useCallback(async () => {
    const supabase = supabaseBrowser();
    const { data } = await supabase.from("clubs").select("id, name, created_by, book_id").eq("id", id).maybeSingle();
    setClub((data as Club) ?? null);
    if (!data) return;
    const [{ data: ps }, { data: feed }, b] = await Promise.all([
      supabase.rpc("club_people", { p_club: id }),
      supabase.rpc("club_feed", { p_club: id }),
      data.book_id ? loadBook(data.book_id) : Promise.resolve(null),
    ]);
    setPeople((ps as Member[]) ?? []);
    setPosts((feed as ClubPost[]) ?? []);
    setBook(b);
  }, [id, loadBook]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const loadFeed = useCallback(async () => {
    const { data } = await supabaseBrowser().rpc("club_feed", { p_club: id });
    if (data) setPosts(data as ClubPost[]);
  }, [id]);

  if (club === undefined) return null;
  if (club === null)
    return (
      <>
        <TogetherHeader kicker="Book club" title="Not found" />
        <Empty className="mt-6">This club has closed, or you&apos;re not in it.</Empty>
      </>
    );

  const me = people.find((m) => m.user_id === profile?.id);
  const owner = club.created_by === profile?.id;
  const joined = people.filter((m) => m.joined);
  const mine = book ? entry(book.id) : undefined;

  async function join() {
    const { error } = await supabaseBrowser().rpc("join_club", { p_club: id });
    if (error) return toast("Couldn't join. Try again.");
    toast(`Welcome to ${club!.name}`);
    load();
  }

  async function leave() {
    const supabase = supabaseBrowser();
    const { error } = owner
      ? await supabase.from("clubs").delete().eq("id", id)
      : await supabase.from("club_members").delete().eq("club_id", id).eq("user_id", profile!.id);
    if (error) return toast("Couldn't do that. Try again.");
    toast(owner ? "Club closed" : `You left ${club!.name}`);
    router.push("/");
  }

  async function send(text: string, chapter: number | null) {
    if (!book) return null;
    // Your place in the book marks the post, so it needs to be on your shelf.
    if (!entry(book.id)) {
      const { error } = await setStatus(book, "reading");
      if (error) return error;
    }
    const { error } = await supabaseBrowser().from("club_posts").insert({ club_id: id, book_id: book.id, chapter, text: text.slice(0, 2000) });
    if (error) return /shelf/.test(error.message) ? "Add this book to your shelf first, so we know where you are." : "Couldn't post. Try again.";
    await loadFeed();
    return null;
  }

  async function del(postId: string) {
    const { error } = await supabaseBrowser().from("club_posts").delete().eq("id", postId);
    if (error) {
      toast("Couldn't delete. Try again.");
      return "error";
    }
    setPosts((ps) => ps?.filter((x) => x.id !== postId) ?? ps);
    return null;
  }

  async function shareLink() {
    const { data, error } = await supabaseBrowser().rpc("club_invite_link", { p_club: id });
    if (error || !data) return toast("Couldn't make a link. Try again.");
    const url = `${shareOrigin()}/club/join/${data}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${club!.name} on ${APP_NAME}`, url });
      } catch {}
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Invite link copied");
    } catch {
      toast(url);
    }
  }

  const shownPeople = allMembers ? people : people.slice(0, 8);

  return (
    <>
      <TogetherHeader kicker="Book club" title={club.name} />

      <div className="mt-4 flex items-center gap-3">
        <Faces members={joined} />
        <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
          {joined.length} of {CLUB_MAX} {people.length > joined.length ? `· ${people.length - joined.length} invited` : ""}
        </span>
        {me?.joined && people.length < CLUB_MAX && (
          <>
            <button type="button" className="pill" onClick={shareLink}>
              Share link
            </button>
            <button
              type="button"
              className="pill"
              onClick={() => openSheet(<InviteMoreSheet kind="club" id={id} members={people.map((m) => m.user_id)} onDone={load} />)}
            >
              Invite
            </button>
          </>
        )}
      </div>

      {me && !me.joined && (
        <Card className="mt-3">
          <div className="text-sm font-semibold">You&apos;re invited to {club.name}</div>
          <div className="text-xs text-muted">Join to read the discussion and add to it.</div>
          <button type="button" className="btn mt-3 py-[12px]" onClick={join}>
            Join the club
          </button>
          <div className="mt-1 text-center">
            <button type="button" className="linkbtn text-muted" onClick={leave}>
              No thanks
            </button>
          </div>
        </Card>
      )}

      <Section
        title="Reading now"
        note={owner ? <ChangeBook onClick={() => openSheet(<ClubBookSheet clubId={id} onDone={load} />)} /> : undefined}
      />
      {book ? (
        <Link href={`/book/${book.id}`} className="flex items-center gap-3.5 rounded-[22px] border border-hair bg-card p-3.5 shadow-card">
          <Cover thumb book={book} className="w-[60px] flex-none" style={{ borderRadius: 5 }} />
          <span className="min-w-0 flex-1">
            <b className="line-clamp-2 block text-[15px] leading-[1.25] font-semibold">{book.title}</b>
            <span className="block truncate text-xs text-muted">{book.author}</span>
            <span className="mt-1.5 block text-[13px] font-medium">
              {mine ? `You're on ${progressLabel(mine)}` : "Not on your shelf yet"}
            </span>
          </span>
        </Link>
      ) : (
        <Empty>{owner ? "Pick the club's first book." : "No book picked yet."}</Empty>
      )}

      {me?.joined && book && profile && (
        <Conversation
          items={posts}
          people={people}
          me={profile.id}
          mode={mine?.progress_mode ?? "pages"}
          onSend={send}
          onDelete={del}
          onRefresh={loadFeed}
        />
      )}

      <Section title="Members" />
      <div className="rounded-[22px] border border-hair bg-card px-4 py-1 shadow-card">
        {shownPeople.map((m) => (
          <div key={m.user_id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
            <Avatar person={personOf(m)} size={30} />
            <span className="flex-1 text-sm font-semibold">
              {m.user_id === profile?.id ? "You" : m.name || m.username}
              {m.user_id === club.created_by && <span className="ml-1.5 text-xs font-normal text-muted">started it</span>}
            </span>
            <span className="text-xs text-muted">{book ? memberWhere(m) : m.joined ? "In" : "Invited"}</span>
          </div>
        ))}
      </div>

      {people.length > shownPeople.length && (
        <div className="mt-2 text-center">
          <button type="button" className="linkbtn text-[13px]" onClick={() => setAllMembers(true)}>
            Show all {people.length}
          </button>
        </div>
      )}

      {me?.joined && (
        <div className="mt-3 text-center">
          <button type="button" className="linkbtn text-muted" onClick={leave}>
            {owner ? "Close this club" : "Leave this club"}
          </button>
        </div>
      )}
    </>
  );
}

function ChangeBook({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="linkbtn text-[13px]" onClick={onClick}>
      Change
    </button>
  );
}
