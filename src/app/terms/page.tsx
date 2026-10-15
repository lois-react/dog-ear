import type { Metadata } from "next";
import { H, LegalPage } from "@/components/legal";
import { APP_NAME } from "@/config/app";

export const metadata: Metadata = { title: `Terms of Service · ${APP_NAME}` };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={`By using ${APP_NAME} you agree to these terms. They're short and in plain words. Please read them.`}
    >
      <H>{APP_NAME} is in beta</H>
      <p>
        {APP_NAME} is free and still being built. Things may change, break or be removed, and we can&apos;t promise it will always be
        available. We do our best to keep your data safe and backed up, but please keep your own copy of anything you can&apos;t lose.
      </p>

      <H>Your account</H>
      <ul>
        <li>You need to be 13 or older.</li>
        <li>Keep your password to yourself. You&apos;re responsible for what happens on your account.</li>
        <li>While {APP_NAME} is invite-only, invite codes are for people you know. Please don&apos;t sell or post them publicly.</li>
      </ul>

      <H>What you post</H>
      <ul>
        <li>
          Your notes, quotes, voice notes and posts are yours. You let us store them and show them to the people you share them with, as
          described in the Privacy Policy.
        </li>
        <li>Quote books fairly: short passages, not whole chapters.</li>
        <li>
          Be kind. No harassment, hate, spam, or anything illegal. Keep spoilers where they belong: only write about later chapters once
          you&apos;ve reached them, so the page lock can protect your friends.
        </li>
        <li>We may hide or remove content, or close accounts, that break these rules. Reports help us spot them.</li>
      </ul>

      <H>Your own ebooks</H>
      <p>
        Only add ebook files you have the right to read. They stay on your phone; we never receive or share them. Don&apos;t try to remove
        copy protection (DRM) to use a file in {APP_NAME}.
      </p>

      <H>Book information</H>
      <p>
        Book details and covers come from Open Library, Google Books and from people adding books themselves, so they may sometimes be
        wrong.
      </p>

      <H>The legal bit</H>
      <p>
        {APP_NAME} is provided as it is, without guarantees. As far as the law allows, we aren&apos;t responsible for losses from using it or
        not being able to use it. You can stop using {APP_NAME} at any time.
      </p>

      <H>Changes</H>
      <p>We may update these terms. We&apos;ll change the date above, and tell you in the app for anything important.</p>
    </LegalPage>
  );
}
