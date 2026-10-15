import { timingSafeEqual } from "node:crypto";
import webpush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { APP_NAME } from "@/config/app";

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

function sameSecret(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Called by the database (never by browsers) for each new bell item, with the
 * person's devices. Sends the notification with standard web push.
 */
export async function POST(request: Request) {
  const secret = process.env.PUSH_SECRET;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!secret || !publicKey || !privateKey) return Response.json({ error: "Push isn't set up" }, { status: 503 });

  let body: { secret?: unknown; title?: unknown; body?: unknown; url?: unknown; subscriptions?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  if (typeof body.secret !== "string" || !sameSecret(body.secret, secret)) return Response.json({ error: "Not allowed" }, { status: 401 });

  const subs = (Array.isArray(body.subscriptions) ? body.subscriptions : []).slice(0, 20) as Sub[];
  const url = typeof body.url === "string" && body.url.startsWith("/") ? body.url : "/";
  const payload = JSON.stringify({
    // Always the app name: the database still sends the old one.
    title: APP_NAME,
    body: String(body.body ?? "").slice(0, 200),
    url,
  });

  webpush.setVapidDetails("mailto:hello@dog-ear.app", publicKey, privateKey);
  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(s, payload, { TTL: 60 * 60 * 24 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.endpoint);
      }
    }),
  );

  // Forget phones that turned notifications off or uninstalled the app.
  if (gone.length) {
    await createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } }).rpc("drop_push_subscriptions", {
      p_secret: secret,
      p_endpoints: gone,
    });
  }
  return Response.json({ sent, gone: gone.length });
}
