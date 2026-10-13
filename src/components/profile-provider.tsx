"use client";

import { Suspense, createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { LEGACY_DEFAULTS, LEGACY_PROFILE_COLUMNS, PROFILE_COLUMNS, type Profile } from "@/lib/profile";
import { applyTheme, storedTheme } from "@/lib/theme";

type Ctx = {
  profile: Profile | null; // null while loading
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
  // True until the database has the Phase 8 columns; the app then skips first-run setup.
  const [legacy, setLegacy] = useState(false);
  const cols = legacy ? LEGACY_PROFILE_COLUMNS : PROFILE_COLUMNS;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        window.location.replace("/signin");
        return;
      }
      let columns: string = PROFILE_COLUMNS;
      let { data, error } = await supabase.from("profiles").select(columns).eq("id", auth.user.id).maybeSingle();
      if (error?.code === "42703") {
        columns = LEGACY_PROFILE_COLUMNS;
        setLegacy(true);
        ({ data, error } = await supabase.from("profiles").select(columns).eq("id", auth.user.id).maybeSingle());
      }
      if (!data) {
        // Normally created automatically at sign-up; this is a safety net.
        ({ data } = await supabase.from("profiles").insert({ id: auth.user.id }).select(columns).single());
      }
      if (cancelled || !data) return;
      const p = { ...(columns === PROFILE_COLUMNS ? {} : LEGACY_DEFAULTS), ...(data as object) } as unknown as Profile;
      setProfile(p);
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
      if (!error && data) setProfile({ ...(legacy ? LEGACY_DEFAULTS : {}), ...(data as object) } as unknown as Profile);
      return { error };
    },
    [supabase, profile, cols, legacy],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    applyTheme("system");
    window.location.replace("/signin");
  }, [supabase]);

  return (
    <ProfileContext value={{ profile, updateProfile, signOut }}>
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
    let next: string | null = null;
    try {
      next = localStorage.getItem("dogear-next");
      if (next) localStorage.removeItem("dogear-next");
    } catch {}
    if (next && next !== pathname) router.replace(next);
    else if (pathname === "/welcome" || pathname === "/setup") router.replace("/");
  }, [profile, pathname, router]);
  return null;
}
