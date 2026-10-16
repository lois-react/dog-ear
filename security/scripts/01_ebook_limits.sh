#!/usr/bin/env bash
source ./env.sh; source ./req.sh
echo "# EB1-3 fill 3 slots"; req POST /rest/v1/ebook_files "{\"book_id\":\"$EB1\",\"kind\":\"epub\",\"name\":\"a\",\"size\":1000,\"path\":\"$AID/$EB1.epub\"}" "$ATOK"
req POST /rest/v1/ebook_files "{\"book_id\":\"$EB2\",\"kind\":\"epub\",\"name\":\"b\",\"size\":1000,\"path\":\"$AID/$EB2.epub\"}" "$ATOK"
req POST /rest/v1/ebook_files "{\"book_id\":\"$EB3\",\"kind\":\"epub\",\"name\":\"c\",\"size\":1000,\"path\":\"$AID/$EB3.epub\"}" "$ATOK"
echo "# 4th book (expect ebook_limit)"; req POST /rest/v1/ebook_files "{\"book_id\":\"$EB4\",\"kind\":\"epub\",\"name\":\"d\",\"size\":1000,\"path\":\"$AID/$EB4.epub\"}" "$ATOK"
echo "# other user_id (expect 403 RLS)"; req POST /rest/v1/ebook_files "{\"user_id\":\"$BID\",\"book_id\":\"$EB5\",\"kind\":\"epub\",\"name\":\"e\",\"size\":1000,\"path\":\"$BID/$EB5.epub\"}" "$ATOK"
curl -s -X DELETE "$U/rest/v1/ebook_files?book_id=eq.$EB3" -H "apikey: $ANON" -H "Authorization: Bearer $ATOK" >/dev/null
echo "# bad path format (expect ebook_files_check)"; req POST /rest/v1/ebook_files "{\"book_id\":\"$EB5\",\"kind\":\"epub\",\"name\":\"e\",\"size\":1000,\"path\":\"hackerpath/evil.epub\"}" "$ATOK"
echo "# size>25MB (expect size_check)"; req POST /rest/v1/ebook_files "{\"book_id\":\"$EB5\",\"kind\":\"epub\",\"name\":\"e\",\"size\":26214401,\"path\":\"$AID/$EB5.epub\"}" "$ATOK"
echo "# kind exe (expect kind_check)"; req POST /rest/v1/ebook_files "{\"book_id\":\"$EB5\",\"kind\":\"exe\",\"name\":\"e\",\"size\":1000,\"path\":\"$AID/$EB5.exe\"}" "$ATOK"
