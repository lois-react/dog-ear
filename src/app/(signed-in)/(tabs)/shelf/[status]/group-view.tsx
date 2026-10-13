"use client";

import Link from "next/link";
import { notFound, useParams, useRouter, useSearchParams } from "next/navigation";
import { Cover } from "@/components/cover";
import { Empty } from "@/components/bits";
import { IconBack } from "@/components/icons";
import { useShelf } from "@/components/shelf-provider";
import { GROUP_LABEL, STATUSES, type Status } from "@/lib/books";
import { starsText } from "@/lib/taste";

/** One shelf pocket opened up: a grid of covers (prototype renderGroup). */
export function GroupView() {
  const { status } = useParams<{ status: string }>();
  const genre = useSearchParams().get("genre");
  const router = useRouter();
  const { shelf } = useShelf();
  if (!STATUSES.includes(status as Status)) notFound();

  const books = (shelf ?? []).filter((e) => e.status === status && (!genre || e.book.genre === genre));

  return (
    <>
      <button type="button" onClick={() => router.push("/shelf")} className="flex items-center gap-1 pt-[18px] text-sm font-medium text-muted">
        <IconBack className="h-[18px] w-[18px]" />
        Shelf
      </button>
      <h1 className="mt-[18px] text-[28px] leading-[1.1] tracking-[-0.025em]">{GROUP_LABEL[status as Status]}</h1>
      {genre && <div className="mt-1 text-[13px] text-muted">{genre}</div>}

      <div className="mt-5 grid grid-cols-3 gap-x-3 gap-y-[18px]">
        {books.map((e) => (
          <Link key={e.book.id} href={`/book/${e.book.id}`} className="block text-left">
            <Cover book={e.book} />
            <div className="mt-2 line-clamp-2 text-xs leading-[1.25] font-semibold">{e.book.title}</div>
            <div className="truncate text-[11px] text-muted">
              {e.status === "reading"
                ? `p. ${e.current_page}${e.book.pages ? ` of ${e.book.pages}` : ""}`
                : e.rating
                  ? starsText(Number(e.rating))
                  : e.book.author}
            </div>
          </Link>
        ))}
      </div>
      {shelf && !books.length && <Empty className="mt-5">Nothing here yet.</Empty>}
    </>
  );
}
