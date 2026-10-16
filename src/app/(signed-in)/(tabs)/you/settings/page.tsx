"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/bits";
import { PrivacyCard } from "@/components/safety-sheets";
import { PushCard } from "@/components/push-card";
import { PublicLinkCard } from "@/components/public-link-card";
import { BetaSwitchCard } from "@/components/invite-codes";
import { ImportSheet } from "@/components/import-sheet";
import { ReadingPrefsSheet } from "@/components/prefs";
import { EbooksSheet } from "@/components/ebook-sheets";
import { HandwritingName, HandwritingSheet } from "@/components/handwriting-sheet";
import { TogetherHeader } from "@/components/together-bits";
import { useProfile } from "@/components/profile-provider";
import { useUi } from "@/components/ui";
import { applyTheme, THEMES, type Theme } from "@/lib/theme";
import { APP_NAME } from "@/config/app";

/** Settings: everything you set once and rarely touch. */
export default function SettingsPage() {
  const { profile, updateProfile, signOut } = useProfile();
  const { openSheet, toast } = useUi();
  if (!profile) return <TogetherHeader kicker="You" title="Settings" />;

  async function setTheme(theme: Theme) {
    applyTheme(theme); // instant
    const { error } = await updateProfile({ theme });
    if (error) toast("Couldn't save that. Check your connection.");
  }

  return (
    <>
      <TogetherHeader kicker="You" title="Settings" />

      <Card className="mt-4">
        <div className="text-xs text-muted">Appearance</div>
        <div className="mt-2.5 flex rounded-full bg-soft p-1" role="radiogroup" aria-label="Appearance">
          {THEMES.map((t) => {
            const on = profile.theme === t.value;
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setTheme(t.value)}
                className={`flex-auto rounded-full px-2 py-[9px] text-[13px] font-medium whitespace-nowrap ${on ? "bg-card text-ink shadow-seg" : "text-muted"}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </Card>

      <BetaSwitchCard />
      <PushCard />
      <PrivacyCard />
      <PublicLinkCard />

      <div className="mt-3 overflow-hidden rounded-[22px] border border-hair bg-card shadow-card">
        <SheetRow
          title="Reading preferences"
          sub="Favourite books, tropes, genres and spotlights for Discover"
          onClick={() => openSheet(<ReadingPrefsSheet />)}
        />
        <SheetRow
          title="My handwriting"
          sub={
            <>
              For notes in your books&apos; margins · <HandwritingName />
            </>
          }
          onClick={() => openSheet(<HandwritingSheet />)}
        />
        <SheetRow
          title="Your ebooks"
          sub={`Read your own EPUB and PDF files in ${APP_NAME}; up to 3 saved to your account`}
          onClick={() => openSheet(<EbooksSheet />)}
        />
        <SheetRow
          title="Import from Goodreads or StoryGraph"
          sub="Bring your shelf, ratings and finished dates with you"
          onClick={() => openSheet(<ImportSheet />)}
        />
      </div>

      <div className="mt-3 overflow-hidden rounded-[22px] border border-hair bg-card shadow-card">
        <LinkRow href="/tour" title="Take the welcome tour" />
        <LinkRow href="/terms" title="Terms of Service" />
        <LinkRow href="/privacy" title="Privacy Policy" />
      </div>

      <div className="mt-5 flex justify-center gap-6">
        <Link href="/reset-password" className="linkbtn text-muted">
          Change password
        </Link>
        <button type="button" className="linkbtn text-muted" onClick={signOut}>
          Sign out
        </button>
      </div>
    </>
  );
}

function SheetRow({ title, sub, onClick }: { title: string; sub: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 border-b border-line px-4 py-3.5 text-left last:border-0"
    >
      <span className="min-w-0 flex-1">
        <b className="block text-[15px] font-semibold">{title}</b>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-[18px] w-[18px] flex-none text-muted"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}

function LinkRow({ href, title }: { href: string; title: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-0">
      <b className="flex-1 text-[15px] font-semibold">{title}</b>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-[18px] w-[18px] flex-none text-muted"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 5l7 7-7 7" />
      </svg>
    </Link>
  );
}
