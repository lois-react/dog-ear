#!/usr/bin/env bash
# Toggles invite_only ON via admin, proves signup refusal, reverts OFF.
source ./env.sh
echo "set on:"; curl -s -X POST "$U/rest/v1/rpc/set_invite_only" -H "apikey: $ANON" -H "Authorization: Bearer $TADM" -H 'Content-Type: application/json' -d '{"p_on":true}'; echo
echo "signup no code:"; curl -s -o /tmp/b -w "%{http_code}" -X POST "$U/auth/v1/signup" -H "apikey: $ANON" -H 'Content-Type: application/json' -d "{\"email\":\"sec-$RANDOM@test.dev\",\"password\":\"SecTest-abc12345\"}"; echo "|$(head -c 200 /tmp/b)"
echo "revert off:"; curl -s -X POST "$U/rest/v1/rpc/set_invite_only" -H "apikey: $ANON" -H "Authorization: Bearer $TADM" -H 'Content-Type: application/json' -d '{"p_on":false}'; echo
echo "non-admin toggle (expect Not allowed):"; curl -s -X POST "$U/rest/v1/rpc/set_invite_only" -H "apikey: $ANON" -H "Authorization: Bearer $ATOK" -H 'Content-Type: application/json' -d '{"p_on":true}'; echo
