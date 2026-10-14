#!/usr/bin/env bash
# model/ 폴더의 모델 파일 + manifest.json 을 서버의 모델 폴더로 올린다.
#
# 사용법:  ./tools/model/upload_model.sh <user@host> [서버 모델 폴더]
#   예)    ./tools/model/upload_model.sh root@49.247.139.24 /var/lib/docker/volumes/vocashot_data/_data/model
#
# --partial : 중간에 끊겨도 이어서 올림   --progress : 진행률 표시
# manifest.json 은 모델 파일을 다 올린 '뒤에' 올린다. 그래야 다 안 올라온 새 파일을 브라우저가 받으러 가지 않는다.
set -euo pipefail
HOST="${1:?사용법: $0 <user@host> [서버 모델 폴더]}"
REMOTE_DIR="${2:-/var/lib/docker/volumes/vocashot_data/_data/model}"
SRC="$(cd "$(dirname "$0")/../.." && pwd)/model"

[ -f "$SRC/manifest.json" ] || { echo "❌ $SRC/manifest.json 이 없어. tools/model/make_manifest.py 로 먼저 만들어."; exit 1; }

rsync -av --partial --progress "$SRC"/*.litertlm "$HOST:$REMOTE_DIR/"
rsync -av "$SRC/manifest.json" "$HOST:$REMOTE_DIR/"
echo "✅ 다 올림 → https://<도메인>/api/model/manifest 로 확인"
