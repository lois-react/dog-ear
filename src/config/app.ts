/**
 * The app's name and the lines that go with it, in one place. Change the name
 * here and it changes everywhere people see it: page titles, link previews,
 * the home screen, share images, invites and notifications.
 *
 * public/sw.js, public/offline.html and the Supabase email templates can't
 * import this file, so they spell the name out; update them too if it changes.
 *
 * Saved data on people's phones still uses the old "dogear-" prefix on purpose:
 * renaming those keys would forget their theme, cached shelf and ebook files.
 */
export const APP_NAME = "Pagecove";
/** How the logo writes it. */
export const APP_WORDMARK = "pagecove";
export const APP_TAGLINE = "Read with friends, without spoilers.";
export const APP_DESCRIPTION =
  "Track your books, save the lines you love, and read with friends without spoilers: their notes unlock when you reach their page.";
/** For file names of saved images, e.g. pagecove-quote.png. */
export const APP_SLUG = "pagecove";
