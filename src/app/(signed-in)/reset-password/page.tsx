"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PageTitle } from "@/components/bits";
import { CloseButton } from "@/components/close-button";
import { FormError, PASSWORD_MIN, PasswordField, passwordOk } from "@/components/form";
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
    if (!passwordOk(password)) return setError(`Passwords need at least ${PASSWORD_MIN} characters, mixing letters with numbers or symbols.`);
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
    <main className="mx-auto max-w-[460px] px-5 pt-5 pb-10">
      <div className="flex justify-end">
        <CloseButton fallback="/you/settings" />
      </div>
      <PageTitle title="Set a new password" sub="You'll use it the next time you sign in." />
      <form onSubmit={save} className="mt-2" noValidate>
        <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" rules />
        <PasswordField id="new-password-again" label="Type it again" value={again} onChange={setAgain} autoComplete="new-password" />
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
