import type { Metadata } from "next";
import { H, LegalPage } from "@/components/legal";
import { APP_NAME } from "@/config/app";

export const metadata: Metadata = { title: `Privacy Policy · ${APP_NAME}` };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={`${APP_NAME} is a small, free reading app. This page explains, in plain words, what we keep about you, who can see it, and how to have it removed.`}
    >
      <H>What we keep</H>
      <ul>
        <li>
          <b>Your account:</b> your email address and password. Passwords are stored scrambled, so nobody can read them, not even us. If you
          use Google, we get your name, email and profile photo from Google.
        </li>
        <li>
          <b>Your profile:</b> name, username, photo or dog character, yearly goal, theme, and the reading preferences you choose.
        </li>
        <li>
          <b>Your reading:</b> the books on your shelf, your page or percentage, dates, ratings, vibe checks, tropes and reading sessions.
        </li>
        <li>
          <b>What you write:</b> quotes, thoughts, voice notes, replies, likes, book club posts, and reports you send.
        </li>
        <li>
          <b>People:</b> your friends, friend requests, people you block, buddy reads and clubs you&apos;re in, and invite codes you use or
          share.
        </li>
        <li>
          <b>Notifications:</b> if you turn them on, a technical address for your phone so we can send them.
        </li>
      </ul>

      <H>What stays on your phone</H>
      <p>
        Ebook files you add to read in {APP_NAME} never leave your phone. Neither do your reading position inside a file or your text size. To
        open faster, the app also keeps a copy of your own profile, shelf, friends and sessions on your phone; it&apos;s removed when you
        sign out.
      </p>

      <H>Who can see what</H>
      <ul>
        <li>
          <b>Friends</b> see your shelf and where you are in each book, except books you hide. They see your notes only once they&apos;ve
          reached the page you wrote them on (the spoiler lock).
        </li>
        <li>
          <b>Buddy read and club members</b> see your progress in that book and your posts, with the same spoiler lock.
        </li>
        <li>
          <b>Anyone with your public page link</b> sees your current reads, favourite books, finished books and the quotes you chose to
          feature. Turn on Private profile and that page shows nothing.
        </li>
        <li>We don&apos;t sell your information or show you ads.</li>
      </ul>

      <H>Services we use</H>
      <p>
        A few trusted services help run {APP_NAME}: they host the app, store its data, send sign-in emails, and look up books when you search.
        They only use your information to provide {APP_NAME}. If you choose Continue with Google or turn on notifications, Google or your
        phone&apos;s notification service is involved too.
      </p>

      <H>Counting visits</H>
      <p>We count visits to {APP_NAME}&apos;s pages to see how it&apos;s used. This uses no cookies and doesn&apos;t identify you.</p>

      <H>Removing your data</H>
      <p>
        You can delete your notes, remove books, unfriend and block people at any time in the app. To delete your whole account and
        everything with it, reply to any {APP_NAME} email asking us to; we&apos;ll do it within 30 days and confirm by email.
      </p>

      <H>Age</H>
      <p>{APP_NAME} is for people aged 13 and over.</p>

      <H>Changes</H>
      <p>
        If we change how we use your information, we&apos;ll update this page and its date, and tell you in the app for anything important.
      </p>
    </LegalPage>
  );
}
