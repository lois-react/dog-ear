"use client";

import { useEffect, useState } from "react";
import { Avatar } from "./avatar";
import { Card } from "./bits";
import { FormError } from "./form";
import { useFriends, type Person } from "./friends-provider";
import { useProfile } from "./profile-provider";
import { useUi } from "./ui";
import { supabaseBrowser } from "@/lib/supabase/client";

const REASONS = [
  ["spoiler", "It spoils the story without warning"],
  ["mean", "It's mean or hateful"],
  ["spam", "It's spam"],
  ["other", "Something else"],
] as const;

type Target = { note: { id: string; user_id: string } } | { reply: { id: string; user_id: string } };

/** Report a note or reply, and optionally block the person who wrote it. */
export function ReportSheet({ target, onDone }: { target: Target; onDone?: () => void }) {
  const { person, refresh } = useFriends();
  const { closeSheet, toast } = useUi();
  const [reason, setReason] = useState<(typeof REASONS)[number][0] | null>(null);
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const what = "note" in target ? "note" : "reply";
  const authorId = "note" in target ? target.note.user_id : target.reply.user_id;
  const author = person(authorId);
  const name = author?.name?.split(" ")[0] || author?.username || "this person";

  async function report() {
    if (!reason) return setError("Pick a reason.");
    setBusy(true);
    const { error: e } = await supabaseBrowser()
      .from("reports")
      .insert({
        note_id: "note" in target ? target.note.id : null,
        reply_id: "reply" in target ? target.reply.id : null,
        reason,
        details: details.trim().slice(0, 500) || null,
      });
    setBusy(false);
    if (e) return setError("Couldn't send the report. Try again.");
    closeSheet();
    toast(`Thanks. We've hidden this ${what} for you.`);
    onDone?.();
  }

  async function block() {
    setBusy(true);
    const { error: e } = await supabaseBrowser().rpc("block_user", { p_user: authorId });
    setBusy(false);
    if (e) return setError("Couldn't block. Try again.");
    await refresh();
    closeSheet();
    toast(`Blocked ${name}`);
    onDone?.();
  }

  return (
    <>
      <h3 className="text-xl">Report this {what}</h3>
      <div className="text-[13px] text-muted">Reports are private. {name} won&apos;t know it was you.</div>
      <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="Reason">
        {REASONS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={reason === k}
            onClick={() => setReason(k)}
            className={`rounded-2xl border px-4 py-3 text-left text-sm font-medium ${reason === k ? "border-ink bg-ink text-inv" : "border-hair bg-card"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="field-label" htmlFor="report-details">
        Anything else? (optional)
      </label>
      <textarea id="report-details" className="field min-h-[70px]" maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
      <FormError message={error} />
      <button type="button" className="btn mt-5" disabled={busy} onClick={report}>
        Send report
      </button>
      <div className="mt-1 text-center">
        <button type="button" className="linkbtn text-muted" disabled={busy} onClick={block}>
          Block {name} instead
        </button>
      </div>
    </>
  );
}

/** You tab: private profile switch and the people you've blocked. */
export function PrivacyCard() {
  const { profile, updateProfile } = useProfile();
  const { toast } = useUi();
  const [blocked, setBlocked] = useState<Person[] | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = supabaseBrowser();
      const { data } = await supabase.from("blocks").select("blocked_id");
      const ids = (data ?? []).map((b) => b.blocked_id as string);
      if (!ids.length) return setBlocked([]);
      const { data: ps } = await supabase.from("profiles").select("id, name, username, avatar_url").in("id", ids);
      setBlocked((ps as Person[]) ?? []);
    })();
  }, []);

  if (!profile) return null;

  async function toggle() {
    const { error } = await updateProfile({ is_private: !profile!.is_private });
    if (error) toast("Couldn't save that. Try again.");
  }

  async function unblock(p: Person) {
    const { error } = await supabaseBrowser().from("blocks").delete().eq("blocked_id", p.id);
    if (error) return toast("Couldn't unblock. Try again.");
    setBlocked((b) => b?.filter((x) => x.id !== p.id) ?? b);
    toast(`Unblocked ${p.name || p.username}`);
  }

  return (
    <Card className="mt-3">
      <div className="text-xs text-muted">Privacy</div>
      <button type="button" role="switch" aria-checked={profile.is_private} onClick={toggle} className="mt-2.5 flex w-full items-center gap-3 text-left">
        <span className="flex-1">
          <span className="block text-sm font-semibold">Private profile</span>
          <span className="block text-xs text-muted">
            People can only add you with your invite link, not by searching your username.
          </span>
        </span>
        <span className={`relative h-[30px] w-[50px] flex-none rounded-full transition-colors ${profile.is_private ? "bg-ink" : "bg-soft"}`}>
          <span
            className={`absolute top-[3px] h-6 w-6 rounded-full bg-card shadow-seg transition-[left] ${profile.is_private ? "left-[23px]" : "left-[3px]"}`}
          />
        </span>
      </button>
      {blocked && blocked.length > 0 && (
        <>
          <div className="mt-4 text-xs text-muted">Blocked</div>
          <div className="mt-2 flex flex-col gap-2">
            {blocked.map((p) => (
              <div key={p.id} className="flex items-center gap-3">
                <Avatar person={p} size={30} />
                <span className="flex-1 text-sm font-medium">{p.name || p.username}</span>
                <button type="button" className="pill" onClick={() => unblock(p)}>
                  Unblock
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/** Your own note's menu: feature a quote on your public page, or delete the note. */
export function DeleteNoteSheet({ note, onDone }: { note: { id: string; kind: string; audio_path: string | null }; onDone?: () => void }) {
  const { closeSheet, toast } = useUi();
  const [busy, setBusy] = useState(false);
  const [featured, setFeatured] = useState<boolean | null>(null);
  const what = note.kind === "quote" ? "quote" : note.kind === "voice" ? "voice note" : "note";

  useEffect(() => {
    if (note.kind !== "quote") return;
    supabaseBrowser()
      .from("notes")
      .select("featured")
      .eq("id", note.id)
      .maybeSingle()
      .then(({ data }) => setFeatured(data ? !!data.featured : null));
  }, [note]);

  async function feature() {
    const next = !featured;
    const { error } = await supabaseBrowser().from("notes").update({ featured: next }).eq("id", note.id);
    if (error) return toast(/up to 6/.test(error.message) ? "You can feature up to 6 quotes. Unfeature one first." : "Couldn't save that. Try again.");
    setFeatured(next);
    toast(next ? "Shown on your public page" : "Removed from your public page");
  }

  async function del() {
    setBusy(true);
    const supabase = supabaseBrowser();
    const { error } = await supabase.from("notes").delete().eq("id", note.id);
    if (!error && note.audio_path) await supabase.storage.from("voice").remove([note.audio_path]);
    setBusy(false);
    closeSheet();
    if (error) return toast("Couldn't delete. Try again.");
    toast(`Deleted your ${what}`);
    onDone?.();
  }

  return (
    <>
      {featured !== null && (
        <>
          <h3 className="text-xl">Your quote</h3>
          <button type="button" role="switch" aria-checked={featured} onClick={feature} className="mt-3 mb-6 flex w-full items-center gap-3 text-left">
            <span className="flex-1">
              <span className="block text-sm font-semibold">Show on my public page</span>
              <span className="block text-xs text-muted">Up to 6 favourite lines appear on your shareable shelf link.</span>
            </span>
            <span className={`relative h-[30px] w-[50px] flex-none rounded-full transition-colors ${featured ? "bg-ink" : "bg-soft"}`}>
              <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-card shadow-seg transition-[left] ${featured ? "left-[23px]" : "left-[3px]"}`} />
            </span>
          </button>
        </>
      )}
      <h3 className={featured !== null ? "text-base" : "text-xl"}>Delete this {what}?</h3>
      <div className="mt-1 text-[13px] text-muted">It will be gone for good, along with its likes and replies.</div>
      <button type="button" className="btn mt-5" disabled={busy} onClick={del}>
        {busy ? "Deleting…" : "Delete"}
      </button>
      <div className="mt-1 text-center">
        <button type="button" className="linkbtn text-muted" onClick={closeSheet}>
          Keep it
        </button>
      </div>
    </>
  );
}

/** The ••• on a note: delete your own, report someone else's. */
export function noteMoreSheet(note: { id: string; user_id: string; kind: string; audio_path: string | null }, myId: string | undefined, onDone: () => void) {
  return note.user_id === myId ? <DeleteNoteSheet note={note} onDone={onDone} /> : <ReportSheet target={{ note }} onDone={onDone} />;
}
