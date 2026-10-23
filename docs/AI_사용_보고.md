# VoQuiz v2 · AI 사용 보고서 (대학 제출용 정리)

> 이 문서는 "어디까지 내가 만들었고, 어디에 AI 도구를 썼는지"를 정직하게 밝히기 위한 기록이다.
> 21일 계획이 끝날 때(3주차 5일째) 빈칸을 채워서 완성한다. ☐ 는 직접 확인하고 ☑ 로 바꾼다.

---

## 1. 한 문단 요약 (그대로 써도 되는 문장)

**한국어**
VoQuiz v2는 학생 답안을 외부 AI 회사로 보내지 않고, 사용자 브라우저 안의 Gemma 4 E4B 모델로 단어 추출·문제 출제·채점을 하는 단어 학습 앱이다. AI 처리의 핵심 로직(모델 응답 파싱, 엔진 관리, 모델 다운로드·캐시, 단어 정리, 문제 생성, 채점, 예문 첨삭)과 테스트·실험·분석은 내가 직접 작성했다. 화면(UI), 서버 뼈대, 부품 연결 코드, OCR, 모델 파일 무결성(SHA-256) 검사, 실험용 측정 페이지는 AI 코딩 도구(Anthropic Claude)를 사용해 만들었고, 그 코드를 읽고 이해한 뒤 내 코드와 연결했다.

