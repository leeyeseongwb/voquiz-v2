# VoQuiz v2 — 온디바이스 AI 단어 학습 앱

단어장 PDF → 단어 정리 → 시험 만들기 → 채점 → 예문 첨삭 · AI 튜터.
AI 일은 전부 **브라우저 안의 Gemma 4 E4B**(LiteRT-LM, WebGPU)가 한다. 서버는 로그인 · 저장 · PDF 만들기 · 모델 파일 배달만 한다.

계획표 + 읽기 자료: `VoQuiz_v2_21일_완성표.pdf` (프린트용, 이것 하나만 보면 된다) · AI 사용 보고: `docs/AI_사용_보고.md`

## 누가 무엇을 만들었나 (요약)

| 구분 | 파일 | 누가 |
|---|---|---|
| ★ 핵심 로직 | `ondevice/jsonUtil.js` `engine.js` `modelLoader.js` `extractWords.js`(extractWordsFromText · finalizeWords) `generateQuiz.js` `gradeExam.js` `checkSentence.js` | 직접 구현 (21일 계획) |
| v1 에서 가져온 코드 | `checkGPUSupport` · `extractJson` · `buildPrompt` · `CHAT_SYSTEM` (각 파일의 `v1 에서 그대로 가져온 코드` 구역) | v1 (VoQuiz/static/app/ai_grade.js) |
| 연결 · 뼈대 | `ondevice/index.js` `config.js` `runtime.js` `extractWords.js`(extractWordsFromFile) `tutor.js`(v1 이식) | AI 도구(Claude) |
| OCR | `ondevice/ocr.js` | AI 도구(Claude) |
| 모델 지문(해시) 검사 | `ondevice/sha256.js` `hashWorker.js` `hashCheck.js` `tools/model/make_manifest.py` | AI 도구(Claude) |
| 화면 · 서버 · 실험 페이지 | `static/app/index.html` `app.js` `style.css` `eval.html` `eval.js`, `app.py` 등 | AI 도구(Claude) |

자세한 목록과 근거는 `docs/AI_사용_보고.md`.
직접 구현할 곳 찾기: `grep -rn "TODO(핵심)" static`

## 처음 한 번 준비

```bash
cd "/Users/yeseonglee/Desktop/Computer Science/VoQuiz-v2"

# 1) 브라우저 라이브러리 (LiteRT-LM · PDF.js · Tesseract) 를 static/vendor/ 에 받기 (이미 받아 둠)
./tools/vendor/fetch_vendor.sh

# 2) 모델 파일 (약 2.8GB) 을 model/ 폴더에 받기. 끊겨도 다시 실행하면 이어 받고, 다 받으면 sha256 까지 확인한다.
#    진행 상황: cat model/download.log   (마지막 줄이 "✅ ... manifest.json" 이면 끝)
nohup ./tools/model/fetch_model.sh > model/download.log 2>&1 &

# 3) 모델 이름표 model/manifest.json (크기 · sha256) 은 이미 있다. 모델을 바꾸면 다시:
python3 tools/model/make_manifest.py model/<새 모델 파일> --expect <HuggingFace 에 적힌 sha256>
```

## 실행

```bash
DEV_MODE=1 venv/bin/python -m uvicorn app:app --port 8001
```

- 앱: http://127.0.0.1:8001/app/ · 테스트 계정 `test@vocashot.com` / `test1234`
- `DEV_MODE=1` 이면 테스트 계정에 **샘플 단어장 20개**가 들어간다 (단어 추출 전에도 문제·채점 시험 가능).
- 실험 페이지: http://127.0.0.1:8001/app/eval.html
- 시험용 PDF: `samples/wordlist_text.pdf` (글자 층 있음), `samples/wordlist_scan.pdf` (스캔본 → OCR)
- WebGPU 되는 Chrome 필요 (`chrome://gpu` 에서 WebGPU: Hardware accelerated)

## 자동 테스트

```bash
npm test          # = node --test "tests/*.test.mjs"
```
`sha256` 테스트는 처음부터 통과한다. 나머지는 직접 구현하면서 통과시킨다.

## 콘솔에서 부품 시험하기

앱 화면에서 개발자도구 콘솔을 열고:

```js
await VoDev.checkGPUSupport()                       // true 면 WebGPU OK
await VoDev.runPrompt('너는 친절한 선생님', '안녕?')   // engine.js 완성 후
await VoDev.downloadModel((a, b) => console.log(a, b)) // modelLoader.js 완성 후
await VoDev.ocr(파일)                                // OCR (input[type=file] 의 files[0])
```

## 데이터 흐름

```
PDF ─ ocr.js(글자 층 or OCR) ─▶ 쪽별 글자 ─ extractWordsFromText ─▶ [engine] ─▶ 단어 목록 ─▶ POST /api/wordbooks
단어 목록 ─ generateQuiz ─(뜻 쓰기·뜻 고르기: AI 없음 / TOEFL·SAT: [engine])─▶ 문제 ─▶ POST /api/exams
응시 답안 ─ gradeExam ─(객관식·빈 답: 코드 / 주관식: [engine])─▶ 채점 결과 ─▶ POST /api/attempts
예문 ─ checkSentence ─▶ [engine] ─▶ 첨삭        질문 ─ tutor ─▶ [engine] ─▶ 답
[engine] = getEngine · runPrompt. 모델 파일은 downloadModel 이 서버 /model 에서 받아 sha256 검사 후 캐시
```

## 모델 배포 (중국에서도 받게)

HuggingFace · jsdelivr 는 중국에서 막힌다. 그래서 모델 파일과 라이브러리를 **우리 서버**에서 준다.

1. 모델 + `manifest.json` 을 `model/` 폴더(서버 도커에서는 `/data/model`)에 둔다 → `./tools/model/upload_model.sh user@서버`
2. 브라우저는 `/api/model/manifest` 로 버전·크기·sha256 을 보고 `/model/<파일>` 을 받아 sha256 을 검사한 뒤 Cache Storage 에 저장
3. 라이브러리는 `/vendor/...` (fetch_vendor.sh 로 받은 것)
4. 서버는 `Cache-Control: no-store` 로 보낸다 (브라우저 HTTP 캐시에 3GB 가 한 벌 더 쌓이지 않게). 저장은 `modelLoader.js` 가 Cache Storage 에 한 벌만. 모델을 바꿀 땐 **새 파일 이름**으로.

## 폴더

```
model/        모델 파일(.litertlm, git 에 안 올림) + manifest.json + download.log
static/app/   화면 (index.html · app.js · style.css) · 실험 페이지 (eval.html · eval.js) · ondevice/ (AI 부품)
static/vendor 브라우저 라이브러리 (LiteRT-LM · PDF.js · Tesseract)
tests/        node --test 자동 테스트          notes/  내 기록 (시간 · 실험 · 결정 · AI 사용)
samples/      시험용 단어장 PDF 2개 + 샘플 단어 20개    eval/  v1 실험 자료 (40문항, 결과)
tools/        model/ (모델 받기 · 이름표 · 서버 업로드) · vendor/ (라이브러리 받기) · samples/
docs/         AI 사용 보고
```
