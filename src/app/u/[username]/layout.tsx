import type { Metadata } from "next";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { APP_NAME } from "@/config/app";

type Pub = { private: boolean; name?: string; username?: string; reading?: { title: string }[]; finished_this_year?: number };

/** A shared /@username link shows whose shelf it is. Private profiles show nothing personal. */
export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const name = decodeURIComponent(username).replace(/^@/, "").toLowerCase();
  let p: Pub | null = null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_profile`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "content-type": "application/json" },
      body: JSON.stringify({ p_username: name }),
      next: { revalidate: 600 },
    });
    if (res.ok) p = (await res.json()) as Pub | null;
  } catch {}
  if (!p || p.private) return { title: APP_NAME };
  const who = p.name || `@${p.username}`;
  const reading = p.reading?.[0]?.title;
  const description = [reading ? `Reading ${reading}` : null, `${p.finished_this_year ?? 0} books finished this year`, "Read with friends, without spoilers."]
    .filter(Boolean)
    .join(" · ");
  const title = `${who}'s shelf on ${APP_NAME}`;
  return { title, description, openGraph: { title, description }, twitter: { title, description } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
