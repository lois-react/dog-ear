import { type NextRequest } from "next/server";
import { SUPABASE_URL } from "@/lib/supabase/env";

// Only real covers: the same places the database accepts cover links from.
const ALLOWED = new Set(["covers.openlibrary.org", "books.google.com", "books.googleusercontent.com", new URL(SUPABASE_URL).host]);

/**
 * Passes a book cover through our own address. Share cards (drawn on a canvas)
 * need this, and covers load much faster: Vercel's cache keeps each one close
 * to readers after the first person sees it, instead of every phone waiting on
 * Open Library.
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
    headers: {
      "content-type": type,
      // A cover at a given address never changes: keep it on phones and in Vercel's cache for a year.
      "cache-control": "public, max-age=31536000, immutable",
      "cdn-cache-control": "public, s-maxage=31536000, immutable",
    },
  });
}
