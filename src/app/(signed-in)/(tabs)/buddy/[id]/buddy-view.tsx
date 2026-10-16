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
import { InviteMoreSheet } from "@/components/together-sheets";
import { Conversation, type Said, type Social } from "@/components/conversation";
import { TogetherHeader, personOf } from "@/components/together-bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Book } from "@/lib/books";
import { checkpoints, currentWeek, day, memberWhere, share, shortDate, type BuddyRead, type Member, type PostComment } from "@/lib/together";

/** A buddy read: the weekly stops, and where everyone is. */
export function BuddyView() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useProfile();
  const { loadBook, entry } = useShelf();
  const { openSheet, toast } = useUi();
  const router = useRouter();
  const [br, setBr] = useState<BuddyRead | null | undefined>(undefined);
  const [book, setBook] = useState<Book | null>(null);
  const [people, setPeople] = useState<Member[]>([]);
  const [today, setToday] = useState<Date | null>(null);
  const [chat, setChat] = useState<Said[] | null>(null);
  const [chatMissing, setChatMissing] = useState(false);

  const loadChat = useCallback(async () => {
    const { data, error } = await supabaseBrowser().rpc("buddy_chat", { p_buddy: id });
    if (error) {
      setChatMissing(true);
      return setChat([]);
    }
    setChat((data as Said[]) ?? []);
  }, [id]);

  const load = useCallback(async () => {
    const supabase = supabaseBrowser();
    const { data } = await supabase.from("buddy_reads").select("id, book_id, created_by, starts_on, weeks").eq("id", id).maybeSingle();
    setBr((data as BuddyRead) ?? null);
    if (!data) return;
    const [{ data: ps }, b] = await Promise.all([supabase.rpc("buddy_people", { p_buddy: id }), loadBook(data.book_id)]);
    setPeople((ps as Member[]) ?? []);
    setBook(b);
    setToday(new Date());
  }, [id, loadBook]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    loadChat();
  }, [load, loadChat]);

  if (br === undefined || (br && !today)) return null;
  if (br === null)
    return (
      <>
        <TogetherHeader kicker="Buddy read" title="Not found" />
        <Empty className="mt-6">This buddy read has ended, or you&apos;re not in it.</Empty>
      </>
    );

  const me = people.find((m) => m.user_id === profile?.id);
  const plan = checkpoints(br.starts_on, br.weeks, book?.pages ?? null);
  const week = currentWeek(br.starts_on, br.weeks, today!);
  const next = plan.find((c) => c.week === week);
  const joined = people.filter((m) => m.joined);

  async function join() {
    const { error } = await supabaseBrowser().rpc("join_buddy_read", { p_buddy: id });
    if (error) return toast("Couldn't join. Try again.");
    toast("You're in");
    load();
  }

  async function send(text: string, chapter: number | null) {
    const { error } = await supabaseBrowser()
      .from("buddy_messages")
      .insert({ buddy_id: id, user_id: profile!.id, chapter, text: text.slice(0, 1000) });
    if (error) return chatMissing ? "Chat isn't switched on yet (the buddy-chat database step)." : "Couldn't send. Check your connection.";
    await loadChat();
    return null;
  }

  async function del(messageId: string) {
    const { error } = await supabaseBrowser().from("buddy_messages").delete().eq("id", messageId);
    if (error) {
      toast("Couldn't delete. Try again.");
      return "error";
    }
    setChat((c) => c?.filter((x) => x.id !== messageId) ?? c);
    return null;
  }

  const social: Social = {
    onLike: async (messageId, like) => {
      const supabase = supabaseBrowser();
      const { error } = like
        ? await supabase.from("buddy_message_likes").insert({ message_id: messageId, user_id: profile!.id })
        : await supabase.from("buddy_message_likes").delete().eq("message_id", messageId).eq("user_id", profile!.id);
      if (error)
        toast(
          /relation|schema cache|does not exist|permission/i.test(error.message)
            ? "This needs a database update first. Ask the admin to run the latest step."
            : "Couldn't do that. Try again.",
        );
    },
    comments: async (messageId) => {
      const { data, error } = await supabaseBrowser().rpc("buddy_message_comments", { p_message: messageId });
      return error ? null : (data as PostComment[]);
    },
    onComment: async (messageId, text) => {
      const { error } = await supabaseBrowser()
        .from("buddy_message_replies")
        .insert({ message_id: messageId, user_id: profile!.id, text: text.slice(0, 1000) });
      if (error) return /relation|schema cache|does not exist/i.test(error.message) ? "The database needs the together-social step first." : "Couldn't post your comment. Try again.";
      loadChat();
      return null;
    },
    onDeleteComment: async (commentId) => {
      const { error } = await supabaseBrowser().from("buddy_message_replies").delete().eq("id", commentId);
      if (error) {
        toast("Couldn't remove that. Try again.");
        return "error";
      }
      loadChat();
      return null;
    },
  };

  async function leave() {
    const supabase = supabaseBrowser();
    const mine = br!.created_by === profile?.id;
    const { error } = mine
      ? await supabase.from("buddy_reads").delete().eq("id", id)
      : await supabase.from("buddy_members").delete().eq("buddy_id", id).eq("user_id", profile!.id);
    if (error) return toast("Couldn't do that. Try again.");
    toast(mine ? "Buddy read ended" : "You left the buddy read");
    router.push("/");
  }

  return (
    <>
      <TogetherHeader kicker="Buddy read" title={book?.title ?? " "} />

      {book && (
        <Link
          href={`/book/${book.id}`}
          className="mt-4 flex items-center gap-3.5 rounded-[22px] border border-hair bg-card p-3.5 shadow-card"
        >
          <Cover thumb book={book} className="w-[60px] flex-none" style={{ borderRadius: 5 }} />
          <span className="min-w-0 flex-1">
            <b className="line-clamp-2 block text-[15px] leading-[1.25] font-semibold">{book.title}</b>
            <span className="block truncate text-xs text-muted">{book.author}</span>
            <span className="mt-1.5 block text-[13px] font-medium">
              {week === 0
                ? `Starts ${shortDate(day(br.starts_on))}`
                : week > br.weeks
                  ? "Finished the schedule"
                  : `Week ${week} of ${br.weeks}: reach ${next?.label} by ${next ? shortDate(next.due) : ""}`}
            </span>
          </span>
        </Link>
      )}

      {me && !me.joined && (
        <Card className="mt-3">
          <div className="text-sm font-semibold">You&apos;re invited</div>
          <div className="text-xs text-muted">Join to get reminders and show up on everyone&apos;s schedule.</div>
          <button type="button" className="btn mt-3 py-[12px]" onClick={join}>
            Join
          </button>
          <div className="mt-1 text-center">
            <button type="button" className="linkbtn text-muted" onClick={leave}>
              No thanks
            </button>
          </div>
        </Card>
      )}

      {me?.joined && profile && (
        <Conversation
          items={chat}
          people={people}
          me={profile.id}
          mode={(book && entry(book.id)?.progress_mode) || "pages"}
          onSend={send}
          onDelete={del}
          onRefresh={loadChat}
          social={social}
          onEdit={async (messageId, text) => {
            const { error } = await supabaseBrowser().from("buddy_messages").update({ text: text.slice(0, 1000) }).eq("id", messageId);
            if (error) return "Couldn't save. Try again.";
            await loadChat();
            return null;
          }}
        />
      )}

      <Section title="Schedule" note={`${br.weeks} weeks`} />
      <div className="rounded-[22px] border border-hair bg-card px-4 py-2 shadow-card">
        {plan.map((c) => {
          const state = c.week < week ? "done" : c.week === week ? "now" : "later";
          return (
            <div key={c.week} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
              <span
                className={`grid h-7 w-7 flex-none place-items-center rounded-full text-xs font-bold ${state === "now" ? "bg-ink text-inv" : state === "done" ? "bg-hl" : "border-[1.5px] border-line text-muted"}`}
              >
                {c.week}
              </span>
              <span className={`flex-1 text-sm ${state === "later" ? "text-muted" : "font-semibold"}`}>Reach {c.label}</span>
              <span className="text-xs text-muted">{shortDate(c.due)}</span>
            </div>
          );
        })}
      </div>

      <Section title="Who's reading" note={`${joined.length} in`} />
      <div className="flex flex-col gap-2.5">
        {people.map((m) => {
          const at = share(m, book?.pages ?? null);
          const target = next ? next.percent / 100 : week > br.weeks ? 1 : 0;
          const behind = m.joined && at !== null && week >= 1 && week <= br.weeks && at < target;
          return (
            <div key={m.user_id} className="rounded-[18px] border border-hair bg-card px-3.5 py-3 shadow-card">
              <div className="flex items-center gap-3">
                <Avatar person={personOf(m)} size={32} />
                <span className="flex-1 text-sm font-semibold">{m.user_id === profile?.id ? "You" : m.name || m.username}</span>
                <span className={`text-xs ${behind ? "font-semibold" : "text-muted"}`}>
                  {memberWhere(m)}
                  {behind ? " · catching up" : ""}
                </span>
              </div>
              {m.joined && at !== null && (
                <div className="relative mt-2.5 h-1.5 rounded-full bg-soft">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${at * 100}%` }} />
                  {target > 0 && target < 1 && (
                    <span
                      className="absolute -top-[3px] h-3 w-0.5 rounded bg-muted"
                      style={{ left: `${target * 100}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {me?.joined && (
        <button
          type="button"
          className="btn mt-4"
          onClick={() => openSheet(<InviteMoreSheet kind="buddy" id={id} members={people.map((m) => m.user_id)} onDone={load} />)}
        >
          Invite friends
        </button>
      )}
      {me?.joined && (
        <div className="mt-1 text-center">
          <button type="button" className="linkbtn text-muted" onClick={leave}>
            {br.created_by === profile?.id ? "End this buddy read" : "Leave this buddy read"}
          </button>
        </div>
      )}
    </>
  );
}
