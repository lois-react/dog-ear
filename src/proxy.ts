import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

// Pages anyone can open without signing in.
// "/u" serves the public shelf pages at /@username.
const PUBLIC = ["/signin", "/auth", "/api/push", "/u", "/terms", "/privacy", "/demo"];

/**
 * Runs before every page. Keeps the sign-in session fresh and sends
 * signed-out visitors to /signin (and signed-in ones away from it).
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isPublic = path.startsWith("/@") || PUBLIC.some((p) => path === p || path.startsWith(p + "/"));

  // Fast path: a session that's still fresh doesn't need a trip to Supabase.
  // Pages are only shells; every piece of data is still checked by the
  // database (row level security), so this only decides where to send you.
  const exp = sessionExpiry(request);
  if (exp !== null && exp - Date.now() / 1000 > 120) {
    if (path === "/signin") return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.next({ request });
  }
  if (exp === null && !hasSessionCookie(request)) {
    if (isPublic) return NextResponse.next({ request });
    const next = path === "/" ? "" : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(new URL(`/signin${next}`, request.url));
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  // Validates the session with Supabase and refreshes it if needed.
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;

  if (!signedIn && !isPublic) {
    // Remember where they were heading (e.g. a friend's invite link).
    const next = path === "/" ? "" : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return redirect(request, response, `/signin${next}`);
  }
  if (signedIn && path === "/signin") return redirect(request, response, "/");
  return response;
}

const isAuthCookie = (name: string) => name.startsWith("sb-") && name.includes("-auth-token");

function hasSessionCookie(request: NextRequest) {
  return request.cookies.getAll().some((c) => isAuthCookie(c.name));
}

/**
 * When the saved sign-in expires (seconds), read from the session cookie
 * without contacting Supabase. Null if there's no readable session.
 */
function sessionExpiry(request: NextRequest): number | null {
  const parts = request.cookies
    .getAll()
    .filter((c) => isAuthCookie(c.name) && !c.name.endsWith("-code-verifier"))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  if (!parts.length) return null;
  try {
    let raw = parts.map((c) => c.value).join("");
    if (raw.startsWith("base64-")) {
      const b64 = raw.slice(7).replace(/-/g, "+").replace(/_/g, "/");
      raw = new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
    }
    const session = JSON.parse(raw) as { expires_at?: number; access_token?: string };
    return typeof session.expires_at === "number" && session.access_token ? session.expires_at : null;
  } catch {
    return null;
  }
}

// Keep refreshed session cookies when redirecting.
function redirect(request: NextRequest, from: NextResponse, to: string) {
  const res = NextResponse.redirect(new URL(to, request.url));
  for (const c of from.cookies.getAll()) res.cookies.set(c);
  return res;
}

export const config = {
  matcher: [
    {
      // Everything except static files, icons and the PWA files.
      source:
        "/((?!_next/static|_next/image|_vercel|api/cover|api/catalogue|favicon.ico|icons/|brand/|covers/|manifest.webmanifest|sw.js|offline.html|reader/|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)",
      // Moving between pages inside the app (and getting them ready) skips this
      // step: you're already in, and the database checks every request itself.
      // Opening the app or a link from outside still goes through it.
      missing: [
        { type: "header", key: "rsc" },
        { type: "header", key: "next-router-prefetch" },
      ],
    },
  ],
};
