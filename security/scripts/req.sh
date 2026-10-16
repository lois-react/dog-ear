# helper: req METHOD PATH BODY TOKEN  -> "STATUS|body"
req(){ local m="$1" p="$2" b="$3" t="$4"; curl -s -o /tmp/rb.$$ -w "%{http_code}" -X "$m" "$U$p" -H "apikey: $ANON" -H "Authorization: Bearer $t" -H 'Content-Type: application/json' -H 'Prefer: return=representation' ${b:+-d "$b"}; echo "|$(head -c 250 /tmp/rb.$$)"; rm -f /tmp/rb.$$; }
