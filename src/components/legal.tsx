import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo";
import { CloseButton } from "./close-button";
import { APP_NAME } from "@/config/app";

export const LEGAL_UPDATED = "13 October 2026";

/** Shared layout for the Terms and Privacy pages. Anyone can open them. */
export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-[620px] px-5 pt-5 pb-16">
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-block">
          <Logo />
        </Link>
        <CloseButton />
      </div>
      <h1 className="mt-8 text-[28px] leading-[1.1] tracking-[-0.025em]">{title}</h1>
      <p className="mt-2 text-xs text-muted">Last updated {LEGAL_UPDATED}</p>
      <p className="mt-4 text-[15px]">{intro}</p>
      <div className="legal mt-2">{children}</div>
      <p className="mt-10 text-[13px] text-muted">
        Questions? Reply to any email {APP_NAME} has sent you and it reaches the founder directly.{" "}
        <Link href="/terms" className="underline">
          Terms
        </Link>{" "}
        ·{" "}
        <Link href="/privacy" className="underline">
          Privacy
        </Link>
      </p>
    </main>
  );
}

export function H({ children }: { children: ReactNode }) {
  return <h2 className="mt-7 mb-2 text-lg">{children}</h2>;
}
