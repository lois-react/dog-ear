#!/usr/bin/env bash
# Auth + test data setup. Writes env.sh consumed by the other scripts.
set -euo pipefail
set -a; source /home/user/dog-ear/.env.security; set +a
U="$SEC_SUPABASE_URL"; ANON="$SEC_ANON_KEY"
tok(){ curl -s "$U/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$SEC_PASSWORD\"}"; }
TA=$(tok sec-lim-a@test.dev); TB=$(tok sec-lim-b@test.dev)
jq(){ python3 -c "import sys,json;print(json.load(sys.stdin)$1)"; }
ATOK=$(echo "$TA"|jq '["access_token"]'); BTOK=$(echo "$TB"|jq '["access_token"]')
AID=$(echo "$TA"|jq '["user"]["id"]'); BID=$(echo "$TB"|jq '["user"]["id"]')
TADM=$(tok "$SEC_ADMIN_EMAIL" 2>/dev/null; true)  # note admin uses its own pw below
TADM=$(curl -s "$U/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' -d "{\"email\":\"$SEC_ADMIN_EMAIL\",\"password\":\"$SEC_ADMIN_PASSWORD\"}"|jq '.get("access_token","")')
mkbook(){ curl -s -X POST "$U/rest/v1/books" -H "apikey: $ANON" -H "Authorization: Bearer $ATOK" -H 'Content-Type: application/json' -H 'Prefer: return=representation' -d "{\"source\":\"manual\",\"title\":\"$1\",\"author\":\"T\",\"pages\":300,\"created_by\":\"$AID\"}"|python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["id"])'; }
BOOK=$(mkbook SecTestBook); EB1=$(mkbook EB1); EB2=$(mkbook EB2); EB3=$(mkbook EB3); EB4=$(mkbook EB4); EB5=$(mkbook EB5)
cat > env.sh <<E2
export U=$U ANON="$ANON" ATOK=$ATOK BTOK=$BTOK AID=$AID BID=$BID TADM=$TADM
export BOOK=$BOOK EB1=$EB1 EB2=$EB2 EB3=$EB3 EB4=$EB4 EB5=$EB5
E2
echo "setup done. BOOK=$BOOK"
