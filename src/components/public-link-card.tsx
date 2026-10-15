"use client";

import { useEffect, useState } from "react";
import { Card } from "./bits";
import { useProfile } from "./profile-provider";
import { useUi } from "./ui";
import { APP_NAME, shareOrigin } from "@/config/app";

/** You tab: your shareable shelf link (/@username), for your bio. */
export function PublicLinkCard() {
  const { profile } = useProfile();
  const { toast } = useUi();
  const [origin, setOrigin] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
  useEffect(() => setOrigin(shareOrigin()), []);
  if (!profile?.username || !origin) return null;
  const url = `${origin}/@${profile.username}`;

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: `My shelf on ${APP_NAME}`, url });
        return;
      } catch {
        return; // they closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast(url);
    }
  }

  return (
    <Card className="mt-3">
      <div className="text-xs text-muted">Your public page</div>
      <div className="mt-1.5 truncate text-sm font-semibold">{url.replace(/^https?:\/\//, "")}</div>
      <div className="mt-0.5 text-xs text-muted">
        {profile.is_private
          ? "Your profile is private, so this page shows nothing. Turn off Private profile to share it."
          : "Your current reads, favourites, finished books and the quotes you feature. Hidden books never show."}
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" className="pill" onClick={share}>
          Share link
        </button>
        <a className="pill" href={`/@${profile.username}`} target="_blank" rel="noreferrer">
          Open
        </a>
      </div>
    </Card>
  );
}
