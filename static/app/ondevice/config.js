// 온디바이스 AI 설정값. 주소·이름·크기처럼 "값"만 모아 둔다. 로직은 없다.

// 서버가 주는 모델 이름표 { file, version, size_bytes, sha256 }. app.py 의 /api/model/manifest (= model/manifest.json)
export const MANIFEST_URL = '/api/model/manifest';

// 모델 파일을 받을 주소 후보. 앞에서부터 차례로 시도한다. {file} 에 manifest 의 file 이 들어간다.
// 1순위는 우리 서버라서 HuggingFace 가 막힌 곳(중국)에서도 받을 수 있다.
export const MODEL_SOURCES = [
  '/model/{file}',
];

// Cache Storage 이름. 저장 방식을 바꾸면 v2 로 올려서 옛 캐시와 안 섞이게 한다.
export const MODEL_CACHE_NAME = 'voquiz-model-v1';

// localStorage 키: "모델 받아 둠" 표시. 배너·배지·설정 화면이 이걸 본다.
export const READY_FLAG_KEY = 'voquiz_ondevice_ready';

// 화면에 보여 줄 대략적인 크기 (정확한 값은 manifest 의 size_bytes)
export const MODEL_SIZE_LABEL = '약 3GB';

// 받은 모델 파일의 sha256 을 manifest 와 비교할지 (hashCheck.js). 3GB 면 수십 초 걸린다.
export const VERIFY_MODEL_HASH = true;

// LiteRT-LM (Gemma 4 를 브라우저에서 돌리는 라이브러리). tools/vendor/fetch_vendor.sh 로 받아 둔 파일
export const LITERT_MODULE_URL = '/vendor/litert-lm/litertlm.mjs';
export const LITERT_WASM_DIR = '/vendor/litert-lm/wasm/';

// OCR 라이브러리 위치 (ocr.js)
export const PDFJS_URL = '/vendor/pdfjs/pdf.min.mjs';
export const PDFJS_WORKER_URL = '/vendor/pdfjs/pdf.worker.min.mjs';
export const PDFJS_CMAP_URL = '/vendor/pdfjs/cmaps/';
export const PDFJS_FONT_URL = '/vendor/pdfjs/standard_fonts/';
export const TESSERACT_URL = '/vendor/tesseract/tesseract.min.js';
export const TESSERACT_WORKER_URL = '/vendor/tesseract/worker.min.js';
export const TESSERACT_CORE_DIR = '/vendor/tesseract/core';
export const TESSDATA_DIR = '/vendor/tessdata';

// PDF 한 쪽에 글자 층이 이 글자 수보다 적으면 "스캔본"으로 보고 OCR 로 읽는다
export const MIN_TEXT_LAYER_CHARS = 20;
// OCR 할 때 PDF 를 그림으로 그리는 배율 (클수록 정확하지만 느리고 메모리를 더 씀)
export const OCR_RENDER_SCALE = 2;

// 한 쪽에서 뽑을 단어 수 상한 (프롬프트 튜닝 때 조절)
export const MAX_WORDS_PER_PAGE = 40;