**English**
VoQuiz v2 is a vocabulary-learning web app that runs Google's Gemma 4 E4B model entirely inside the user's browser (WebGPU), so student answers are never sent to a third-party AI service. I personally wrote the core AI logic — parsing model output, managing the inference engine, downloading and caching the 3 GB model, structuring word lists, generating quizzes, grading answers, and sentence feedback — along with the unit tests, the grading-accuracy experiment, and its analysis. I used an AI coding assistant (Anthropic's Claude) to build the user interface, the server scaffolding, the glue code between modules, the OCR module, the model-file integrity check (SHA-256), and the measurement page for the experiment. I reviewed that code and integrated it with my own.

---

## 2. 프로젝트 역사

| 단계 | 시기 | 무엇 | AI 사용 |
|---|---|---|---|
| v1 (VoQuiz) | 2026년 봄~여름 | 운영 중인 사이트 voquiz.com. 서버가 Google Gemini API 로 추출·출제·채점, 브라우저 Gemma 2B 로 주관식 채점·튜터 | ☐ v1 당시 기록을 보고 직접 채울 것 (어떤 파일을 직접, 어떤 파일을 AI 도구로) |
| v1 평가 | 2026년 8월 | 40문항 채점 비교 (Gemini 87.5% vs Gemma 2B 60%, 25문항 기준) | ☐ 직접 채울 것 |
| v2 뼈대 | 2026년 10월 | 화면·서버를 v2 구조로 바꾸고, 핵심 함수는 빈칸(TODO)으로 남김 | Claude |
| v2 21일 | 2026년 10~11월 | 핵심 로직 직접 구현 + 실험 | 핵심 로직은 직접. AI 사용 시 `notes/ai_usage_log.md` 에 기록 |

---

## 3. 파일별 작성자

`★ 직접` = 내가 썼다 · `v1` = v1 에서 가져온 내 예전 코드 · `Claude` = AI 도구가 썼다

### 3-1. 브라우저 AI 부품 (`static/app/ondevice/`)

| 파일 / 함수 | 작성자 | 완료 | 근거 (노트·테스트) |
|---|---|---|---|
| `jsonUtil.js` parseModelJson | ★ 직접 (v1 extractJson 을 출발점으로 확장) | ☐ | tests/jsonUtil.test.mjs, notes/json_cases.md |
| `jsonUtil.js` runPromptExpectingJson | ★ 직접 (작성 후 Claude 가 반복문 닫힘 오류와 옛 throw 를 고치고, 재시도 안내문이 쌓이지 않게 바꿈 · 2026-10-22) | ☐ | tests/jsonUtil.test.mjs |
| `jsonUtil.js` extractJson | v1 | — | VoQuiz/static/app/ai_grade.js |
| `engine.js` getEngine · runPrompt · unloadEngine | ★ 직접 | ☐ | notes/timing.md |
| `engine.js` checkGPUSupport | v1 | — | VoQuiz/static/app/ai_grade.js |
| `modelLoader.js` downloadModel · isModelCached · deleteModelCache | ★ 직접 (downloadModel 1단계의 줄별 주석은 Claude 가 추가 · 2026-10-23) | ☐ | 네트워크 탭 캡처 2장 |
| `extractWords.js` extractWordsFromText · finalizeWords | ★ 직접 | ☐ | 샘플 PDF 결과 |
| `extractWords.js` extractWordsFromFile (OCR → AI 연결) | Claude | — | |
| `generateQuiz.js` 전부 (5형식 · shuffle · isValidQuestion) | ★ 직접 | ☐ | tests/generateQuiz.test.mjs, notes/quiz_success.md |
| `gradeExam.js` gradeExam | ★ 직접 (주관식 프롬프트는 v1 buildPrompt) | ☐ | tests/gradeExam.test.mjs, notes/grading_rules.md |
| `checkSentence.js` checkSentence | ★ 직접 | ☐ | |
| `tutor.js` | v1 프롬프트 + Claude 이식 + ★ 직접 다듬기 | ☐ | 규칙 뚫기 시험 표 |
| `ocr.js` | Claude | — | |
| `sha256.js` `hashWorker.js` `hashCheck.js` | Claude | — | tests/sha256.test.mjs |
| `runtime.js` `config.js` `index.js` | Claude | — | |

### 3-2. 그 밖의 파일

| 파일 | 작성자 |
|---|---|
| `static/app/index.html` `app.js` `style.css` `report.*` (화면) | Claude (v1 화면을 바탕으로) |
| `static/app/eval.html` `eval.js` (실험 측정 페이지) | Claude |
| `app.py` `auth.py` `database.py` `pdf_export.py` (서버) | ☐ v1 기록 확인 후 채울 것 · v2 변경분은 Claude |
| `tools/vendor/fetch_vendor.sh` `tools/model/make_manifest.py` `tools/samples/make_sample_pdfs.py` | Claude |
| `tests/sha256.test.mjs` | Claude |
| `tests/jsonUtil.test.mjs` `gradeExam.test.mjs` `generateQuiz.test.mjs` | 첫 1~2개 예시는 Claude. jsonUtil 의 CASES 11개(2026-10-15)도 Claude 가 `notes/json_cases.md` 에서 옮겨 씀. 나머지 케이스는 ★ 직접 |
| `eval/benchmark.json` (40문항, 사람 정답) | ☐ v1 기록 확인 후 채울 것 |
| `notes/json_cases.md` (AI 가 JSON 을 망가뜨리는 예시 12개) | Claude (2026-10-15, Claude 가 예시를 상상해서 채움. 내가 만든 것이 아님) |
| `notes/` 나머지 | ★ 직접 |
| 21일 완성표 (계획 + 읽기 자료) | Claude (내 요청에 맞춰 작성) |
| `docs/면접_준비_D1-D4.html` (면접 대비 정리) | Claude (2026-10-23, 내가 읽고 설명할 수 있어야 함) |

### 3-3. 외부 라이브러리 (남이 만든 오픈소스)

| 라이브러리 | 하는 일 | 라이선스 |
|---|---|---|
| LiteRT-LM (@litert-lm/core 0.18.0, Google) | 브라우저에서 Gemma 4 실행 | Apache-2.0 |
| Gemma 4 E4B (gemma-4-E4B-it-web.litertlm, Google) | 언어 모델 | Gemma 이용 약관 |
| PDF.js 4.10.38 (Mozilla) | PDF 글자 읽기 | Apache-2.0 |
| Tesseract.js 5.1.1 | OCR | Apache-2.0 |

---

## 4. 내가 직접 한 일 체크리스트 (면접에서 설명할 수 있어야 함)

☐ parseModelJson 의 단계와 "따옴표 안 괄호"를 세지 않는 이유를 그림 없이 말할 수 있다
☐ getEngine 을 동시에 두 번 불러도 엔진이 하나만 만들어지는 이유 (Promise 저장)를 말할 수 있다
☐ 3GB 모델을 받을 때 진행률을 어떻게 계산했고, 두 번째 방문에 왜 다시 안 받는지 말할 수 있다
☐ 빈 답을 AI 에게 묻지 않고 코드로 먼저 거르는 이유 (v1 실험)를 말할 수 있다
☐ 객관식 오답 보기를 어디서 가져왔고, 정답 위치를 어떻게 섞었는지 말할 수 있다
☐ 실험 결과(일치율, 과잉 관대, 과잉 엄격)와 한계를 숫자로 말할 수 있다
☐ Claude 가 만든 부분(OCR, 해시 검사, 화면)이 무엇을 하는지 한 문장씩 말할 수 있다

---

## 5. 보고하는 방법

1. **지원하는 학교·프로그램의 AI 규정을 먼저 읽는다.** 학교마다 다르다. 읽은 날짜와 주소를 아래 표에 적는다.

   | 학교 / 프로그램 | 규정 요약 | 주소 | 읽은 날짜 |
   |---|---|---|---|
   | | | | |

2. **활동 설명(짧게, 영어 150자 안팎) 예시**
   - *Built an on-device AI vocab app (Gemma 4, WebGPU); wrote core parsing/grading logic, ran accuracy study vs. human graders.*
3. **추가 정보(Additional Information) 예시**
   - 1번의 English 요약 문단 + "A file-by-file breakdown of my code versus AI-generated code is available on request." (이 문서를 영어로 옮겨 두면 좋다)
4. **면접에서 "AI 가 짠 거 아니에요?" 라는 질문을 받으면**
   - "화면과 연결 코드, OCR 은 AI 도구로 만들었다고 처음부터 밝혔어요. 제가 직접 쓴 건 AI 응답 파싱, 엔진 관리, 모델 다운로드, 채점과 출제 로직이에요. 예를 들어 채점에서 빈 답을 코드로 먼저 거르는 건 v1 실험에서 작은 모델이 빈 답을 정답 처리하는 걸 보고 정한 거예요." → 그리고 4번 체크리스트 중 하나를 구체적으로 설명.
5. **증거를 남긴다.** `notes/` (매일 기록), `notes/ai_usage_log.md` (AI 를 쓴 기록), 테스트 통과 화면, 시연 영상, 실험 결과 JSON.
   git 에 올릴 때는 내 코드와 도구가 만든 코드를 **따로 커밋**하고 메시지에 밝힌다 (예: `feat: gradeExam 주관식 채점 (직접 구현)`).

## 6. 하지 말 것

- "전부 혼자 만들었다"고 쓰지 않는다. (화면·OCR·해시 검사는 Claude 가 만들었다)
- Claude 가 만든 코드를 내 것처럼 설명하지 않는다. 물어보면 "도구로 만들었고, 이렇게 동작한다"고 말한다.
- 21일 동안 AI 도구를 쓰면 쓴 날 바로 `notes/ai_usage_log.md` 에 적는다. 나중에 기억으로 쓰면 틀린다.

---

## 7. 세션 기록에서 복원한 내용 (2026-10-23 정리)

Claude Code 세션 기록(.jsonl 10개)과 git 기록을 대조해 만들었다. 매일 쓰는 `notes/ai_usage_log.md` 가 원본이고, 여기는 그 요약이다. 기록 백업: `~/voquiz-ai-session-backup/`.

| 날짜 | Claude 가 한 일 | 비고 |
|---|---|---|
| 10-01 ~ 10-14 | 재작성 계획, 문법·배경지식 읽기 자료, 21일 완성표 PDF 작성 | 내 요청에 맞춰 작성 |
| 10-13 ~ 10-14 | v2 뼈대 전체 (ondevice 의 연결 코드 · OCR · 해시 검사 · 나머지 함수의 TODO 뼈대, 화면 연결, app.py 수정, tools/, eval 페이지, package.json, 테스트 틀) | git 첫 커밋 `d48a7b7` |
| 10-15 (Day 1) | json_cases.md 12개 예시 작성 + tests/jsonUtil.test.mjs 에 11개 케이스 추가 | 커밋 `710c9aa` 메시지는 "내가 생각하여" 라고 되어 있으나 실제로는 Claude 가 작성했다. 면접에서 내가 만들었다고 말하지 않는다 |
| 10-21 (Day 2) | parseModelJson 에 대한 버그 피드백만 (코드는 안 고침) | 커밋 `4518088` |
| 10-22 (Day 3) | runPromptExpectingJson 설명 · 오류 수정 · 재시도 방식 개선 | 커밋 `05fd869` |
| 10-22 | 깨진 모델 파일 삭제 후 재다운로드 | 운영 작업 |
| 10-23 (Day 4) | downloadModel 검토 · 줄별 주석 | 코드는 내가 작성 |
| 10-23 | 다운로드 화면 수정: 완료 안내 표시, "1.4GB" 문구를 config 값으로 (index.js · index.html) | **Claude 가 작성** |
| 10-23 | timing.md 기록 방법 안내와 표 입력, 삭제·콘솔 확인 방법 안내 | 측정은 내가 직접. 표 입력은 Claude |
| 10-23 | 면접 대비 HTML 정리 (docs/면접_준비_D1-D4.html) | Claude 가 작성 |

> 확인할 것: Day 1~4 에서 "내가 쓴 코드" 중 Claude 가 설명하거나 고친 부분은 직접 다시 설명해 본 뒤 4번 체크리스트에 ☑ 한다.
