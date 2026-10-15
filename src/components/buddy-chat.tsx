"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "./avatar";
import { Empty } from "./bits";
import { IconLock } from "./icons";
import { useUi } from "./ui";
import { personOf } from "./together-bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { pointLabel } from "@/lib/books";
import { ago } from "@/lib/notes";
import type { Member } from "@/lib/together";

type Message = {
  id: string;
  user_id: string;
  text: string | null;
  locked: boolean;
  at_page: number | null;
  at_percent: number | null;
  book_pages: number | null;
  created_at: string;
};

const SHOWN = 30;

/**
 * Chat for a buddy read. Spoiler-safe: a message written further into the
 * book stays locked until you get there (the words never reach your phone).
 */
export function BuddyChat({ buddyId, me, people, mode }: { buddyId: string; me: string; people: Member[]; mode: "pages" | "percent" }) {
  const { toast } = useUi();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const [missing, setMissing] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabaseBrowser().rpc("buddy_chat", { p_buddy: buddyId });
    if (error) return setMissing(true);
    setMessages((data as Message[]) ?? []);
  }, [buddyId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the server
    load();
    // New messages from the others while the page is open.
    const t = setInterval(() => document.visibilityState === "visible" && load(), 15000);
    return () => clearInterval(t);
  }, [load]);

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    const { error } = await supabaseBrowser().from("buddy_messages").insert({ buddy_id: buddyId, user_id: me, text: t.slice(0, 1000) });
    setBusy(false);
    if (error) return toast("Couldn't send. Check your connection.");
    setText("");
    await load();
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function del(id: string) {
    const { error } = await supabaseBrowser().from("buddy_messages").delete().eq("id", id);
    if (error) return toast("Couldn't delete. Try again.");
    setMessages((m) => m?.filter((x) => x.id !== id) ?? null);
  }

  if (missing) return <Empty>Chat isn&apos;t switched on yet (the buddy-chat database step).</Empty>;
  if (!messages) return <div className="h-24 animate-pulse rounded-[22px] bg-soft" aria-hidden="true" />;

  const shown = all ? messages : messages.slice(-SHOWN);
  return (
    <div className="rounded-[22px] border border-hair bg-card p-3.5 shadow-card">
      {messages.length > shown.length && (
        <div className="mb-2 text-center">
          <button type="button" className="linkbtn text-[13px]" onClick={() => setAll(true)}>
            Show earlier messages
          </button>
        </div>
      )}
      {!messages.length && <p className="px-1 py-3 text-center text-sm text-muted">No messages yet. Say hi, or share how it&apos;s going.</p>}
      <div className="flex flex-col gap-2.5">
        {shown.map((m, i) => {
          const mine = m.user_id === me;
          const who = people.find((p) => p.user_id === m.user_id);
          const where = pointLabel(m.at_page, m.at_percent, m.book_pages, mode);
          const first = i === 0 || shown[i - 1].user_id !== m.user_id;
          return (
            <div key={m.id} className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              {!mine && <span className="w-7 flex-none">{first && who && <Avatar person={personOf(who)} size={28} />}</span>}
              <div className={`flex max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
                {first && !mine && <span className="mb-0.5 px-1 text-[11px] font-semibold text-muted">{who?.name || who?.username || "A buddy"}</span>}
                {m.locked ? (
                  <span className="flex items-center gap-1.5 rounded-[18px] bg-ink px-3.5 py-2.5 text-[13px] font-medium text-inv">
                    <IconLock className="h-3.5 w-3.5" />
                    Reach {where} to read
                  </span>
                ) : (
                  <span
                    className={`rounded-[18px] px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap ${mine ? "bg-ink text-inv" : "bg-soft"}`}
                  >
                    {m.text}
                  </span>
                )}
                <span className="mt-0.5 flex gap-2 px-1 text-[11px] text-muted">
                  <span>
                    {ago(m.created_at)}
                    {m.at_page || m.at_percent ? ` · at ${where}` : ""}
                  </span>
                  {mine && (
                    <button type="button" className="linkbtn text-[11px] text-muted" onClick={() => del(m.id)}>
                      Delete
                    </button>
                  )}
                </span>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          aria-label="Message"
          rows={1}
          maxLength={1000}
          placeholder="Message your buddies"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="field max-h-32 min-h-[46px] flex-1 resize-none py-[11px]"
        />
        <button type="submit" className="btn w-auto flex-none px-4 py-[11px]" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
      <p className="mt-2 px-1 text-[11px] text-muted">Messages are marked with where you are, and stay hidden from anyone who hasn&apos;t got there yet.</p>
    </div>
  );
}
