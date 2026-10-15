"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Cover } from "./cover";
import { FormError } from "./form";
import { useProfile } from "./profile-provider";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import type { Book } from "@/lib/books";
import { shrinkCover } from "@/lib/image";
import {
  MAX_EBOOK_MB,
  getPlace,
  kindOf,
  listEbooks,
  mb,
  readDetails,
  removeEbook,
  saveEbook,
  type Ebook,
  type EbookKind,
} from "@/lib/ebooks";
import { APP_NAME } from "@/config/app";

const ACCEPT = ".epub,.pdf,application/epub+zip,application/pdf";

function checkFile(file: File | undefined): { kind: EbookKind } | { error: string } {
  if (!file) return { error: "Pick a file first." };
  const kind = kindOf(file);
  if (!kind) return { error: "That isn't an EPUB or PDF file." };
  if (file.size > MAX_EBOOK_MB * 1024 * 1024) return { error: `That file is over ${MAX_EBOOK_MB} MB.` };
  return { kind };
}

/** Why a file didn't save, in words people can act on. */
function saveError(e: unknown) {
  const name = (e as { name?: string })?.name;
  if (name === "QuotaExceededError") return "There isn't room on this device for that file. Remove an ebook in Settings, or free up space.";
  return "That file didn't save on this device. Close the app, open it again and try once more.";
}

/** Files added in Safari and in the home screen app are kept apart on iPhone and iPad. */
function inHomeScreenApp() {
  try {
    return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

/** Add a brand new book from an EPUB or PDF file, then open it. */
export function UploadEbookSheet() {
  const { profile } = useProfile();
  const { addManual } = useShelf();
  const { closeSheet, toast } = useUi();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ f: File; kind: EbookKind } | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState<number | null>(null);
  const [cover, setCover] = useState<Blob | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => void (coverUrl && URL.revokeObjectURL(coverUrl)), [coverUrl]);

  async function pick(f: File | undefined) {
    const c = checkFile(f);
    if ("error" in c) return setError(c.error);
    setError(null);
    setBusy(true);
    try {
      const d = await readDetails(f!, c.kind);
      setFile({ f: f!, kind: c.kind });
      setTitle(d.title.slice(0, 300));
      setAuthor(d.author.slice(0, 200));
      setPages(d.pages);
      if (d.cover) {
        const small = await shrinkCover(new File([d.cover], "cover")).catch(() => null);
        setCover(small);
        setCoverUrl(small ? URL.createObjectURL(small) : null);
      }
    } catch {
      setError("Couldn't open that file. It may be damaged or locked (DRM).");
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!file || !profile) return;
    if (!title.trim()) return setError("Add the book's title.");
    setBusy(true);
    const id = await addManual({ title: title.trim(), author: author.trim(), pages, genre: null, cover, status: "reading" });
    if (!id) {
      setBusy(false);
      return setError("Couldn't add the book. Try again.");
    }
    try {
      await saveEbook(profile.id, id, file.f, file.kind);
    } catch (e) {
      setBusy(false);
      return setError(saveError(e));
    }
    setBusy(false);
    closeSheet();
    toast("Added. Happy reading.");
    router.push(`/read/${id}`);
  }

  return (
    <>
      <h3 className="text-xl">Read your own ebook</h3>
      <div className="text-[13px] text-muted">
        EPUB or PDF, up to {MAX_EBOOK_MB} MB, without DRM. The file stays on this device; your page, quotes and notes sync as usual.
      </div>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
        data-testid="ebook-file"
      />
      {!file ? (
        <button type="button" className="btn mt-5" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Opening…" : "Choose a file"}
        </button>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-hair bg-card p-3">
            <span className="w-[54px] flex-none">
              <Cover book={{ title, author, cover_url: coverUrl }} />
            </span>
            <span className="min-w-0 flex-1 text-xs text-muted">
              {file.f.name}
              <br />
              {mb(file.f.size)}
              {pages ? ` · ${pages} pages` : ""}
            </span>
          </div>
          <label className="field-label" htmlFor="et">
            Title
          </label>
          <input id="et" className="field" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
          <label className="field-label" htmlFor="ea">
            Author
          </label>
          <input id="ea" className="field" value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} />
          <FormError message={error} />
          <button type="button" className="btn mt-5" disabled={busy} onClick={add}>
            {busy ? "Adding…" : "Add and start reading"}
          </button>
        </>
      )}
      {!file && <FormError message={error} />}
    </>
  );
}

