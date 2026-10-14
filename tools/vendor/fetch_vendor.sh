#!/usr/bin/env bash
# 브라우저가 쓰는 외부 라이브러리를 static/vendor/ 에 받아 둔다.
# CDN(jsdelivr)이 막히는 곳(중국 등)에서도 우리 서버에서 바로 주려고 하는 거다.
#
# 사용법:  ./tools/vendor/fetch_vendor.sh        (이미 받은 파일은 건너뜀)
#          FORCE=1 ./tools/vendor/fetch_vendor.sh (전부 다시 받음)
#
# 받는 것
#   litert-lm/  : Gemma 4 를 브라우저에서 돌리는 엔진 (JS + WASM, 약 110MB)
#   pdfjs/      : PDF 를 열고 글자 층(text layer)을 읽는 라이브러리
#   tesseract/  : 그림 속 글자를 읽는 OCR 라이브러리 (JS + WASM)
#   tessdata/   : OCR 언어 데이터 (영어, 한국어)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
V="$ROOT/static/vendor"
CDN="https://cdn.jsdelivr.net/npm"

LITERT_VER="0.18.0"
WASM_UTILS_VER="2.5.3"
PDFJS_VER="4.10.38"
TESS_VER="5.1.1"
TESS_CORE_VER="5.1.1"
TESSDATA_VER="4.0.0_best_int"

get() { # get <url> <저장 경로>
  local url="$1" out="$2"
  if [ -s "$out" ] && [ -z "${FORCE:-}" ]; then return; fi
  mkdir -p "$(dirname "$out")"
  echo "↓ $url"
  curl -fsSL --retry 3 -o "$out.part" "$url"
  mv "$out.part" "$out"
}

# ---- LiteRT-LM (Gemma 4 엔진) ----
# jsdelivr 의 +esm 번들은 wasm-utils 를 "/npm/..." 주소로 import 한다 → 같은 폴더 파일로 바꿔 준다
get "$CDN/@litertjs/wasm-utils@$WASM_UTILS_VER/+esm" "$V/litert-lm/wasm-utils.mjs"
get "$CDN/@litert-lm/core@$LITERT_VER/+esm" "$V/litert-lm/litertlm.raw.mjs"
sed -E 's#"/npm/@litertjs/wasm-utils@[^"]*"#"./wasm-utils.mjs"#g' "$V/litert-lm/litertlm.raw.mjs" > "$V/litert-lm/litertlm.mjs"
rm -f "$V/litert-lm/litertlm.raw.mjs"
# 브라우저 기능(relaxed SIMD, JSPI)에 따라 4개 중 하나를 고르므로 전부 받는다
for n in litertlm_wasm_internal litertlm_wasm_compat_internal litertlm_wasm_asyncify_internal litertlm_wasm_compat_asyncify_internal; do
  get "$CDN/@litert-lm/core@$LITERT_VER/wasm/$n.js"   "$V/litert-lm/wasm/$n.js"
  get "$CDN/@litert-lm/core@$LITERT_VER/wasm/$n.wasm" "$V/litert-lm/wasm/$n.wasm"
done
get "$CDN/@litert-lm/core@$LITERT_VER/LICENSE" "$V/litert-lm/LICENSE" || true

# ---- PDF.js ----
get "$CDN/pdfjs-dist@$PDFJS_VER/build/pdf.min.mjs"        "$V/pdfjs/pdf.min.mjs"
get "$CDN/pdfjs-dist@$PDFJS_VER/build/pdf.worker.min.mjs" "$V/pdfjs/pdf.worker.min.mjs"
get "$CDN/pdfjs-dist@$PDFJS_VER/LICENSE"                  "$V/pdfjs/LICENSE"
# 한중일 글꼴이 들어간 PDF 에서 글자를 제대로 꺼내려면 cmaps / standard_fonts 가 필요하다
curl -fsSL --retry 3 "https://data.jsdelivr.com/v1/package/npm/pdfjs-dist@$PDFJS_VER/flat" \
  | python3 -c 'import sys,json; [print(f["name"]) for f in json.load(sys.stdin)["files"] if f["name"].startswith(("/cmaps/","/standard_fonts/"))]' \
  | while read -r name; do get "$CDN/pdfjs-dist@$PDFJS_VER$name" "$V/pdfjs$name"; done

# ---- Tesseract.js (OCR) ----
get "$CDN/tesseract.js@$TESS_VER/dist/tesseract.min.js" "$V/tesseract/tesseract.min.js"
get "$CDN/tesseract.js@$TESS_VER/dist/worker.min.js"    "$V/tesseract/worker.min.js"
get "$CDN/tesseract.js@$TESS_VER/LICENSE.md"            "$V/tesseract/LICENSE.md"
# corePath 를 폴더로 주면 브라우저가 SIMD 되는지 보고 둘 중 하나를 고른다 (LSTM 엔진만 씀)
get "$CDN/tesseract.js-core@$TESS_CORE_VER/tesseract-core-simd-lstm.wasm.js" "$V/tesseract/core/tesseract-core-simd-lstm.wasm.js"
get "$CDN/tesseract.js-core@$TESS_CORE_VER/tesseract-core-lstm.wasm.js"      "$V/tesseract/core/tesseract-core-lstm.wasm.js"

# ---- OCR 언어 데이터 ----
get "$CDN/@tesseract.js-data/eng/$TESSDATA_VER/eng.traineddata.gz" "$V/tessdata/eng.traineddata.gz"
get "$CDN/@tesseract.js-data/kor/$TESSDATA_VER/kor.traineddata.gz" "$V/tessdata/kor.traineddata.gz"

echo "✅ vendor 준비 끝: $V"
du -sh "$V"/* 2>/dev/null || true
