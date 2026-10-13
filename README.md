# Dog-ear

A social reading app: track your books, save quotes and notes in the margins, and read with friends without spoilers.

- **Design:** `design/prototype.html` is the source of truth for look, feel and behaviour.
- **Project brief and rules:** `CLAUDE.md`.
- **Stack:** Next.js (App Router) + TypeScript + Tailwind CSS, Supabase (sign-in, Postgres, storage), hosted on Vercel.

## One-time setup for the live app

### 1. Supabase database

In the Supabase dashboard, open **SQL Editor**, then **New query**. Paste in every file from `supabase/migrations/`, oldest first, and press **Run** for each one.

This creates the tables, the security rules (Row Level Security) and the storage space for profile photos.

### 2. Supabase sign-in settings

Go to **Authentication**, then:

- **URL Configuration**
  - **Site URL:** your live address, for example `https://dog-ear.vercel.app`.
  - **Redirect URLs:** add `https://dog-ear.vercel.app/auth/callback`, using your real address, and `http://localhost:3000/auth/callback`.
- **Emails → Templates:** leave these on Supabase's defaults for now. Supabase only lets you edit them once a custom email service (SMTP) is connected, which is a later decision.
  - Until then, the default email holds a sign-in link only. The app asks for links that work in any browser, so the link works even when it opens in a different app or on a different device from the one that asked for it.
  - `supabase/templates/` holds Dog-ear-styled emails ready for when custom SMTP is set up. They add a code people can type in, so iPhone home-screen users can sign in without leaving the app.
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
| `src/app/(signed-in)/(tabs)` | Home, Discover, Shelf and You, with the tab bar |
| `src/components` | Shared pieces: top bar, tab bar, covers, avatars, sheets, icons |
| `src/lib/theme.ts` | Light / dark / Match phone |
| `src/proxy.ts` | Sends signed-out visitors to sign-in |
| `src/app/globals.css` | Colour tokens copied from the prototype |
| `supabase/migrations` | Database tables and security rules |
| `supabase/templates` | Sign-in email designs |
