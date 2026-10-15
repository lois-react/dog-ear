"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Empty } from "@/components/bits";
import { Cover } from "@/components/cover";
import { useShelf } from "@/components/shelf-provider";
import { useUi } from "@/components/ui";
import { TogetherHeader } from "@/components/together-bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Book } from "@/lib/books";
import { CLUB_MAX } from "@/lib/together";
import { APP_NAME } from "@/config/app";

type Preview = { id: string; name: string; book_id: string | null; members: number; is_full: boolean; already: boolean };

/** Opened from a club's invite link: see the club, then join. */
export function JoinClub() {
  const { code } = useParams<{ code: string }>();
  const { loadBook } = useShelf();
  const { toast } = useUi();
  const router = useRouter();
  const [club, setClub] = useState<Preview | null | undefined>(undefined);
  const [book, setBook] = useState<Book | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabaseBrowser().rpc("club_preview", { p_code: code });
      const c = (data as Preview[] | null)?.[0] ?? null;
      if (c?.already) return router.replace(`/club/${c.id}`);
      setClub(c);
      if (c?.book_id) setBook(await loadBook(c.book_id));
    })();
  }, [code, loadBook, router]);

  async function join() {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("join_club_by_code", { p_code: code });
    setBusy(false);
    if (error) return toast(/full/.test(error.message) ? "Sorry, this club is full." : "Couldn't join. Try again.");
    toast(`Welcome to ${club!.name}`);
    router.replace(`/club/${data}`);
  }

  if (club === undefined) return null;
  if (!club)
    return (
      <>
        <TogetherHeader kicker="Book club" title="Invite link" />
        <Empty className="mt-6">This link doesn&apos;t work any more. Ask a member for a new one.</Empty>
      </>
    );

  return (
    <>
      <TogetherHeader kicker="You're invited" title={club.name} />
      <div className="mt-5 flex flex-col items-center rounded-[26px] border border-hair bg-card p-6 text-center shadow-card">
        {book && <Cover book={book} className="w-[110px]" />}
        <h2 className="mt-4 text-xl">{club.name}</h2>
        <p className="mt-1 text-[13px] text-muted">
          {book ? `Reading ${book.title}` : `A ${APP_NAME} book club`} · {club.members} {club.members === 1 ? "member" : "members"}
        </p>
        <p className="mt-3 text-[13px] text-muted">The discussion is spoiler-safe: posts unlock as you reach the page they were written at.</p>
        <button type="button" className="btn mt-5" disabled={busy || club.is_full} onClick={join}>
          {club.is_full ? `Full (${CLUB_MAX} people)` : busy ? "Joining…" : "Join the club"}
        </button>
      </div>
    </>
  );
}
