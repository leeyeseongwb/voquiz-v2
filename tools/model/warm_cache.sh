#!/usr/bin/env bash
# 모델 조각 파일(/model/parts/…/N.bin)을 한 번씩 요청해서 Cloudflare 캐시를 미리 채운다.
# 그래야 첫 사용자도 한국 서버까지 오지 않고 Cloudflare 캐시에서 받는다.
# (Cloudflare 의 Tiered Cache 를 켜 두면, 여기서 채운 캐시를 다른 나라 거점도 같이 쓴다)
#
# 사용법 (서버에서):  bash tools/model/warm_cache.sh            # 기본 https://voquiz.com
#                     bash tools/model/warm_cache.sh https://voquiz.com 4
# 두 번째 실행 때 전부 HIT 이면 캐시가 잘 된 것.
set -euo pipefail
SITE="${1:-https://voquiz.com}"
PAR="${2:-4}"

M=$(curl -fsS "$SITE/api/model/manifest")
read -r KEY PART SIZE < <(python3 -c 'import json,sys; m=json.loads(sys.argv[1]); print(m.get("parts_key",""), m.get("part_size",0), m["size_bytes"])' "$M")
[ -n "$KEY" ] && [ "$PART" -gt 0 ] || { echo "❌ manifest 에 parts_key/part_size 가 없어요. 서버 코드가 최신인지 확인하세요."; exit 1; }
COUNT=$(( (SIZE + PART - 1) / PART ))
echo "조각 $COUNT 개 · $SITE/model/parts/$KEY/N.bin · 동시 $PAR 개"

seq 0 $((COUNT - 1)) | xargs -P "$PAR" -I{} sh -c '
  st=$(curl -sS -o /dev/null -D - "$0/model/parts/$1/{}.bin" | tr -d "\r" | awk -F": " "tolower(\$1)==\"cf-cache-status\"{print \$2}")
  echo "{} ${st:-?}"
' "$SITE" "$KEY" | sort -n | awk '{c[$2]++; printf "%s ", $0} END {print ""; for (k in c) print k": "c[k]"개"}'
