"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PageTitle } from "@/components/bits";
import { FormError } from "@/components/form";
import { useUi } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

/**
 * Choose a new password. Opened by the Forgot password email, and from
 * You > Change password.
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useUi();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 6) return setError("Passwords need at least 6 characters.");
    if (password !== again) return setError("The two passwords don't match.");
    setSaving(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setSaving(false);
    if (error) {
      return setError(
        error.code === "same_password"
          ? "That's your current password. Pick a new one."
          : error.code === "weak_password"
            ? "Pick a longer or less common password."
            : "Couldn't save your new password. Try again in a moment.",
      );
    }
    toast("Password saved");
    router.replace("/");
  }

  return (
    <main className="mx-auto max-w-[460px] px-5 pt-6 pb-10">
      <PageTitle title="Set a new password" sub="You'll use it the next time you sign in." />
      <form onSubmit={save} className="mt-2" noValidate>
        <label className="field-label" htmlFor="new-password">
          New password
        </label>
        <input
          id="new-password"
          className="field"
          type="password"
          autoComplete="new-password"
          placeholder="At least 6 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <label className="field-label" htmlFor="new-password-again">
          Type it again
        </label>
        <input
          id="new-password-again"
          className="field"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
        />
        <FormError message={error} />
        <button type="submit" className="btn mt-6" disabled={saving}>
          {saving ? "Saving…" : "Save password"}
        </button>
      </form>
      <div className="mt-2 text-center">
        <button type="button" className="linkbtn text-muted" onClick={() => router.replace("/")}>
          Not now
        </button>
      </div>
    </main>
  );
}
