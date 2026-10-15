import { type NextRequest } from "next/server";
import { discoverBooks } from "@/lib/books";

/**
 * Catalogue search for Discover's rows (for example "African writers &
 * stories"): recent, popular books (see discoverBooks). The same rows are asked for by many readers, so the answer is
 * kept in Vercel's cache for a day: only the first person waits on Open
 * Library and Google Books.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return Response.json([], { status: 400 });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const found = await discoverBooks(q, ctrl.signal);
    return Response.json(found, {
      headers: {
        "cache-control": "public, max-age=3600",
        "cdn-cache-control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return Response.json([], { status: 502, headers: { "cache-control": "no-store" } });
  } finally {
    clearTimeout(timer);
  }
}
