#!/usr/bin/env bash
# 모델 파일(약 3GB)을 HuggingFace 에서 model/ 폴더로 받고, 다 받으면 sha256 을 확인한다.
# 끊겨도 다시 실행하면 받은 곳부터 이어 받는다 (curl -C -).
#
# 사용법:  ./tools/model/fetch_model.sh
#          nohup ./tools/model/fetch_model.sh > model/download.log 2>&1 &   (창 닫아도 계속 받게)
#
# 다 받으면 make_manifest.py 가 sha256 을 계산해서 아래 EXPECT 와 비교하고, 같으면 model/manifest.json 을 다시 쓴다.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$ROOT/model"
FILE="gemma-4-E4B-it-web.litertlm"
URL="https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm/resolve/main/$FILE"
SIZE=2969059328
EXPECT=3904d826d5dddd25ea173e85204caec09e68ba038116e9b992b69cbdc94f57a0

mkdir -p "$DIR"
cd "$DIR"
for i in $(seq 1 200); do
  have=$(stat -f %z "$FILE" 2>/dev/null || stat -c %s "$FILE" 2>/dev/null || echo 0)
  [ "$have" = "$SIZE" ] && break
  echo "$(date '+%m-%d %H:%M') 시도 $i · 지금 $((have / 1024 / 1024))MB / $((SIZE / 1024 / 1024))MB"
  curl -L --fail -s --retry 5 --retry-all-errors -C - -o "$FILE" "$URL"
  sleep 5
done

have=$(stat -f %z "$FILE" 2>/dev/null || stat -c %s "$FILE" 2>/dev/null || echo 0)
if [ "$have" != "$SIZE" ]; then
  echo "❌ 아직 다 못 받았어 ($have / $SIZE). 이 스크립트를 다시 실행하면 이어 받는다."
  exit 1
fi
echo "✅ 다 받음. sha256 확인 중…"
python3 "$ROOT/tools/model/make_manifest.py" "$DIR/$FILE" --version gemma-4-E4B-it-web-2026-10 --expect "$EXPECT"
