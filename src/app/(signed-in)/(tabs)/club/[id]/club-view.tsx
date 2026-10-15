"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Card, Empty, Section } from "@/components/bits";
import { Cover } from "@/components/cover";
import { IconLock } from "@/components/icons";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { ClubBookSheet, ClubPostSheet, InviteMoreSheet } from "@/components/together-sheets";
import { Faces, TogetherHeader, personOf } from "@/components/together-bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { pointLabel, progressLabel, type Book } from "@/lib/books";
import { ago } from "@/lib/notes";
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
  const [order, setOrder] = useState<"chapter" | "newest">("chapter");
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

  async function post() {
    if (!book) return;
    if (!mine) {
      const { error } = await setStatus(book, "reading");
      if (error) return toast(error);
    }
    const e = entry(book.id);
    openSheet(<ClubPostSheet clubId={id} book={book} where={e ? progressLabel(e, false) : "p. 0"} onDone={load} />);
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

  // Group the discussion by chapter ("General" first), or newest first. Locked
  // posts have no time on them, so they go last in the newest view.
  const groups = new Map<number | null | "newest", ClubPost[]>();
  if (order === "newest") {
    const open = (posts ?? []).filter((p) => p.created_at).sort((a, b) => b.created_at!.localeCompare(a.created_at!));
    groups.set("newest", [...open, ...(posts ?? []).filter((p) => !p.created_at)]);
  } else for (const p of posts ?? []) groups.set(p.chapter, [...(groups.get(p.chapter) ?? []), p]);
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

      {me?.joined && book && (
        <>
          <Section
            title="Discussion"
            note={
              posts && posts.length > 1 ? (
                <span className="flex rounded-full bg-soft p-0.5" role="radiogroup" aria-label="Order">
                  {(["chapter", "newest"] as const).map((o) => (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={order === o}
                      onClick={() => setOrder(o)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${order === o ? "bg-card text-ink shadow-seg" : "text-muted"}`}
                    >
                      {o === "chapter" ? "By chapter" : "Newest"}
                    </button>
                  ))}
                </span>
              ) : (
                "spoiler-safe"
              )
            }
          />
          {posts && !posts.length && <Empty>No posts yet. Start the conversation.</Empty>}
          {[...groups.entries()].map(([chapter, list]) => (
            <div key={chapter ?? "general"} className="mb-4">
              {chapter !== "newest" && (
                <div className="mb-2 text-xs font-semibold tracking-[0.04em] text-muted uppercase">
                  {chapter ? `Chapter ${chapter}` : "General"}
                </div>
              )}
              <div className="flex flex-col gap-2.5">
                {list.map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    author={people.find((m) => m.user_id === p.user_id)}
                    mine={p.user_id === profile?.id}
                    mode={mine?.progress_mode ?? "pages"}
                    onDeleted={load}
                  />
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="btn mt-2" onClick={post}>
            Add to the discussion
          </button>
        </>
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

function PostCard({
  post,
  author,
  mine,
  mode,
  onDeleted,
}: {
  post: ClubPost;
  author?: Member;
  mine: boolean;
  mode: "pages" | "percent";
  onDeleted: () => void;
}) {
  const { toast } = useUi();
  const where = pointLabel(post.at_page, post.at_percent, post.book_pages, mode);
  const name = mine ? "You" : author?.name || author?.username || "A member";

  async function del() {
    const { error } = await supabaseBrowser().from("club_posts").delete().eq("id", post.id);
    if (error) return toast("Couldn't delete. Try again.");
    toast("Deleted your post");
    onDeleted();
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-[22px] border border-hair bg-card p-4 shadow-card">
      <div className="flex items-center gap-2.5">
        {author && <Avatar person={personOf(author)} size={28} />}
        <span className="flex-1 truncate text-sm font-semibold">{name}</span>
        <span className="rounded-full bg-hl px-2.5 py-1 text-[11px] font-semibold">{where}</span>
      </div>
      {post.locked ? (
        <div className="relative flex min-h-[70px] flex-col justify-center">
          <div className="lock-blur flex flex-col gap-2" aria-hidden="true">
            <span className="h-3.5 w-[90%] rounded bg-hl" />
            <span className="h-3.5 w-[70%] rounded bg-hl" />
          </div>
          <span className="lock-chip absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-inv">
            <IconLock className="h-3.5 w-3.5" />
            Reach {where} to read
          </span>
        </div>
      ) : (
        <PostText text={post.text ?? ""} />
      )}
      {!post.locked && (
        <div className="flex items-center text-xs text-muted">
          <span className="flex-1">{post.created_at ? ago(post.created_at) : ""}</span>
          {mine && (
            <button type="button" className="linkbtn text-xs text-muted" onClick={del}>
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Long posts start folded, so a busy discussion stays easy to scan. */
function PostText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 280 || text.split("\n").length > 5;
  return (
    <div>
      <p className={`m-0 text-[15px] leading-normal whitespace-pre-wrap ${long && !open ? "line-clamp-5" : ""}`}>{text}</p>
      {long && (
        <button type="button" className="linkbtn mt-1 text-[13px]" onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
}
