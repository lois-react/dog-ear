"use client";

import { useEffect } from "react";
import { supabaseCallbackClient } from "@/lib/supabase/client";

/**
 * Where the sign-in email link and Google sign-in land.
 * - Email links arrive with the session in the part of the address after "#".
 * - Google arrives with "?code=", swapped here for a session.
 * Either way the session is saved and the person goes to Home.
 */
export default function AuthCallbackPage() {
  useEffect(() => {
    (async () => {
      const supabase = supabaseCallbackClient();
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.slice(1));
      let ok = false;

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
      window.location.replace(ok ? "/" : "/signin?error=link");
    })();
  }, []);

  return (
    <main className="grid min-h-dvh place-items-center px-5 text-[13px] text-muted" aria-live="polite">
      Signing you in…
    </main>
  );
}
