import type { Metadata } from "next";
import { H, LegalPage } from "@/components/legal";

export const metadata: Metadata = { title: "Privacy Policy · Dog-ear" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="Dog-ear is a small, free reading app. This page explains, in plain words, what we keep about you, who can see it, and how to have it removed."
    >
      <H>What we keep</H>
      <ul>
        <li>
          <b>Your account:</b> your email address and password. Passwords are stored scrambled (hashed) by our database provider; we
          can&apos;t read them. If you use Google, we get your name, email and profile photo from Google.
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
        Ebook files you add to read in Dog-ear never leave your phone. Neither do your reading position inside a file or your text size. To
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
      <ul>
        <li>
          <b>Supabase</b> stores the database, voice notes and photos.
        </li>
        <li>
          <b>Vercel</b> hosts the app.
        </li>
        <li>
          <b>Gmail</b> sends sign-in and password emails.
        </li>
        <li>
          <b>Open Library</b> and <b>Google Books</b> receive what you type into book search, to find books and covers.
        </li>
        <li>
          <b>Google</b>, only if you choose Continue with Google.
        </li>
        <li>Your phone&apos;s push service (Apple, Google or your browser&apos;s), only if you turn on notifications.</li>
      </ul>

      <H>Removing your data</H>
      <p>
        You can delete your notes, remove books, unfriend and block people at any time in the app. To delete your whole account and
        everything with it, reply to any Dog-ear email asking us to; we&apos;ll do it within 30 days and confirm by email.
      </p>

      <H>Age</H>
      <p>Dog-ear is for people aged 13 and over.</p>

      <H>Changes</H>
      <p>
        If we change how we use your information, we&apos;ll update this page and its date, and tell you in the app for anything important.
      </p>
    </LegalPage>
  );
}
