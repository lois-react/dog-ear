# Pagecove (formerly Dog-ear)

A social reading web app. Readers track their books, save quotes and notes in the margins, and read alongside friends **without spoilers**: a friend's note on page 198 stays locked until you reach page 198.

The founder is Lois. She is not a developer, so explain decisions in plain language, keep her informed about anything that costs money, and ask before adding paid services.

## Name and logo

The app is called **Pagecove** (written "pagecove" in the logo). The name lives in one place, `src/config/app.ts`; use it from there, never type it out. `public/sw.js`, `public/offline.html` and the Supabase email templates spell it out because they can't import it. The logo is the **dog-eared p**: a bold p whose bowl is a page with its top corner folded down (Lois's choice, in the app's own black, cream and a warm beige fold `#C9B48C`). Logo files are in `public/brand/` (wordmark, black app icon and its sizes, made from the same shapes as `LogoMark`); the `Logo` and `LogoMark` components draw them in the current text colour so they work in dark mode. The GitHub repo, the Supabase project and the web address keep the old dog-ear name, and saved data on phones keeps its `dogear-` keys so nobody loses their settings or ebook files.

## The design is already decided

`design/prototype.html` is a working, single-file prototype of the whole app. **It is the source of truth for look, feel, copy and behaviour.** Open it in a browser and match it. When building any screen, read the matching part of the prototype first and reproduce it faithfully. Do not invent a new visual style.

Key design rules from the prototype:
- Font: Poppins (bold for headings, regular for body). No other fonts.
- Colours: beige `#EFE9DF` background, cream `#FFFDF9` cards, ink `#111111`, muted `#6E675C`, soft `#E6DED0`, highlight `#E4D7BE`. Full dark mode exists (see the CSS variables in the prototype) plus an Appearance setting: Match phone, Light, Dark.
- Real book covers everywhere. Never draw or illustrate covers or people. If a book has no cover, use the plain typographic fallback from the prototype.
- Rounded layered cards with soft shadows and a faint hairline border. Floating black pill tab bar.
- Icons are simple line or solid SVGs. No emojis anywhere in the UI.
- Mobile first. It must feel like a native app on a phone (safe areas, no sideways scrolling, big tap targets).

## Tech stack

- **Next.js (App Router) + TypeScript + Tailwind CSS.** Port the prototype's CSS variables into Tailwind theme tokens.
- **Supabase** for sign-in (email magic link and Google), Postgres database, and file storage (voice notes, cover photos). Use Row Level Security on every table.
- **Book data:** Open Library search and Covers API first, Google Books API as a fallback when Open Library has no match or no cover. Users can always add a book manually with a photo of the cover (important for Nigerian titles that these catalogues miss).
- **Hosting:** Vercel or Cloudflare Pages, free tier to start. Note: Vercel's free tier is for non-commercial use.
- **Make it a PWA** so people can add it to their home screen.
- Keep everything on free tiers until Lois says otherwise.

## Data model (starting point, refine as needed)

- `profiles`: id, name, username, avatar, yearly_goal, theme
- `books`: id, source (openlibrary / google / manual), source_id, title, author, pages, cover_url, genre
- `user_books`: user_id, book_id, status (reading / want / read / dnf), current_page, rating (half stars, 0.5 to 5), finished_at
- `book_tropes`: book_id, trope, added_by
- `vibes`: user_id, book_id, swoon, spice, laughs, tears (each 0 to 5)
- `notes`: id, user_id, book_id, page, kind (quote / thought / voice), quote, text, audio_path, duration, created_at
- `likes`, `replies` (on notes)
- `friendships`: user_id, friend_id, status (pending / accepted)
- `sessions`: user_id, book_id, minutes, pages, started_at
- `activity`: for the bell (replies, likes, friend finished or started a book)

## The spoiler rule (most important feature)

A note by someone else is **locked** for a viewer when: the viewer's status for that book is not `read` AND the note's page is greater than the viewer's current page.

