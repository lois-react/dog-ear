"use client";

import { useEffect, useState } from "react";
import { Card } from "./bits";
import { useUi } from "./ui";
import { useProfile } from "./profile-provider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { APP_NAME } from "@/config/app";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

type State =
  | "loading"
  | "unsupported"
  | "install-first"
  | "denied"
  | "off"
  | "on";

function keyBytes(base64: string) {
  const s = (base64 + "=".repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;

/** An on/off switch row, like the rest of Settings. */
function Switch({
  on,
  disabled,
  onClick,
  title,
  hint,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
      className="mt-2.5 flex w-full items-center gap-3 text-left"
    >
      <span className="flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span
        className={`relative h-[30px] w-[50px] flex-none rounded-full transition-colors ${on ? "bg-ink" : "bg-soft"}`}
      >
        <span
          className={`absolute top-[3px] h-6 w-6 rounded-full bg-card shadow-seg transition-[left] ${on ? "left-[23px]" : "left-[3px]"}`}
        />
      </span>
    </button>
  );
}

/** You tab: push notifications for this phone, and Pagecove's own reading nudges. */
export function PushCard() {
  const { toast } = useUi();
  const { profile } = useProfile();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  // null until loaded, or when the database step for nudges hasn't been run.
  const [nudges, setNudges] = useState<boolean | null>(null);

  useEffect(() => {
    if (!profile) return;
    supabaseBrowser()
      .from("profiles")
      .select("app_nudges")
      .eq("id", profile.id)
      .maybeSingle()
      .then(
        ({ data, error }) =>
          !error &&
          data &&
          setNudges((data as { app_nudges: boolean }).app_nudges),
      );
  }, [profile]);

  async function toggleNudges() {
    if (!profile || nudges === null) return;
    const next = !nudges;
    setNudges(next);
    const { error } = await supabaseBrowser()
      .from("profiles")
      .update({ app_nudges: next })
      .eq("id", profile.id);
    if (error) {
      setNudges(!next);
      return toast("Couldn't save. Try again.");
    }
    toast(next ? "Reading nudges on" : "Reading nudges off");
  }

  useEffect(() => {
    (async () => {
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        return setState(
          isIos() && !standalone() ? "install-first" : "unsupported",
        );
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })();
  }, []);

  if (!KEY && nudges === null) return null; // push isn't set up for this app yet

  async function turnOn() {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(KEY),
        }));
      const json = sub.toJSON();
      const { error } = await supabaseBrowser()
        .from("push_subscriptions")
        .insert({
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh,
          auth: json.keys?.auth,
        });
      if (error && error.code !== "23505") throw error;
      setState("on");
      toast("Notifications on");
    } catch {
      toast("Couldn't turn notifications on. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await supabaseBrowser()
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", sub.endpoint);
      await sub.unsubscribe();
    }
    setBusy(false);
    setState("off");
    toast("Notifications off");
  }

  const on = state === "on";
  const hint = {
    loading: "",
    unsupported: "This browser can't show notifications.",
    "install-first": `On iPhone, add ${APP_NAME} to your Home Screen first (Share, then Add to Home Screen), and open it from there.`,
    denied: `Notifications are blocked for ${APP_NAME}. Allow them in your phone's settings, then come back.`,
    off: "Replies, likes, invites and buddy read reminders on this phone.",
    on: "Replies, likes, invites and buddy read reminders on this phone.",
  }[state];

  return (
    <Card className="mt-3">
      <div className="text-xs text-muted">Notifications</div>
      {KEY && (
        <Switch
          on={on}
          disabled={busy || !(state === "on" || state === "off")}
          onClick={on ? turnOff : turnOn}
          title="Push notifications"
          hint={hint}
        />
      )}
      {nudges !== null && (
        <Switch
          on={nudges}
          onClick={toggleNudges}
          title={`Reading nudges from ${APP_NAME}`}
          hint="Now and then: a friend's note just ahead of you, a streak about to end, your month in books. Never more than 3 a week."
        />
      )}
    </Card>
  );
}
