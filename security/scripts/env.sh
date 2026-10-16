#!/usr/bin/env bash
# Shared setup for the local security re-run scripts. Reads logins from
# ../../.env.security (gitignored) and fetches fresh tokens at run time, so no
# credentials or tokens are ever stored in the repo. Local test stack only.
set -euo pipefail
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
set -a; source "$SELF/../../.env.security"; set +a
export U="${SEC_SUPABASE_URL:?}"
export ANON="${SEC_ANON_KEY:?}"
export PUB="${SEC_PUBLISHABLE_KEY:?}"
tok() { # tok <email> <password> -> access token
  curl -s "$U/auth/v1/token?grant_type=password" -H "apikey: $ANON" \
    -H "Content-Type: application/json" -d "{\"email\":\"$1\",\"password\":\"$2\"}" \
    | python3 -c "import json,sys;print(json.load(sys.stdin).get('access_token',''))"
}
# Example: ATOK=$(tok "$SEC_IMPA_EMAIL" "$SEC_PASSWORD")
