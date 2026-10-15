"use client";

import { useState } from "react";
import { useProfile } from "@/components/profile-provider";
import { FormError, NameField, UsernameField } from "@/components/form";
import { PageTitle } from "@/components/bits";
import { USERNAME_RE, cleanUsername, saveErrorText, type Profile } from "@/lib/profile";
import { APP_NAME } from "@/config/app";

/** First-time step after signing up: pick a name and username. */
export default function WelcomePage() {
  const { profile } = useProfile();
  return (
    <main className="mx-auto max-w-[460px] px-5 pt-6 pb-10">
      <PageTitle title={`Welcome to ${APP_NAME}`} sub="Set up your profile so friends can find you." />
      {profile && <WelcomeForm profile={profile} />}
    </main>
  );
}

function WelcomeForm({ profile }: { profile: Profile }) {
  const { updateProfile } = useProfile();
  // Google sign-ups arrive with a name; suggest a username from it.
  const [name, setName] = useState(profile.name);
  const [username, setUsername] = useState(() => cleanUsername(profile.name.split(" ")[0] ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Add your name so friends know it's you.");
    if (!USERNAME_RE.test(username)) return setError("Usernames need 3 to 20 letters, numbers or underscores.");
    setSaving(true);
    setError(null);
    const { error } = await updateProfile({ name: name.trim(), username });
    setSaving(false);
    if (error?.code === "23505") return setError("That username is taken. Try another.");
    if (error) return setError(saveErrorText(error));
    // WelcomeGate moves on (Home, or the invite link they arrived with).
  }

  return (
    <form onSubmit={submit} className="mt-2" noValidate>
      <NameField value={name} onChange={setName} />
      <UsernameField value={username} onChange={setUsername} />
      <FormError message={error} />
      <button type="submit" className="btn mt-6" disabled={saving}>
        {saving ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
