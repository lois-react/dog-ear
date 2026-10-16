#!/usr/bin/env bash
# ATTACK 5: password-reset / recovery token reuse.
source "$(dirname "$0")/common.sh"
TOKEN=e331e4b7bf2ae374500b6aa14a1af9a658dd51ee1370acf399843008
echo "=== FIRST use of recovery verify link ==="
curl -s -D - -o /dev/null "$URL/auth/v1/verify?token=$TOKEN&type=recovery&redirect_to=http://localhost:3000" -H "apikey: $ANON" | grep -iE '^HTTP|^location'
echo "=== SECOND use (reuse) of the SAME token ==="
curl -s -D - -o /dev/null "$URL/auth/v1/verify?token=$TOKEN&type=recovery&redirect_to=http://localhost:3000" -H "apikey: $ANON" | grep -iE '^HTTP|^location'
