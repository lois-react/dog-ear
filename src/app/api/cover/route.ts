import { type NextRequest } from "next/server";
import { SUPABASE_URL } from "@/lib/supabase/env";

// Only real covers: the same places the database accepts cover links from.
const ALLOWED = new Set(["covers.openlibrary.org", "books.google.com", "books.googleusercontent.com", new URL(SUPABASE_URL).host]);

/**
 * Passes a book cover through our own address, so share cards (drawn on a
 * canvas in the browser) are allowed to include it.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("u");
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    return new Response("Bad cover link", { status: 400 });
  }
  if (!ALLOWED.has(url.host) || !["https:", "http:"].includes(url.protocol)) return new Response("Not allowed", { status: 403 });
  if (url.protocol === "http:" && !["127.0.0.1:54321", "localhost:54321"].includes(url.host)) return new Response("Not allowed", { status: 403 });

  const res = await fetch(url, { redirect: "follow" });
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.startsWith("image/")) return new Response("Cover not found", { status: 404 });
  return new Response(res.body, {
    headers: { "content-type": type, "cache-control": "public, max-age=86400, immutable" },
  });
}