Enforce this **on the server** (a Postgres view or RLS policy / RPC), so locked notes return only the author, page and kind, never the quote, text or audio. The app then shows the blurred card with "Reach p. X to read". Never send locked content to the browser and blur it there.

When the user's page moves past a locked note (via the page slider, the Update page sheet, or ending a reading session), show the unlock animation and toast exactly like the prototype.

## Build order

Build in phases. Finish and test each phase before starting the next, and show Lois what changed at the end of each one. Push to GitHub (`lois-react/dog-ear`) after each phase.

1. **Foundation** (done): project setup, theme tokens, fonts, light and dark mode, tab bar, top bar (avatar + greeting left, bell right; the search button only on Discover, at Lois's request), sign in / sign up, profile.
2. **Books and shelf** (done): search (Open Library + Google Books fallback), manual add with cover photo, book page with immersive cover header, statuses including DNF, Update page sheet with +5/+10/+25/+50, Shelf with genre chips and frosted pockets. Better coverage of Nigerian titles is still to revisit.
3. **Notes and friends** (done): add quote / thought / voice note, notes list on book page with the "You're on p. X" marker, the spoiler rule, friends (invite by link and username), friends' notes swipe deck on Home, likes, replies, Read together invites.
4. **Habits and stats** (done): reading session timer with rain / fireplace / silence sounds, streak, yearly goal ring, last-7-days stats, 12-week reading calendar, You tab, Appearance setting.
5. **Discovery and taste** (done): half-star ratings, vibe check (swoon, spice, laughs, tears), finish-a-book sheet, tropes, Discover tab with moods, tropes and "Your friends loved".
6. **Sharing and extras** (done): 9:16 quote cards and reading recap images for Instagram stories, activity bell. (Scan a quote from a photo was built, then removed at Lois's request.) Your own notes can be deleted from the ••• menu.
7. **Before launch: trust and safety** (done)
   - **Spoiler-safe replies:** a reply is locked for a viewer until they reach the page the replier was on when they wrote it. Enforced on the server, like notes.
   - **Track by percent as well as pages** (Kindle and ebooks). The spoiler rule must work with both: a note's position is compared as a share of the book.
   - **Privacy and safety:** private profile option, hide a specific book from friends, block a user, report a note or reply.
   - **Import from Goodreads and StoryGraph:** upload either app's CSV export to bring in books, statuses, ratings and dates read.
8. **Before launch: first-run setup** (done)
   - New people pick 3 favourite books, favourite tropes, and what they like to read (for example authors from particular places, genres). Discover uses these from day one.
   - **Spotlight by preference:** Discover's spotlight follows each person's own choices. If someone picks African authors, they get an African authors spotlight; if they pick something else, they get that. Never force one focus on everyone.
   - **"Can't decide?":** picks your next read at random from your Up next pile, with a fun reveal.
9. **Reading together** (done)
   - **Buddy reads with a schedule:** start one with friends, pick a start date, and the book is split into weekly checkpoints with reminders.
   - **Book clubs:** private groups of up to 50 people (raised from 10 at Lois's request), joined by a friend's invite or a shareable club link, with spoiler-safe discussion per chapter (by chapter or newest first; long posts fold).
   - **Push notifications:** replies, likes, buddy read reminders, a friend finished a book. Works on iPhone (iOS 16.4+) and Android once Dog-ear is added to the home screen. Free (standard web push).
10. **Show it off** (done)
    - **Shareable shelf link:** a public page per person (for example `/@lois`) with their shelf, current reads and favourite quotes, for their bio. Private profiles show nothing.
    - **Monthly reading challenges** (for example "Read an author from somewhere new this month"), suggested from each person's own preferences, with a badge they can share as a 9:16 image.

11. **Read your own books** (done): upload DRM-free EPUB or PDF files and read them in Dog-ear (epub.js and pdf.js, both free). Files stay on the phone that added them (IndexedDB, Lois's choice "option A"); your place, quotes and notes sync as usual, and your place on the server only moves forward. Highlight text to save a quote. Since Lois's go-ahead, up to **3 books per person** (25 MB each) are also saved privately to their account (Supabase storage bucket `ebooks`, table `ebook_files`, database step `ebook-files.sql`) so they open on any device; the database enforces the 3-book limit and a safety stop at 900 MB of all stored files, after which new books stay on the device only, so the free plan is never exceeded. Admin shows a storage meter. **PDFs** have pdf.js's invisible text layer over each page, so words can be selected for Highlight, Underline, Note, Voice, Card and Define like EPUBs; a PDF note's place is stored in `cfi` as `pdf:<page>:<first character>:<length>` and drawn exactly under those words. Uploading a file whose title and author match a book already on your shelf adds it to that book (no duplicate).

Screens use the extra room on tablets and computers (wider pages, more books per row, two-page spread in the reader); phones are unchanged.

12. **Ready to launch: signing up** (done, except Apple sign-in, which waits until Lois agrees to the paid Apple Developer account)
    - **Show-password toggle and clear password rules** on sign-up and reset (at least 8 characters, shown as you type).
    - **Sign in with Google and Apple** alongside email. Google is free. Apple needs a paid Apple Developer account (US$99 a year): ask Lois before setting it up; build Google first.
    - **Invite-only beta:** each person gets a few invite codes (for example 5) to share; sign-up needs a valid code while the beta is on. Enforced on the server (the database refuses sign-ups without a code), with an on/off switch only Lois can see in Settings.
    - **Terms of Service and Privacy Policy** pages, linked from sign-up ("By signing up you agree…") and from Settings. Plain-language drafts for Lois to review; not legal advice.
13. **Ready to launch: first impressions** (done; sign-ups are counted on the admin page, as Vercel custom events need a paid plan)
    - **Link previews:** Open Graph and Twitter card tags, with a designed 1200x630 preview image (beige, real book covers, headline "Read with friends, without spoilers.") so links look good on WhatsApp, X and Instagram. Public shelf pages (/@username) and club invite links get their own previews.
    - **Guest preview:** a "Look around first" option on the sign-in page that opens a read-only demo like the prototype: sample books with real covers, sample notes and the spoiler lock. Nothing is saved; it ends with a sign-up prompt.
    - **Vercel Web Analytics** (free on the Hobby plan, within its monthly limit) to see visits, plus a "signed up" event so Lois can count sign-ups.

14. **Reader upgrade: make reading feel like a real book** (Lois's plan, built one phase at a time, stopping after each for her to test on iPad)
    - Phase 0 (done): renamed to Pagecove, with the new logo and icons. The app now lives at getpagecove.vercel.app (dog-ear-blond.vercel.app still works).
    - Phase 1 (done): page turning by Curl (paper folds with your finger or Apple Pencil, drawn over two copies of the book so it follows the finger), Slide or Scroll; an Aa panel with Original, Paper, Sepia and Night themes, five book fonts, text size, line spacing and margins (saved on the device); two pages side by side on a sideways iPad; contents, search inside the book, and pages left in the chapter. Your exact place (EPUB CFI) syncs to `reading_places` so another device opens at the same spot. Home has a Continue reading card.
    - Phase 2 (done): select text for Highlight, Underline, Note, Voice, Card, Define. Highlight colours are tabs (pink swoon, yellow funny, blue sad, green quotable, purple plot twist). Notes made in the reader are `notes` rows with `cfi`, `tab`, `mark`, `ink` and `shared` (private by default; shared ones use the same spoiler rule; ink is always private). Margin notes in your handwriting (profiles.handwriting, picked in Settings), friends' notes in the margin as their initial once unlocked, Apple Pencil pen mode (pressure, colours, eraser, undo, pinned to the nearest words; shown as a margin sketch if the layout changed), All my notes with tab filters and Markdown export.
    - Avatars: the Dog-ear dog characters were replaced by your initial on a colour circle (avatar_url "dog:<n>" now picks a colour).
    - Phase 3 (done): tap a page's top corner to dog-ear it (private bookmarks in `dog_ears`, listed under Contents > Dog-ears); an optional soft page-turn sound made on the phone (Aa > Page-turn sound, off by default); a quiet reading timer that logs a session for time spent with the book open and in use, shown as minutes today and a gentle streak; a 9:16 tab map image of the book's edge with your coloured tabs (All my notes > Tab map). Quote cards and Define came with Phase 2.

15. **Demo account** (done): Admin > Demo account makes "Lulu", a full account for screenshots and showing people around (real books looked up on the admin's phone, four friends, locked and open notes, a club, a buddy read, a streak, a busy bell). Demo logins carry `demo: true` in their app metadata; remove them from the same card. Database step: `supabase/live-setup/demo-account.sql`.
16. **Small additions** (done): clubs and buddy reads each have one spoiler-safe conversation that everyone can view as **Chat** or **By chapter** (`components/conversation.tsx`; buddy reads use `buddy_messages` read through `buddy_chat()`, clubs use `club_posts`; database steps `buddy-chat.sql` then `conversations.sql`); book clubs have roles (owner = starter; admins change the book, rename, manage members; moderators pin posts, post announcements, remove posts; moderators can also remove members; only the owner changes or removes admins), pinned announcements open to everyone, likes and spoiler-safe comments on club posts (`club_post_likes`, `club_post_replies` read through `club_post_comments()`), and a ••• menu per post to edit, pin or delete (`club-roles.sql`); buddy read messages have likes and spoiler-safe comments too (`buddy_message_likes`, `buddy_message_replies` via `buddy_message_comments()`); the bell and phone notifications cover club likes, comments and announcements and buddy read likes, comments and new messages (one per unread conversation) (`together-social.sql`); search and Discover prefer the English edition's cover; the tab bar slides away while you scroll down; Can't decide? always shows on Shelf; saved lines on You have the ••• menu to delete.

Looking people up by their @handle works (Lois checked). **Sending ebook files to each other in chats was dropped** at Lois's choice: it would make Pagecove a way to pass around copyrighted books, and would fill the free storage. Don't build it unless she asks again.

17. **Calendar, challenges and nudges** (done): the You > Goals calendar is a month of book covers (`reading-month.tsx`; each reading day shows the book read longest, tap for the day). Challenges are colour badges that fill as you read and suggest a book from your shelf that would count. **Reading nudges from Pagecove** (`app-nudges.sql`): pg_cron at 17:00 UTC picks one short note per person from their own reading (streak ends tonight, a friend's note just ahead (who and how far only), few pages left, month recap on the 1st, a year ago today, a friend started your Up next, ahead of goal, a book put down) at most once a day and 3 a week, never the same one twice in 30 days; shown in the bell with the Pagecove mark and pushed; off switch in Settings; Admin > Reading nudges > Send me one now.

18. **Wrapped** (done): `/wrapped/2026` (year) or `/wrapped/2026-q3` (quarter), full-screen story slides worked out on the phone (`lib/wrapped.ts`): books, hours and best streak, biggest month, reading personality (time of day + top genre), vibes and tropes, favourite, records, most loved line (`saved_lines`), reading twin (friend with most of the same books finished), summary with a 9:16 share image (`wrappedCard`). Opened from You > Goals (year so far plus a chip per quarter); Home shows it in December and January and for two weeks after each quarter. Nudge when one is ready: `wrapped-nudge.sql`.
19. **Welcome tour** (done): `/tour`, shown once after first-run setup (localStorage `dogear-tour`, set by setup, cleared at the end), seven short steps with a real spoiler lock to unlock by sliding the page; ends with Add a book / Add friends. Settings > Take the welcome tour replays it.

Everything stays on free tiers. Ask Lois before adding anything that costs money. Every new screen follows the look of `design/prototype.html`.

## Working style

- Small, reviewable steps. Commit to Git after each working step with a clear message.
- After each phase, run the app and check every screen on a phone-sized viewport in light and dark mode.
- Write plain-language summaries for Lois: what was built, how to try it, anything that needs her decision.
- Never put secret keys in the code. Use environment variables and keep `.env` out of Git.
