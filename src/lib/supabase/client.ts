import { createBrowserClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

let client: SupabaseClient | undefined;

/** The Supabase client for code running in the browser. */
export function supabaseBrowser() {
  client ??= createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
  return client;
}

/**
 * Only for sending sign-in emails. It asks Supabase for a link that works in
 * whichever browser opens it (the "implicit" flow). The usual flow only works
 * in the browser that requested the email, which breaks when someone asks on
 * a laptop and taps the link on their phone, or opens it inside the Gmail app.
 */
export function supabaseEmailLinkSender() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** A browser client that leaves the address bar alone, for the sign-in landing page. */
export function supabaseCallbackClient() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_KEY, {
    isSingleton: false,
    auth: { detectSessionInUrl: false },
  });
}
