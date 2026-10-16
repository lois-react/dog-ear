# Security tests

Scripts from the pre-launch security pass (impersonation / access control,
server-side limits & validation, and external / injection). They run **only
against a local test stack** — `http://localhost:3000` and a local Supabase at
`http://127.0.0.1:54321` — never against production.

## Running again before a launch

1. Start the app locally against a local Supabase (`supabase start`).
2. Create throwaway test accounts and put their logins in `.env.security` at the
   repo root (gitignored). Keys expected: `SEC_SUPABASE_URL`, `SEC_ANON_KEY`,
   `SEC_PUBLISHABLE_KEY`, `SEC_APP_URL`, `SEC_PASSWORD`, and per-account emails
   (e.g. `SEC_IMPA_EMAIL`).
3. `scripts/env.sh` loads those and fetches fresh tokens at run time, so **no
   tokens or passwords are ever committed**.
4. Run the scripts in `scripts/` and the Playwright checks (`*.mjs`) from a
   folder that has Playwright installed.

## What the last pass found (2026-10)

All three areas passed except one issue, now fixed:

- **Open redirect** via the post-login `?next=` parameter (`/\evil.example.com`
  escaped the old check). Fixed with `safeNext()` in `src/lib/profile.ts`, used
  both when storing `next` (sign-in) and before navigating (profile provider).
  `scripts/redirect_check.mjs` proves it: the attack now stays on-site, normal
  paths still work.
- **Hardening:** `reading_places` and `dog_ears` were missing the `revoke … from
  anon` that every other table has (no data was exposed — RLS already blocked
  it). Fixed in `supabase/migrations/20261103000001_harden_anon.sql`.

No cross-user access, privilege escalation, spoiler-rule leak, stored XSS, SSRF,
or missing server-side limit was found.
