"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Cover } from "@/components/cover";
import { Logo } from "@/components/logo";
import { CloseButton } from "@/components/close-button";
import { Section } from "@/components/bits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { starsText } from "@/lib/taste";
import { APP_NAME } from "@/config/app";

type PubBook = { id: string; title: string; author: string; cover_url: string | null; rating?: number | null };
type Pub =
  | { private: true }
  | {
      private: false;
      id: string;
      name: string;
      username: string;
      avatar_url: string | null;
      yearly_goal: number;
      finished_this_year: number;
      finished_total: number;
      reading: PubBook[];
      favourites: PubBook[];
      finished: PubBook[];
      lines: { quote: string; title: string; author: string }[];
    };

/** Someone's public shelf (/@username link). Anyone can open it. */
export function PublicShelf() {
  const { username } = useParams<{ username: string }>();
  const [data, setData] = useState<Pub | null | undefined>(undefined);

  useEffect(() => {
    const name = decodeURIComponent(username).replace(/^@/, "");
    supabaseBrowser()
      .rpc("public_profile", { p_username: name })
      .then(({ data }) => setData((data as Pub | null) ?? null));
  }, [username]);

  return (
    <main className="mx-auto max-w-[460px] px-5 pt-5 pb-14 md:max-w-[720px]">
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-block">
          <Logo />
        </Link>
        <CloseButton />
      </div>
      {data === undefined ? null : !data || data.private ? (
        <div className="mt-16 text-center">
          <h1 className="text-2xl">{data ? "This profile is private" : "No one here"}</h1>
          <p className="mt-2 text-sm text-muted">{data ? "Their shelf is only for friends." : "Check the link and try again."}</p>
          <JoinButton />
        </div>
      ) : (
        <Profile p={data} />
      )}
    </main>
  );
}

function Profile({ p }: { p: Extract<Pub, { private: false }> }) {
  return (
    <>
      <div className="mt-6 flex items-center gap-4">
        <Avatar person={p} size={72} />
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-tight">{p.name || p.username}</h1>
          <div className="text-sm text-muted">@{p.username}</div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <div className="rounded-[18px] border border-hair bg-card px-3.5 py-3 shadow-card">
          <div className="text-[11px] text-muted">This year</div>
          <div className="mt-0.5 text-xl font-bold tracking-[-0.02em]">
            {p.finished_this_year}
            <small className="text-xs font-medium text-muted">/{p.yearly_goal} {p.yearly_goal === 1 ? "book" : "books"}</small>
          </div>
        </div>
        <div className="rounded-[18px] border border-hair bg-card px-3.5 py-3 shadow-card">
          <div className="text-[11px] text-muted">Finished</div>
          <div className="mt-0.5 text-xl font-bold tracking-[-0.02em]">
            {p.finished_total}
            <small className="text-xs font-medium text-muted"> {p.finished_total === 1 ? "book" : "books"}</small>
          </div>
        </div>
      </div>

      {p.reading.length > 0 && (
        <>
          <Section title="Reading now" />
          <Row books={p.reading} />
        </>
      )}
      {p.favourites.length > 0 && (
        <>
          <Section title="All-time favourites" />
          <Row books={p.favourites} />
        </>
      )}
      {p.lines.length > 0 && (
        <>
          <Section title="Favourite lines" />
          <div className="flex flex-col gap-2.5">
            {p.lines.map((l, i) => (
              <figure key={i} className="m-0 rounded-[22px] border border-hair bg-card p-[18px] shadow-card">
                <blockquote className="m-0 text-[17px] leading-normal font-medium tracking-[-0.01em]">
                  <mark className="quote-mark">{l.quote}</mark>
                </blockquote>
                <figcaption className="mt-2.5 text-xs text-muted">
                  {l.title}
                  {l.author ? `, ${l.author}` : ""}
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
      {p.finished.length > 0 && (
        <>
          <Section title="Recently finished" />
          <div className="grid grid-cols-3 gap-3 md:grid-cols-6">
            {p.finished.map((b) => (
              <div key={b.id}>
                <Cover book={b} />
                <div className="mt-1.5 line-clamp-2 text-[11px] leading-[1.25] font-semibold">{b.title}</div>
                {b.rating ? <div className="text-[11px] text-muted">{starsText(Number(b.rating))}</div> : null}
              </div>
            ))}
          </div>
        </>
      )}
      {!p.reading.length && !p.favourites.length && !p.finished.length && (
        <p className="mt-8 text-center text-sm text-muted">Nothing on the shelf yet.</p>
      )}
      <JoinButton name={p.name?.split(" ")[0] || p.username} />
    </>
  );
}

function Row({ books }: { books: PubBook[] }) {
  return (
    <div className="no-scrollbar -mx-5 flex gap-3.5 overflow-x-auto px-5 pt-1 pb-2.5">
      {books.map((b) => (
        <div key={b.id} className="w-[112px] min-w-0 flex-none">
          <Cover book={b} />
          <div className="mt-2 line-clamp-2 text-xs leading-[1.25] font-semibold">{b.title}</div>
          <div className="truncate text-[11px] text-muted">{b.author}</div>
        </div>
      ))}
    </div>
  );
}

function JoinButton({ name }: { name?: string }) {
  return (
    <Link href="/signin" className="btn mt-8 block text-center">
      {name ? `Read with ${name} on ${APP_NAME}` : `Join ${APP_NAME}`}
    </Link>
  );
}
