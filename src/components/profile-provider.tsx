"use client";

import { Suspense, createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { LEGACY_DEFAULTS, LEGACY_PROFILE_COLUMNS, PROFILE_COLUMNS, TOUR_KEY, safeNext, type Profile } from "@/lib/profile";
import { applyTheme, storedTheme } from "@/lib/theme";
import { clearCache, readCache, writeCache } from "@/lib/cache";

type Ctx = {
  profile: Profile | null; // null while loading
  /** Known from the saved sign-in straight away, before the profile arrives. */
  userId: string | null;
  updateProfile: (patch: Partial<Omit<Profile, "id">>) => Promise<{ error: { code?: string; message: string } | null }>;
  signOut: () => Promise<void>;
};

const ProfileContext = createContext<Ctx | null>(null);

export function useProfile() {
  const ctx = use(ProfileContext);
  if (!ctx) throw new Error("useProfile must be used inside ProfileProvider");
  return ctx;
}

/**
 * Loads the signed-in person's profile once and shares it with every screen.
 * Sends people who haven't picked a username yet to the welcome step.
 */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const supabase = supabaseBrowser();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  // True until the database has the Phase 8 columns; the app then skips first-run setup.
  const [legacy, setLegacy] = useState(false);
  const cols = legacy ? LEGACY_PROFILE_COLUMNS : PROFILE_COLUMNS;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // The saved sign-in is read on the phone (no trip to the server); the
      // server checked it already when the page was requested.
      const { data: auth } = await supabase.auth.getSession();
      const uid = auth.session?.user.id;
      if (!uid) {
        window.location.replace("/signin");
        return;
      }
      setUserId(uid);
      const cached = readCache<Profile>("profile", uid);
      if (cached) setProfile(cached);
      let columns: string = PROFILE_COLUMNS;
      let { data, error } = await supabase.from("profiles").select(columns).eq("id", uid).maybeSingle();
      if (error?.code === "42703") {
        columns = LEGACY_PROFILE_COLUMNS;
        setLegacy(true);
        ({ data, error } = await supabase.from("profiles").select(columns).eq("id", uid).maybeSingle());
      }
      if (!data) {
        // Normally created automatically at sign-up; this is a safety net.
        ({ data } = await supabase.from("profiles").insert({ id: uid }).select(columns).single());
      }
      if (cancelled || !data) return;
      const p = { ...(columns === PROFILE_COLUMNS ? {} : LEGACY_DEFAULTS), ...(data as object) } as unknown as Profile;
      setProfile(p);
      writeCache("profile", uid, p);
      // The profile's theme wins, so the choice follows you between devices.
      if (p.theme !== storedTheme()) applyTheme(p.theme);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const updateProfile = useCallback<Ctx["updateProfile"]>(
    async (patch) => {
      if (!profile) return { error: { message: "Not loaded yet" } };
      const { data, error } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", profile.id)
        .select(cols)
        .single();
      if (!error && data) {
        const p = { ...(legacy ? LEGACY_DEFAULTS : {}), ...(data as object) } as unknown as Profile;
        setProfile(p);
        writeCache("profile", p.id, p);
      }
      return { error };
    },
    [supabase, profile, cols, legacy],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    clearCache();
    applyTheme("system");
    window.location.replace("/signin");
  }, [supabase]);

  return (
    <ProfileContext value={{ profile, userId, updateProfile, signOut }}>
      {children}
      <Suspense fallback={null}>
        <WelcomeGate profile={profile} />
      </Suspense>
    </ProfileContext>
  );
}

/**
 * Welcome step until a username is chosen, then first-run setup, then on to
 * any remembered page (like a friend's invite link).
 */
function WelcomeGate({ profile }: { profile: Profile | null }) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!profile) return;
    if (!profile.username) {
      if (pathname !== "/welcome") router.replace("/welcome");
      return;
    }
    if (!profile.onboarded) {
      if (pathname !== "/setup" && !pathname.startsWith("/invite/")) router.replace("/setup");
      return;
    }
    // Fresh from setup: the welcome tour first.
    let touring = false;
    try {
      touring = localStorage.getItem(TOUR_KEY) === "1";
    } catch {}
    if (touring) {
      if (pathname !== "/tour") router.replace("/tour");
      return;
    }
    let next: string | null = null;
    try {
      next = safeNext(localStorage.getItem("dogear-next"));
      localStorage.removeItem("dogear-next");
    } catch {}
    if (next && next !== pathname) router.replace(next);
    else if (pathname === "/welcome" || pathname === "/setup") router.replace("/");
  }, [profile, pathname, router]);
  return null;
}
