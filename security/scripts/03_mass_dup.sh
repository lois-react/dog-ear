#!/usr/bin/env bash
source ./env.sh
# needs a note NOTE that A can like; pass as $1
N="${1:?usage: 03_mass_dup.sh <note_id A can open>}"
for i in $(seq 1 20); do curl -s -o /dev/null -w "%{http_code} " -X POST "$U/rest/v1/likes" -H "apikey: $ANON" -H "Authorization: Bearer $ATOK" -H 'Content-Type: application/json' -d "{\"note_id\":\"$N\"}" & done; wait; echo
echo "rows:"; curl -s "$U/rest/v1/likes?note_id=eq.$N&select=user_id" -H "apikey: $ANON" -H "Authorization: Bearer $ATOK"; echo
echo "# direct club_members insert (expect 403):"; curl -s -o /tmp/b -w "%{http_code}" -X POST "$U/rest/v1/club_members" -H "apikey: $ANON" -H "Authorization: Bearer $ATOK" -H 'Content-Type: application/json' -d "{\"club_id\":\"00000000-0000-0000-0000-000000000000\",\"user_id\":\"$AID\",\"joined\":true}"; echo "|$(cat /tmp/b)"
