# Dog-ear

A social reading app: track your books, save quotes and notes in the margins, and read with friends without spoilers.

- **Design:** `design/prototype.html` is the source of truth for look, feel and behaviour.
- **Project brief and rules:** `CLAUDE.md`.
- **Stack:** Next.js (App Router) + TypeScript + Tailwind CSS, Supabase (sign-in, Postgres, storage), hosted on Vercel.

## One-time setup for the live app

### 1. Supabase database

In the Supabase dashboard, open **SQL Editor**, then **New query**. Paste in every file from `supabase/migrations/`, oldest first, and press **Run** for each one.

For an existing project, `supabase/live-setup/` has the same steps joined per phase. Run them in order: `phase-2.sql`, `phases-3-to-6.sql`, `phase-7.sql`, `phase-8.sql`, `phase-9.sql`, `phase-10.sql`. Supabase may warn about "destructive operations": these files replace old rules and functions with new ones and don't remove your data.

### Push notifications (free)

1. Vercel > Project > Settings > Environment Variables: add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `PUSH_SECRET` (make a pair with `npx web-push generate-vapid-keys`; `PUSH_SECRET` is any long random string). Redeploy.
2. Supabase > SQL Editor, with your app's address and the same `PUSH_SECRET`:

```sql
insert into private.settings (key, value) values
  ('push_url', 'https://YOUR-APP.vercel.app/api/push'),
  ('push_secret', 'YOUR_PUSH_SECRET')
on conflict (key) do update set value = excluded.value;
```

3. In the app: You tab > Notifications. On iPhone, add Dog-ear to the Home Screen first (iOS 16.4 or later).


This creates the tables, the security rules (Row Level Security) and the storage spaces for profile photos and book cover photos.

### 2. Supabase sign-in settings

Go to **Authentication**, then:

- **URL Configuration**
  - **Site URL:** your live address, for example `https://dog-ear.vercel.app`.
  - **Redirect URLs:** add `https://dog-ear.vercel.app/auth/callback`, using your real address, and `http://localhost:3000/auth/callback`.
- **Emails → SMTP Settings:** Supabase's built-in email only reaches members of your Supabase team, so friends need a custom sender for sign-in links and password resets. The free option is a Gmail account just for the app, with 2-Step Verification and an app password. Use host `smtp.gmail.com`, port `465`, the Gmail address as username and sender, and the app password. Then raise **Rate Limits → emails per hour** (for example to 30).
- **Emails → Templates** (only editable once custom SMTP is on): paste in the Dog-ear designs from `supabase/templates/`:
  - **Magic Link**, subject `Your Dog-ear sign-in link`: `magic_link.html`
  - **Confirm signup**, subject `Welcome to Dog-ear`: `confirmation.html`
  - **Reset Password**, subject `Reset your Dog-ear password`: `recovery.html`
- **Sign In / Providers → Email:** turn **Confirm email** off. People can then create an account with email and password and start straight away, with no email needed (Supabase's free email service only sends a few per hour).
- **Sign In / Providers → Google:** optional; see "Google sign-in" below.

### 3. Vercel

1. Import the GitHub repo `lois-react/dog-ear`.
2. Under **Environment Variables**, add these two. Both are listed in `.env.example`.
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. Click **Deploy**.

### Google sign-in (optional)

1. In Google Cloud Console, create an **OAuth client ID** of type "Web application".
2. Set its **Authorised redirect URI** to `https://<your-project>.supabase.co/auth/v1/callback`.
3. Paste the client ID and secret into Supabase under **Authentication → Providers → Google**.

Until then, the Google button says it isn't switched on yet, and email sign-in works on its own.

## Running it on a computer (for developers)

```bash
npm install
cp .env.example .env          # then fill in the two values
npm run dev                   # http://localhost:3000
```

To run a private local copy of Supabase, which needs Docker:

```bash
npx supabase start            # applies supabase/migrations automatically
```

Then point `.env` at the URL and publishable key it prints. Emails sent by the local copy show up at http://127.0.0.1:54324.

Checks to run before pushing:

```bash
npx tsc --noEmit && npm run lint && npm run build
```

## Where things live

| Path | What it is |
| --- | --- |
| `src/app/signin` | Sign in / sign up (email and password, emailed link, or Google) |
| `src/app/auth/callback` | Where the email link and Google land; saves the session |
| `src/app/(signed-in)/welcome` | First-time step: name and username |
| `src/app/(signed-in)/reset-password` | Set a new password (from Forgot password, or You > Change password) |
| `src/app/(signed-in)/(tabs)` | Home, Discover, Shelf and You, with the tab bar |
| `src/components` | Shared pieces: top bar, tab bar, covers, avatars, sheets, icons |
| `src/lib/theme.ts` | Light / dark / Match phone |
| `src/proxy.ts` | Sends signed-out visitors to sign-in |
| `src/app/globals.css` | Colour tokens copied from the prototype |
| `src/lib/books.ts` | Book search (Open Library first, Google Books as backup) and genres |
| `src/components/shelf-provider.tsx` | Your shelf, shared by every screen |
| `src/app/(signed-in)/(tabs)/book/[id]` | A book's page |
| `src/app/(signed-in)/(tabs)/shelf/[status]` | One shelf pocket opened up |
| `supabase/migrations` | Database tables and security rules |
| `supabase/templates` | Sign-in email designs |
