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
import { Conversation, type Social } from "@/components/conversation";
import { Faces, TogetherHeader, personOf } from "@/components/together-bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { progressLabel, type Book } from "@/lib/books";
import { CLUB_MAX, ROLE_LABEL, memberWhere, type Club, type ClubPost, type ClubRole, type Member, type PostComment } from "@/lib/together";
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
  // Your role: the starter is the owner; old databases without roles treat everyone else as a member.
  const role = owner ? "owner" : (me?.role ?? "member");
  const isAdmin = role === "owner" || role === "admin";
  const canModerate = isAdmin || role === "moderator";
  // Owner: anyone. Admins: moderators and members. Moderators: members.
  const canManage = (m: Member) => {
    if (m.user_id === profile?.id || m.user_id === club.created_by) return false;
    const theirs = m.role ?? "member";
    if (owner) return true;
    if (role === "admin") return theirs !== "admin";
    if (role === "moderator") return theirs === "member";
    return false;
  };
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
    // Through remove_club_post, so moderators can remove anyone's post (older databases: your own only).
    let { error } = await supabaseBrowser().rpc("remove_club_post", { p_post: postId });
    if (error && /function|schema cache/i.test(error.message)) ({ error } = await supabaseBrowser().from("club_posts").delete().eq("id", postId));
    if (error) {
      toast("Couldn't delete. Try again.");
      return "error";
    }
    setPosts((ps) => ps?.filter((x) => x.id !== postId) ?? ps);
    return null;
  }

  async function edit(postId: string, text: string) {
    const { error } = await supabaseBrowser().from("club_posts").update({ text: text.slice(0, 2000) }).eq("id", postId);
    if (error) return /permission|policy/i.test(error.message) ? "The database needs the club roles step first." : "Couldn't save. Try again.";
    await loadFeed();
    return null;
  }

  const social: Social = {
    onLike: async (postId, like) => {
      const supabase = supabaseBrowser();
      const { error } = like
        ? await supabase.from("club_post_likes").insert({ post_id: postId, user_id: profile!.id })
        : await supabase.from("club_post_likes").delete().eq("post_id", postId).eq("user_id", profile!.id);
      if (error)
        toast(
          /relation|schema cache|does not exist|permission/i.test(error.message)
            ? "This needs a database update first. Ask the admin to run the latest step."
            : "Couldn't do that. Try again.",
        );
    },
    comments: async (postId) => {
      const { data, error } = await supabaseBrowser().rpc("club_post_comments", { p_post: postId });
      return error ? null : (data as PostComment[]);
    },
    onComment: async (postId, text) => {
      const { error } = await supabaseBrowser().from("club_post_replies").insert({ post_id: postId, user_id: profile!.id, text: text.slice(0, 1000) });
      if (error) return "Couldn't post your comment. Try again.";
      loadFeed();
      return null;
    },
    onDeleteComment: async (commentId) => {
      const { error } = await supabaseBrowser().rpc("remove_club_comment", { p_reply: commentId });
      if (error) {
        toast("Couldn't remove that. Try again.");
        return "error";
      }
      loadFeed();
      return null;
    },
  };

  async function pin(postId: string, on: boolean) {
    const { error } = await supabaseBrowser().rpc("pin_club_post", { p_post: postId, p_pin: on });
    if (error) return toast("Couldn't do that. Try again.");
    toast(on ? "Pinned to the top" : "Unpinned");
    await loadFeed();
  }

  async function announce(text: string) {
    const { error } = await supabaseBrowser().rpc("club_announce", { p_club: id, p_text: text });
    if (error) return /book/.test(error.message) ? "Pick the club's book first." : "Couldn't post the announcement. Try again.";
    toast("Announcement pinned");
    await loadFeed();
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
        note={isAdmin ? <ChangeBook onClick={() => openSheet(<ClubBookSheet clubId={id} onDone={load} />)} /> : undefined}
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
        <Empty>{isAdmin ? "Pick the club's first book." : "No book picked yet."}</Empty>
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
          moderate={canModerate ? { onPin: pin, onAnnounce: announce } : undefined}
          onEdit={edit}
          social={social}
        />
      )}

      <Section title="Members" />
      <div className="rounded-[22px] border border-hair bg-card px-4 py-1 shadow-card">
        {shownPeople.map((m) => (
          <div key={m.user_id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
            <Avatar person={personOf(m)} size={30} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{m.user_id === profile?.id ? "You" : m.name || m.username}</span>
              {(m.user_id === club.created_by || (m.role && m.role !== "member")) && (
                <span className="block text-[11px] text-muted">{ROLE_LABEL[m.user_id === club.created_by ? "owner" : m.role!]}</span>
              )}
            </span>
            <span className="text-xs text-muted">{book ? memberWhere(m) : m.joined ? "In" : "Invited"}</span>
            {canManage(m) && (
              <button
                type="button"
                aria-label={`Manage ${m.name || m.username}`}
                className="grid h-9 w-9 flex-none place-items-center rounded-full text-muted"
                onClick={() => openSheet(<MemberSheet clubId={id} member={m} owner={owner} admin={isAdmin} onDone={load} />)}
              >
                <span className="text-base leading-none tracking-[1px]">•••</span>
              </button>
            )}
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

/** Admins: make someone an admin or moderator, or remove them from the club. */
function MemberSheet({ clubId, member, owner, admin, onDone }: { clubId: string; member: Member; owner: boolean; admin: boolean; onDone: () => void }) {
  const { closeSheet, toast } = useUi();
  const who = member.name || member.username || "this member";
  const current = member.role ?? "member";
  const [busy, setBusy] = useState(false);

  async function setRole(r: Exclude<ClubRole, "owner">) {
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("set_club_role", { p_club: clubId, p_user: member.user_id, p_role: r });
    setBusy(false);
    if (error) return toast(/function|schema cache/i.test(error.message) ? "The database needs the club roles step first." : "Couldn't do that. Try again.");
    closeSheet();
    toast(r === "member" ? `${who} is a member again` : `${who} is now ${r === "admin" ? "an admin" : "a moderator"}`);
    onDone();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("remove_club_member", { p_club: clubId, p_user: member.user_id });
    setBusy(false);
    if (error) return toast(/admin|moderator/i.test(error.message) ? error.message.replace(/^.*?: /, "") + "." : "Couldn't do that. Try again.");
    closeSheet();
    toast(`Removed ${who} from the club`);
    onDone();
  }

  const roles: { key: Exclude<ClubRole, "owner">; label: string; sub: string }[] = [
    { key: "admin", label: "Admin", sub: "Change the book, rename the club, manage members and moderators" },
    { key: "moderator", label: "Moderator", sub: "Pin posts, post announcements, remove posts" },
    { key: "member", label: "Member", sub: "Read and join the conversation" },
  ];
  return (
    <>
      <h3 className="text-xl">{who}</h3>
      <div className="text-[13px] text-muted">{member.joined ? `Now: ${ROLE_LABEL[current]}` : "Invited, hasn't joined yet"}</div>
      {member.joined && admin && (
        <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="Role">
          {roles.map((r) => (
            <button
              key={r.key}
              type="button"
              role="radio"
              aria-checked={current === r.key}
              disabled={busy || current === r.key}
              onClick={() => setRole(r.key)}
              className={`rounded-[18px] border px-4 py-3 text-left ${current === r.key ? "border-ink bg-soft" : "border-line bg-card"}`}
            >
              <b className="block text-sm font-semibold">{r.label}</b>
              <span className="block text-xs text-muted">{r.sub}</span>
            </button>
          ))}
        </div>
      )}
      {(current !== "admin" || owner) && (
        <button type="button" className="btn mt-5" disabled={busy} onClick={remove}>
          Remove from the club
        </button>
      )}
    </>
  );
}
