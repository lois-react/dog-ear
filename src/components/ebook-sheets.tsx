"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Cover } from "./cover";
import { FormError } from "./form";
import { useProfile } from "./profile-provider";
import { useShelf } from "./shelf-provider";
import { useUi } from "./ui";
import { sameBook, type Book } from "@/lib/books";
import { shrinkCover } from "@/lib/image";
import {
  ACCOUNT_BOOKS,
  ACCOUNT_MAX_MB,
  MAX_EBOOK_MB,
  cloudList,
  cloudMessage,
  cloudRemove,
  cloudSave,
  getEbook,
  getPlace,
  kindOf,
  listEbooks,
  mb,
  readDetails,
  removeEbook,
  saveEbook,
  type EbookKind,
} from "@/lib/ebooks";
import { APP_NAME } from "@/config/app";

/** Save to your account after saving on the device; says how it went. */
async function alsoToAccount(userId: string, bookId: string, f: File, kind: EbookKind) {
  const r = await cloudSave(userId, bookId, f, kind, f.name);
  const used = r === "saved" ? (await cloudList())?.length : undefined;
  return cloudMessage(r, used);
}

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
  const { addManual, shelf } = useShelf();
  const [separate, setSeparate] = useState(false);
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

  // Already on your shelf? Then the file joins that book, so your progress and notes carry on.
  const match = file && title.trim() ? shelf?.find((e) => sameBook(e.book, { title, author })) : undefined;
  const joining = !!match && !separate;

  async function add() {
    if (!file || !profile) return;
    if (!title.trim()) return setError("Add the book's title.");
    setBusy(true);
    const id = joining ? match!.book.id : await addManual({ title: title.trim(), author: author.trim(), pages, genre: null, cover, status: "reading" });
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
    const where = await alsoToAccount(profile.id, id, file.f, file.kind);
    setBusy(false);
    closeSheet();
    toast(`Added. ${where}`);
    router.push(`/read/${id}`);
  }

  return (
    <>
      <h3 className="text-xl">Read your own ebook</h3>
      <div className="text-[13px] text-muted">
        EPUB or PDF, up to {MAX_EBOOK_MB} MB, without DRM. Up to {ACCOUNT_BOOKS} books ({ACCOUNT_MAX_MB} MB each) are saved to your account
        so they open on any device; others stay on this one. Your page, quotes and notes always sync.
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
          {match && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-soft p-3">
              <span className="w-[40px] flex-none">
                <Cover thumb book={match.book} />
              </span>
              <span className="min-w-0 flex-1 text-[13px] leading-snug">
                {joining ? (
                  <>
                    <b className="font-semibold">{match.book.title}</b> is already on your shelf. The file will be added to it, so your page,
                    progress and notes carry on.{" "}
                    <button type="button" className="linkbtn text-[13px] text-muted" onClick={() => setSeparate(true)}>
                      It&apos;s a different book
                    </button>
                  </>
                ) : (
                  <>
                    This will be added as a separate book.{" "}
                    <button type="button" className="linkbtn text-[13px]" onClick={() => setSeparate(false)}>
                      Add it to {match.book.title} instead
                    </button>
                  </>
                )}
              </span>
            </div>
          )}
          <FormError message={error} />
          <button type="button" className="btn mt-5" disabled={busy} onClick={add}>
            {busy ? "Adding…" : joining ? "Add to my copy and read" : "Add and start reading"}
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
      const [files, saved] = await Promise.all([listEbooks(profile.id), cloudList()]);
      if (!files.some((f) => f.bookId === book.id) && !saved?.some((f) => f.book_id === book.id)) return setHas(null);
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
    toast(await alsoToAccount(profile!.id, book.id, f!, c.kind));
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

