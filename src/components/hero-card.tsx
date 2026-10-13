"use client";

import { useRouter } from "next/navigation";
import { Cover } from "./cover";
import { IconPen, IconPlay } from "./icons";
import { useFocus } from "./focus";
import { UpdatePageSheet } from "./book-sheets";
import { useUi } from "./ui";
import { Avatar } from "./avatar";
import { useFriends } from "./friends-provider";
import { progressLabel, progressPct, type ShelfEntry } from "@/lib/books";

/**
 * A "Currently reading" card (prototype .hero): the cover's colours blurred
 * behind, the cover, progress, and an Update page button.
 */
export function HeroCard({ entry }: { entry: ShelfEntry }) {
  const { book } = entry;
  const router = useRouter();
  const { openSheet } = useUi();
  const readers = useFriends().readers(book.id);
  const focus = useFocus();
  const open = () => router.push(`/book/${book.id}`);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open())}
      className="relative flex min-h-[220px] flex-[0_0_86%] md:flex-[0_0_48%] lg:flex-[0_0_32%] cursor-pointer snap-center flex-col overflow-hidden rounded-[26px] bg-[#111] p-5 text-left text-white"
    >
      <div
        aria-hidden="true"
        className="absolute -inset-[30px] scale-[1.15] bg-[#222] bg-cover bg-center blur-[26px] saturate-[1.35]"
        style={book.cover_url ? { backgroundImage: `url("${book.cover_url}")` } : { backgroundColor: "#4A4640" }}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(160deg,rgba(0,0,0,.15),rgba(0,0,0,.62))]" />

      <div className="relative z-1 flex flex-1 flex-col">
        <div className="flex items-end gap-4">
          <Cover book={book} className="w-[92px] flex-none" style={{ boxShadow: "0 18px 30px -14px rgba(0,0,0,.7)" }} />
          <div className="min-w-0">
            <span className="text-xs opacity-65">{book.pages || entry.progress_mode === "percent" ? `${progressPct(entry)}% read` : "Reading"}</span>
            <h3 className="mt-0.5 line-clamp-3 text-[21px] leading-[1.15]">{book.title}</h3>
            <span className="text-[13px] opacity-70">{book.author}</span>
          </div>
        </div>

        <div className="mt-auto pt-4">
          <div className="mb-2 flex items-center justify-between text-[13px]">
            <span>
              <b className="font-semibold">{progressLabel(entry, false)}</b>
              {entry.progress_mode === "pages" && book.pages ? ` of ${book.pages}` : ""}
            </span>
            <span className="flex">
              {readers.slice(0, 4).map((r, i) => (
                <Avatar key={r.person.id} person={r.person} size={26} friend className={`border-2 border-black/35 ${i ? "-ml-2" : ""}`} />
              ))}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-md bg-white/20">
            <i className="block h-full rounded-md bg-white" style={{ width: `${progressPct(entry)}%` }} />
          </div>
          <div className="mt-3.5 flex gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openSheet(<UpdatePageSheet book={book} entry={entry} />);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-3.5 py-[9px] text-xs font-semibold whitespace-nowrap text-[#111] shadow-[0_6px_14px_-8px_rgba(0,0,0,.6)]"
            >
              <IconPen className="h-3.5 w-3.5" />
              Update page
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                focus.start(book, entry);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/16 px-3.5 py-[9px] text-xs font-semibold whitespace-nowrap text-white backdrop-blur-[6px]"
            >
              <IconPlay className="h-3.5 w-3.5" />
              Start session
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
