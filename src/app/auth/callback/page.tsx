"use client";

import { useEffect } from "react";
import { supabaseCallbackClient } from "@/lib/supabase/client";

/**
 * Where the sign-in email link and Google sign-in land.
 * - Email links arrive with the session in the part of the address after "#".
 * - Google arrives with "?code=", swapped here for a session.
 * Either way the session is saved and the person goes to Home, or to
 * "Set a new password" when the link came from Forgot password.
 */
export default function AuthCallbackPage() {
  useEffect(() => {
    (async () => {
      const supabase = supabaseCallbackClient();
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.slice(1));
      let ok = false;
      const isReset = hash.get("type") === "recovery";
      // A new Google account while the beta is invite-only: the database said no.
      const refused = /invite-only/i.test(`${query.get("error_description") ?? ""} ${hash.get("error_description") ?? ""}`);

      if (hash.get("access_token") && hash.get("refresh_token")) {
        const { error } = await supabase.auth.setSession({
          access_token: hash.get("access_token")!,
          refresh_token: hash.get("refresh_token")!,
        });
        ok = !error;
      } else if (query.get("code")) {
        const { error } = await supabase.auth.exchangeCodeForSession(query.get("code")!);
        ok = !error;
      }

      // Never leave sign-in details sitting in the address bar or history.
      window.history.replaceState(null, "", "/auth/callback");
      window.location.replace(refused ? "/signin?error=invite" : !ok ? "/signin?error=link" : isReset ? "/reset-password" : "/");
    })();
  }, []);

  return (
    <main className="grid min-h-dvh place-items-center px-5 text-[13px] text-muted" aria-live="polite">
      Signing you in…
    </main>
  );
}