/** You tab: your ebooks, saved to your account (up to 3) and/or kept on this device. */
export function EbooksSheet() {
  const { profile } = useProfile();
  const { loadBook } = useShelf();
  const { closeSheet, openSheet, toast } = useUi();
  const router = useRouter();
  type Row = { bookId: string; title: string; kind: EbookKind; size: number; added: string; here: boolean; saved: boolean };
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [accountOn, setAccountOn] = useState(true);

  const load = useCallback(async () => {
    if (!profile) return;
    const [local, saved] = await Promise.all([listEbooks(profile.id), cloudList()]);
    setAccountOn(saved !== null);
    const ids = new Set([...local.map((f) => f.bookId), ...(saved ?? []).map((f) => f.book_id)]);
    const list = await Promise.all(
      [...ids].map(async (bookId) => {
        const l = local.find((f) => f.bookId === bookId);
        const c = saved?.find((f) => f.book_id === bookId);
        return {
          bookId,
          title: (await loadBook(bookId))?.title ?? l?.name ?? c?.name ?? "Book",
          kind: (l?.kind ?? c?.kind)!,
          size: l?.size ?? c?.size ?? 0,
          added: l?.added ?? c?.created_at ?? "",
          here: !!l,
          saved: !!c,
        };
      }),
    );
    setRows(list.sort((a, b) => b.added.localeCompare(a.added)));
  }, [profile, loadBook]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the device and the server
    load();
  }, [load]);

  const savedCount = (rows ?? []).filter((r) => r.saved).length;

  async function saveToAccount(r: Row) {
    setBusy(r.bookId);
    const file = await getEbook(profile!.id, r.bookId);
    if (file) {
      const msg = await alsoToAccount(profile!.id, r.bookId, new File([file.blob], file.name, { type: file.blob.type }), file.kind);
      toast(msg);
    }
    setBusy(null);
    load();
  }

  async function removeFromAccount(r: Row) {
    setBusy(r.bookId);
    const err = await cloudRemove(r.bookId);
    setBusy(null);
    if (err) return toast(err);
    toast(r.here ? "Removed from your account. It's still on this device." : "Removed from your account.");
    load();
  }

  async function removeFromDevice(r: Row) {
    await removeEbook(profile!.id, r.bookId);
    toast(r.saved ? "Removed from this device. It's still in your account." : "Removed from this device. The book stays on your shelf.");
    load();
  }

  return (
    <>
      <h3 className="text-xl">Your ebooks</h3>
      <div className="text-[13px] text-muted">
        {accountOn
          ? `${savedCount} of ${ACCOUNT_BOOKS} saved to your account (they open on any device). Removing a file keeps the book, your place and your notes.`
          : "Files stay on this device. Removing one keeps the book, your place and your notes."}
      </div>
      {accountOn && (
        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          {Array.from({ length: ACCOUNT_BOOKS }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < savedCount ? "bg-ink" : "bg-soft"}`} />
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-col gap-2">
        {rows?.map((r) => (
          <div key={r.bookId} className="rounded-2xl border border-hair bg-card px-3.5 py-3">
            <button
              type="button"
              className="block w-full min-w-0 text-left"
              onClick={() => {
                closeSheet();
                router.push(`/read/${r.bookId}`);
              }}
            >
              <b className="block truncate text-sm font-semibold">{r.title}</b>
              <span className="text-xs text-muted">
                {r.kind.toUpperCase()} · {mb(r.size)} · {r.saved && r.here ? "In your account and on this device" : r.saved ? "In your account" : "On this device only"}
              </span>
            </button>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {accountOn && !r.saved && r.here && (
                <button
                  type="button"
                  className="rounded-full bg-ink px-3 py-1.5 text-[12.5px] font-semibold text-inv disabled:opacity-50"
                  disabled={busy !== null || savedCount >= ACCOUNT_BOOKS || r.size > ACCOUNT_MAX_MB * 1024 * 1024}
                  onClick={() => saveToAccount(r)}
                >
                  {r.size > ACCOUNT_MAX_MB * 1024 * 1024 ? `Over ${ACCOUNT_MAX_MB} MB` : savedCount >= ACCOUNT_BOOKS ? "Account full" : "Save to account"}
                </button>
              )}
              {r.saved && (
                <button type="button" className="rounded-full border border-line px-3 py-1.5 text-[12.5px] font-semibold disabled:opacity-50" disabled={busy !== null} onClick={() => removeFromAccount(r)}>
                  Remove from account
                </button>
              )}
              {r.here && (
                <button type="button" className="rounded-full border border-line px-3 py-1.5 text-[12.5px] font-semibold disabled:opacity-50" disabled={busy !== null} onClick={() => removeFromDevice(r)}>
                  Remove from device
                </button>
              )}
            </div>
          </div>
        ))}
        {rows && !rows.length && (
          <p className="text-[13px] text-muted">
            No ebooks yet.{" "}
            {!accountOn &&
              (inHomeScreenApp()
                ? "Files added in Safari don't show up in the home screen app (and the other way round), so add them here."
                : "Files added in the home screen app don't show up in Safari (and the other way round), so add them where you read.")}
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
  const { openSheet } = useUi();
  const [last, setLast] = useState<{ bookId: string; percent: number } | null>(null);
  const [none, setNone] = useState(false);

  useEffect(() => {
    if (!profile || !shelf) return;
    let live = true;
    (async () => {
      const [here, saved] = await Promise.all([listEbooks(profile.id), cloudList()]);
      // Books in your account count too: they open here and download on the way.
      const files = [
        ...here,
        ...(saved ?? []).filter((c) => !here.some((f) => f.bookId === c.book_id)).map((c) => ({ bookId: c.book_id, added: c.created_at })),
      ];
      if (live) setNone(files.length === 0);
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
  // No ebooks yet: an easy way in.
  if (none)
    return (
      <button
        type="button"
        onClick={() => openSheet(<UploadEbookSheet />)}
        className="mt-4 flex w-full items-center gap-3.5 rounded-[22px] border border-hair bg-card p-3 pr-4 text-left shadow-card"
      >
        <span className="grid h-[62px] w-[46px] flex-none place-items-center rounded-[6px] bg-soft">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v5h14v-5" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">Read your own books here</span>
          <span className="block text-[12.5px] leading-snug text-muted">Upload an EPUB or PDF and read it in {APP_NAME}, with highlights and notes.</span>
        </span>
        <span className="flex-none rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-inv">Upload</span>
      </button>
    );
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
