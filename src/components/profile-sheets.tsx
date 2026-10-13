"use client";

import { useRef, useState } from "react";
import { Avatar } from "./avatar";
import { FormError, NameField, UsernameField } from "./form";
import { IconCam } from "./icons";
import { supabaseBrowser } from "@/lib/supabase/client";
import { USERNAME_RE, type Profile } from "@/lib/profile";
import { shrinkImage } from "@/lib/image";
import { CHARACTER_PREFIX, Character, seedFrom } from "./character";

const isPhoto = (url: string | null | undefined) => !!url && !url.startsWith(CHARACTER_PREFIX);
const randomSeeds = () => Array.from({ length: 12 }, () => Math.floor(Math.random() * 2 ** 31));

/** "Your reading goal" sheet with − / + stepper (prototype goalSheet). */
export function GoalSheet({ initial, onSave }: { initial: number; onSave: (n: number) => Promise<unknown> }) {
  const [value, setValue] = useState(String(initial));
  const [saving, setSaving] = useState(false);
  const n = Math.max(1, Math.min(999, Math.round(Number(value) || 1)));

  return (
    <>
      <h3 className="text-xl">Your reading goal</h3>
      <div className="text-[13px] text-muted">How many books do you want to finish this year?</div>
      <div className="mt-[18px] flex items-center justify-center gap-[18px]">
        <StepButton label="One fewer" onClick={() => setValue(String(Math.max(1, n - 1)))}>
          −
        </StepButton>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          aria-label="Books"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-[130px] border-0 bg-transparent p-0 text-center text-[42px] font-bold tracking-[-0.02em] outline-none"
        />
        <StepButton label="One more" onClick={() => setValue(String(Math.min(999, n + 1)))}>
          +
        </StepButton>
      </div>
      <button
        type="button"
        className="btn mt-5"
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          await onSave(n);
          setSaving(false);
        }}
      >
        {saving ? "Saving…" : "Save goal"}
      </button>
    </>
  );
}

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="h-[50px] w-[50px] rounded-full border border-hair bg-card text-2xl shadow-card"
    >
      {children}
    </button>
  );
}

type Patch = Partial<Pick<Profile, "name" | "username" | "avatar_url">>;

/** Edit name, username and photo. onSave returns an error message, or null when saved. */
export function ProfileSheet({ profile, onSave }: { profile: Profile; onSave: (patch: Patch) => Promise<string | null> }) {
  const [name, setName] = useState(profile.name);
  const [username, setUsername] = useState(profile.username ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Your current dog first, then a handful of others to choose from.
  const [choices, setChoices] = useState<number[]>(() => {
    const current = profile.avatar_url?.startsWith(CHARACTER_PREFIX)
      ? Number(profile.avatar_url.slice(CHARACTER_PREFIX.length))
      : seedFrom(profile.id);
    return [current, ...randomSeeds().slice(0, 11)];
  });

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const small = await shrinkImage(file, 384);
      setPhoto(small);
      setPreview(URL.createObjectURL(small));
    } catch {
      setError("That photo couldn't be opened. Try a different one.");
    }
  }

  async function save() {
    if (!USERNAME_RE.test(username)) return setError("Usernames need 3 to 20 letters, numbers or underscores.");
    setSaving(true);
    setError(null);

    const supabase = supabaseBrowser();
    const path = `${profile.id}/avatar.jpg`;
    let nextAvatar = avatarUrl;
    const hadPhoto = profile.avatar_url?.includes("/storage/v1/object/public/avatars/");
    const keepsPhoto = !!avatarUrl && avatarUrl === profile.avatar_url;
    if (!photo && hadPhoto && !keepsPhoto) {
      await supabase.storage.from("avatars").remove([path]); // photo removed: free the space
    }
    if (photo) {
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .upload(path, photo, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" });
      if (upErr) {
        setSaving(false);
        return setError("Couldn't upload your photo. Try again.");
      }
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      nextAvatar = `${data.publicUrl}?v=${Date.now()}`; // new address so phones don't show the old photo
    }

    const msg = await onSave({ name: name.trim(), username, avatar_url: nextAvatar });
    setSaving(false);
    if (msg) setError(msg);
  }

  const shown = { ...profile, name, avatar_url: preview ?? avatarUrl };

  return (
    <>
      <h3 className="text-xl">Edit profile</h3>

      <div className="mt-4 flex items-center gap-3.5">
        <Avatar person={shown} size={64} />
        <div className="flex flex-col items-start">
          <button type="button" className="pill flex items-center gap-1.5" onClick={() => fileRef.current?.click()}>
            <IconCam className="h-4 w-4" />
            {isPhoto(shown.avatar_url) ? "Change photo" : "Use a photo"}
          </button>
          {isPhoto(shown.avatar_url) && (
            <button
              type="button"
              className="linkbtn py-2 text-[13px] text-muted"
              onClick={() => {
                setPhoto(null);
                setPreview(null);
                setAvatarUrl(null);
              }}
            >
              Remove photo
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>

      <span className="field-label">Or pick your dog</span>
      <div className="grid grid-cols-6 gap-2">
        {choices.map((seed) => {
          const value = `${CHARACTER_PREFIX}${seed}`;
          const on = !preview && avatarUrl === value;
          return (
            <button
              key={seed}
              type="button"
              aria-label="Choose this dog"
              aria-pressed={on}
              onClick={() => {
                setPhoto(null);
                setPreview(null);
                setAvatarUrl(value);
              }}
              className={`aspect-square overflow-hidden rounded-full ${on ? "ring-[3px] ring-ink ring-offset-2 ring-offset-bg" : ""}`}
            >
              <Character seed={seed} size={48} className="h-full w-full" />
            </button>
          );
        })}
      </div>
      <div className="text-right">
        <button type="button" className="linkbtn pb-0 text-[13px] text-muted" onClick={() => setChoices(randomSeeds())}>
          More dogs
        </button>
      </div>

      <NameField value={name} onChange={setName} />
      <UsernameField value={username} onChange={setUsername} />
      <FormError message={error} />

      <button type="button" className="btn mt-5" disabled={saving} onClick={save}>
        {saving ? "Saving…" : "Save"}
      </button>
    </>
  );
}