/** Book page: open the ebook on this phone, or add the file for this book. */
export function ReadHereCard({ book }: { book: Book }) {
  const { profile } = useProfile();
  const { toast } = useUi();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [has, setHas] = useState<{ percent: number } | null | undefined>(undefined);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      const files = await listEbooks(profile.id);
      if (!files.some((f) => f.bookId === book.id)) return setHas(null);
      const place = await getPlace(profile.id, book.id);
      setHas({ percent: place?.percent ?? 0 });
    })();
  }, [profile, book.id]);

  async function attach(f: File | undefined) {
    const c = checkFile(f);
    if ("error" in c) return toast(c.error);
    try {
      await saveEbook(profile!.id, book.id, f!, c.kind);
    } catch (e) {
      return toast(saveError(e));
    }
    router.push(`/read/${book.id}`);
  }

  if (has === undefined || !profile) return null;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => attach(e.target.files?.[0])}
        data-testid="attach-file"
      />
      {has ? (
        <button type="button" className="btn mt-3" onClick={() => router.push(`/read/${book.id}`)}>
          {has.percent > 0 ? `Keep reading · ${Math.round(has.percent)}%` : `Read in ${APP_NAME}`}
        </button>
      ) : (
        <div className="mt-3 text-center">
          <button type="button" className="linkbtn text-[13px] text-muted" onClick={() => input.current?.click()}>
            Have this as an ebook (EPUB or PDF)? Read it here
          </button>
        </div>
      )}
    </>
  );
}

/** You tab: the ebook files kept on this phone. */
export function EbooksSheet() {
  const { profile } = useProfile();
  const { loadBook } = useShelf();
  const { closeSheet, openSheet, toast } = useUi();
  const router = useRouter();
  const [files, setFiles] = useState<(Omit<Ebook, "blob"> & { title: string })[] | null>(null);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      const list = await listEbooks(profile.id);
      const withTitles = await Promise.all(list.map(async (f) => ({ ...f, title: (await loadBook(f.bookId))?.title ?? f.name })));
      setFiles(withTitles.sort((a, b) => b.added.localeCompare(a.added)));
    })();
  }, [profile, loadBook]);

  async function remove(bookId: string) {
    await removeEbook(profile!.id, bookId);
    setFiles((f) => f?.filter((x) => x.bookId !== bookId) ?? f);
    toast("Removed from this phone. The book stays on your shelf.");
  }

  const total = (files ?? []).reduce((n, f) => n + f.size, 0);
  return (
    <>
      <h3 className="text-xl">Ebooks on this device</h3>
      <div className="text-[13px] text-muted">
        {files?.length ? `${files.length} ${files.length === 1 ? "book" : "books"}, ${mb(total)}. ` : ""}
        Files stay on this device only. Removing one keeps the book, your place and your notes.
      </div>
      <div className="mt-4 flex flex-col gap-2">
        {files?.map((f) => (
          <div key={f.key} className="flex items-center gap-3 rounded-2xl border border-hair bg-card px-3.5 py-2.5">
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => {
                closeSheet();
                router.push(`/read/${f.bookId}`);
              }}
            >
              <b className="block truncate text-sm font-semibold">{f.title}</b>
              <span className="text-xs text-muted">
                {f.kind.toUpperCase()} · {mb(f.size)}
              </span>
            </button>
            <button type="button" className="pill" onClick={() => remove(f.bookId)}>
              Remove
            </button>
          </div>
        ))}
        {files && !files.length && (
          <p className="text-[13px] text-muted">
            No ebooks on this device yet.{" "}
            {inHomeScreenApp()
              ? "Files added in Safari don't show up in the home screen app (and the other way round), so add them here."
              : "Files added in the home screen app don't show up in Safari (and the other way round), so add them where you read."}
          </p>
        )}
      </div>
      <button type="button" className="btn mt-5" onClick={() => openSheet(<UploadEbookSheet />)}>
        Add an ebook
      </button>
    </>
  );
}

/** Home: the ebook you were last reading on this device, one tap away. */
export function ContinueReadingCard() {
  const { profile } = useProfile();
  const { shelf } = useShelf();
  const [last, setLast] = useState<{ bookId: string; percent: number } | null>(null);

  useEffect(() => {
    if (!profile || !shelf) return;
    let live = true;
    (async () => {
      const files = await listEbooks(profile.id);
      const open = files.filter((f) => shelf.some((e) => e.book.id === f.bookId && e.status !== "read" && e.status !== "dnf"));
      const withPlace = await Promise.all(open.map(async (f) => ({ f, place: await getPlace(profile.id, f.bookId) })));
      withPlace.sort((a, b) => (b.place?.updated ?? b.f.added).localeCompare(a.place?.updated ?? a.f.added));
      const top = withPlace[0];
      if (live) setLast(top ? { bookId: top.f.bookId, percent: top.place?.percent ?? 0 } : null);
    })();
    return () => {
      live = false;
    };
  }, [profile, shelf]);

  const entry = last && shelf?.find((e) => e.book.id === last.bookId);
  if (!last || !entry) return null;
  return (
    <Link
      href={`/read/${last.bookId}`}
      className="mt-4 flex items-center gap-3.5 rounded-[22px] border border-hair bg-card p-3 pr-4 shadow-card"
    >
      <span className="w-[46px] flex-none">
        <Cover thumb book={entry.book} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-medium text-muted">Continue reading</span>
        <span className="block truncate text-[15px] font-semibold">{entry.book.title}</span>
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-soft">
          <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.max(2, Math.round(last.percent))}%` }} />
        </span>
      </span>
      <span className="flex-none rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-inv">
        {last.percent >= 1 ? `${Math.round(last.percent)}%` : "Open"}
      </span>
    </Link>
  );
}
