#!/usr/bin/env bash
# Shared config + helpers for the impersonation/access-control security tests.
set -u
source /home/user/dog-ear/.env.security
URL="$SEC_SUPABASE_URL"
ANON="$SEC_ANON_KEY"
D=/tmp/claude-0/-home-user-dog-ear/4725434b-bba7-593a-a604-70c022e4e868/scratchpad/sec/imp
TOKA=$(cat $D/token_IMPA.txt)
TOKB=$(cat $D/token_IMPB.txt)
TOKADMIN=$(cat $D/token_ADMIN.txt)
UIDA=$(cat $D/uid_IMPA.txt)
UIDB=$(cat $D/uid_IMPB.txt)
UIDADMIN=$(cat $D/uid_ADMIN.txt)
# req METHOD PATH TOKEN [DATA] [EXTRA_HEADER...]
# prints "HTTP <status>\n<body>"
req() {
  local method="$1" path="$2" token="$3" data="${4:-}"; shift 4 2>/dev/null || shift $#
  local args=(-s -w $'\n__HTTP__%{http_code}' -X "$method" "$URL$path" -H "apikey: $ANON")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$data" ] && args+=(-H "Content-Type: application/json" -d "$data")
  curl "${args[@]}"
}
