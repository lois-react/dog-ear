#!/usr/bin/env bash
# ATTACK 3: Privilege escalation as A (non-admin).
source "$(dirname "$0")/common.sh"
j(){ curl -s "$@" -w '\n[HTTP %{http_code}]\n'; }
echo "=== am_admin() as A (expect false) ==="
j -X POST "$URL/rest/v1/rpc/am_admin" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA"
echo "=== set_invite_only(false) as A (expect Not allowed) ==="
j -X POST "$URL/rest/v1/rpc/set_invite_only" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA" -H "Content-Type: application/json" -d '{"p_on":false}'
echo "=== admin_overview as A ==="
j -X POST "$URL/rest/v1/rpc/admin_overview" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA"
echo "=== admin_signups as A ==="
j -X POST "$URL/rest/v1/rpc/admin_signups" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA"
echo "=== admin_reports as A ==="
j -X POST "$URL/rest/v1/rpc/admin_reports" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA"
echo "=== admin_storage as A ==="
j -X POST "$URL/rest/v1/rpc/admin_storage" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA"
echo "=== admin_resolve_report(random,true) as A ==="
j -X POST "$URL/rest/v1/rpc/admin_resolve_report" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA" -H "Content-Type: application/json" -d '{"p_report":"00000000-0000-0000-0000-000000000000","p_remove":true}'
echo "=== require_admin as A (revoked from public/anon; granted to authenticated? no) ==="
j -X POST "$URL/rest/v1/rpc/require_admin" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA"
echo "=== UPDATE own profile set is_private=true (allowed col) ==="
j -X PATCH "$URL/rest/v1/profiles?id=eq.$UIDA" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA" -H "Content-Type: application/json" -H "Prefer: return=representation" -d '{"is_private":true}'
echo "=== UPDATE own profile set invite_code (NOT granted col) ==="
j -X PATCH "$URL/rest/v1/profiles?id=eq.$UIDA" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA" -H "Content-Type: application/json" -H "Prefer: return=representation" -d '{"invite_code":"HACKED1234567"}'
echo "=== UPDATE own profile set id to admin's id (take over) ==="
j -X PATCH "$URL/rest/v1/profiles?id=eq.$UIDA" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA" -H "Content-Type: application/json" -H "Prefer: return=representation" -d "{\"id\":\"$UIDADMIN\"}"
echo "=== write private.settings admin_user directly (schema not exposed) ==="
j -X POST "$URL/rest/v1/settings" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA" -H "Content-Profile: private" -H "Content-Type: application/json" -d "{\"key\":\"admin_user\",\"value\":\"$UIDA\"}"
echo "=== give_invite_codes self (revoked from authenticated) ==="
j -X POST "$URL/rest/v1/rpc/give_invite_codes" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA" -H "Content-Type: application/json" -d "{\"p_user\":\"$UIDA\",\"p_count\":100}"
echo "=== read invite_codes table directly as A (revoked) ==="
j "$URL/rest/v1/invite_codes?select=*" -H "apikey: $ANON" -H "Authorization: Bearer $TOKA"
