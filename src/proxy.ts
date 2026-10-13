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

  const path = request.nextUrl.pathname;
  const isPublic = path.startsWith("/@") || PUBLIC.some((p) => path === p || path.startsWith(p + "/"));

  if (!signedIn && !isPublic) {
    // Remember where they were heading (e.g. a friend's invite link).
    const next = path === "/" ? "" : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return redirect(request, response, `/signin${next}`);
  }
  if (signedIn && path === "/signin") return redirect(request, response, "/");
  return response;
}

// Keep refreshed session cookies when redirecting.
function redirect(request: NextRequest, from: NextResponse, to: string) {
  const res = NextResponse.redirect(new URL(to, request.url));
  for (const c of from.cookies.getAll()) res.cookies.set(c);
  return res;
}

export const config = {
  matcher: [
    // Everything except static files, icons and the PWA files.
    "/((?!_next/static|_next/image|_vercel|api/cover|api/catalogue|favicon.ico|icons/|covers/|manifest.webmanifest|sw.js|offline.html|reader/|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)",
  ],
};
