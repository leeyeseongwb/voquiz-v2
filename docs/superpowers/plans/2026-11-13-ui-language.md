# UI 언어 변경 (한국어 · English · 中文) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 앱 · 랜딩 · AI 출력 · PDF 를 한국어 / English / 中文 중 고른 언어로 보여 준다.

**Architecture:** 한국어 원문을 키로 쓰는 사전(gettext 방식). 공용 `static/i18n/i18n.js` 가 언어 결정 · `t()` · 정적 HTML 글자 치환 · 언어 메뉴를 맡고, 앱 / 랜딩마다 en · zh 사전 파일을 둔다. AI 프롬프트와 PDF 는 이미 있는 `meaningLang` · `explainLang` · `lang` 흐름에 화면 언어를 넘긴다.

**Tech Stack:** vanilla JS (classic script + ES module), FastAPI, reportlab, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-13-ui-language-design.md`

## Global Constraints

- 언어 코드: `ko` | `en` | `zh` (간체). 저장 키 `localStorage("voquiz_lang")`. 자동 결정: `zh*` → zh, `ko*` → ko, 그 외 → en.
- 한국어 화면은 지금과 글자 하나 다르지 않아야 한다 (`t()` 는 ko 일 때 원문 그대로).
- 코드 속 한국어 원문 · 주석은 그대로 둔다. 번역은 사전 파일에만.
- 서버 코드는 오류 문구를 바꾸지 않는다 (앱 `api()` 가 번역).
- 관리자 화면(`static/admin.js`, 앱 관리자 메뉴 화면)은 번역하지 않는다.
- 작업 트리에 사용자의 커밋 안 된 변경(app.js · index.html · style.css 등)이 있다 → **커밋하지 않는다**. 각 Task 끝은 테스트 통과 확인까지. 커밋은 사용자가 요청할 때.
- `?v=` 캐시 버전: 고친 정적 파일을 불러오는 태그의 숫자를 1 올린다.

## Review Focus

1. 영어로 바꾼 상태에서 JS 가 나중에 그리는 화면(토스트 · 확인창 · 빈 목록 · 백그라운드 작업 막대)에 한국어가 남는 것 → Task 2 의 사전 검사 테스트가 `t("…")` 로 감싼 문구의 사전 누락을 잡고, Task 4 · 5 의 "감싸지 않은 한국어" 검사가 감싸기 누락을 잡는다.
2. 한국어 원문으로 분기하는 코드(`e.message.includes("인증")` 등)가 번역 뒤 깨지는 것 → Task 3 의 `api()` 가 `err.raw` 에 원문을 남기고, 분기는 `raw` 로.
3. 랜딩에서 영어로 바꾼 뒤 관리자 편집 키(`data-edit`, 한국어 글자 해시)가 어긋나 저장된 문구가 엉뚱한 곳에 붙는 것 → Task 7: 편집 모드는 ko 에서만, 번역은 override 적용 뒤.
4. 영어 문구가 길어 버튼 · 탭 · 배지가 줄바꿈되거나 넘치는 것 (390px 폭) → Task 8 의 브라우저 확인.
5. 중국어 PDF 에서 글자가 □ 로 나오는 것 → Task 6 검증에서 zh PDF 를 만들어 열어 본다.

---

### Task 1: i18n 핵심 (`static/i18n/i18n.js`)

**Files:**
- Create: `static/i18n/i18n.js`
- Test: `tests/i18n.test.mjs`

**Interfaces:**
- Produces (classic script, IIFE, `globalThis.I18N` 에 붙인다 — 브라우저 `<script>` 와 node `import` 둘 다 됨):
  - `I18N.detect(navLang: string): 'ko'|'en'|'zh'`
  - `I18N.lang: 'ko'|'en'|'zh'` — 로드 시 `localStorage` → 없으면 `detect(navigator.language)`. localStorage 접근은 try/catch.
  - `I18N.setLang(lang)` — 저장 후 `location.reload()`.
  - `I18N.add(lang, dict: Record<string,string>, patterns?: Array<[RegExp, string]>)` — 사전 합치기 (여러 파일이 나눠 넣을 수 있게).
  - `I18N.t(src: string, vars?: object): string` — ko 면 원문, 아니면 `dict[src.trim()]` → 없으면 patterns 를 차례로 `src.replace(re, out)` → 없으면 원문. 그 뒤 `{name}` 자리표시를 vars 로 채운다 (ko 도 채움). 누락은 `I18N.missing: Set` 에 모으고 `localStorage.voquiz_i18n_debug=1` 일 때 `console.warn`.
  - 전역 별칭 `globalThis.t = I18N.t`.
  - `I18N.translateDom(root: Element)` — TreeWalker 로 텍스트 노드(앞뒤 공백 보존, 가운데만 치환)와 속성 `placeholder title aria-label data-tip alt` 를 치환. 그 전에 `[data-i18n-html]` 이 붙은 요소는 `innerHTML.trim()` 째로 사전 조회. `<script> <style> [data-no-i18n]` 은 건너뜀. ko 면 아무것도 안 함. `document.documentElement.lang` 을 `ko|en|zh-CN` 으로.
  - `I18N.menuHTML(): string` — `<select class="lang-select" onchange="I18N.setLang(this.value)">` (한국어 / English / 中文, 현재 선택).

- [ ] **Step 1: Write the failing test** `tests/i18n.test.mjs`

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import '../static/i18n/i18n.js';
const I = globalThis.I18N;

test('detect', () => {
  assert.equal(I.detect('zh-CN'), 'zh'); assert.equal(I.detect('zh-TW'), 'zh');
  assert.equal(I.detect('ko-KR'), 'ko'); assert.equal(I.detect('en-US'), 'en'); assert.equal(I.detect('fr'), 'en');
});
test('t: ko 는 원문 + 자리표시', () => {
  I.lang = 'ko';
  assert.equal(I.t('{n}개 정답', { n: 3 }), '3개 정답');
});
test('t: 사전 · 패턴 · 누락', () => {
  I.add('en', { '{n}개 정답': '{n} correct' }, [[/^"(.+)" 의 오답 보기를 3개 만들 수 없어요.*$/, 'Not enough options for "$1".']]);
  I.lang = 'en';
  assert.equal(I.t('{n}개 정답', { n: 3 }), '3 correct');
  assert.equal(I.t('"bank" 의 오답 보기를 3개 만들 수 없어요 (뜻이 다른 단어 부족).'), 'Not enough options for "bank".');
  assert.equal(I.t('없는 문구'), '없는 문구');
  assert.ok(I.missing.has('없는 문구'));
});
```

- [ ] **Step 2:** Run `node --test tests/i18n.test.mjs` → FAIL (`I18N` undefined).
- [ ] **Step 3:** Implement `static/i18n/i18n.js` per Interfaces. `translateDom` is browser-only (not unit-tested; checked in Task 3).
- [ ] **Step 4:** Run `npm test` → 전부 PASS (기존 테스트 포함).

---

### Task 2: 사전 검사 도구

**Files:**
- Create: `tools/i18n/check.mjs`
- Modify: `tests/i18n.test.mjs` (테스트 추가)

**Interfaces:**
- Produces: `export function collectKeys(files: string[]): Set<string>` — JS 파일에서 `t("…")` / `t('…')` / `` t(`…`) ``(템플릿에 `${` 없는 것만) 리터럴, HTML 파일에서 한국어가 든 텍스트 노드 · 속성값(앞뒤 공백 trim, `<script>`/`<style>`/주석 제외, `data-no-i18n` 요소 제외)을 모은다. 정규식 기반이면 충분.
- `export function missingKeys(keys, lang, dictFiles): string[]` — 사전 파일을 `import` 해서 `I18N` 사전과 패턴 둘 다로 확인.
- CLI: `node tools/i18n/check.mjs app|landing` → 언어별 누락 목록 출력, 누락 있으면 exit 1.
- 대상 묶음: `app` = `static/app/index.html, app.js, chat.js, report.html, report.js` + 서버 오류 문구(`app.py` 의 `HTTPException(…, "…")` / `detail="…"` 한국어 리터럴) ↔ `static/i18n/app.en.js, app.zh.js`. `landing` = `static/index.html, static/script.js` + `admin.js` 의 `DEFAULT_NEWS` 값 ↔ `landing.en.js, landing.zh.js`.

- [ ] **Step 1: 테스트 추가** — `test('app 사전에 빠진 문구가 없다', () => assert.deepEqual(missingKeys(collectKeys(APP_FILES), 'en', …), []))`, zh 도 같은 식, landing 도 같은 식. (지금은 사전이 없어 FAIL 이 정상. Task 3~7 이 이 테스트를 초록으로 만든다.)
- [ ] **Step 2:** `node tools/i18n/check.mjs app` 이 누락 목록을 출력하는지 확인 (수백 줄 예상).
- [ ] **Step 3:** 사전 테스트 4개를 `test.todo` 가 아니라 실제 테스트로 두되, Task 7 이 끝날 때까지 실패하는 것은 정상임을 테스트 파일 머리 주석에 적는다.

---

### Task 3: 앱 뼈대 — 스크립트 로드, 정적 HTML, `api()`, 언어 메뉴

**Files:**
- Create: `static/i18n/app.en.js`, `static/i18n/app.zh.js` (`I18N.add('en', {...}, [...])`)
- Modify: `static/app/index.html` (스크립트 태그 · 언어 메뉴 자리), `static/app/report.html`, `static/app/app.js` (`api()` 와 첫 렌더), `static/app/style.css` (`.lang-select`)

**Interfaces:**
- Consumes: Task 1 의 `I18N`, `t`.
- Produces: `err.raw` (서버 원문) — `api()` 가 `const e = new Error(t(raw)); e.raw = raw; throw e;`.

- [ ] **Step 1:** `index.html` · `report.html` 의 `<head>` 끝에 `../i18n/i18n.js`, `../i18n/app.en.js`, `../i18n/app.zh.js` 를 app.js 보다 먼저 (`defer` 없이). `</body>` 직전 app.js 앞에서 `I18N.translateDom(document.body)` 한 번.
- [ ] **Step 2:** 언어 메뉴: 로그인 카드(`#view-auth .auth-card` 맨 위 오른쪽)와 설정 창(`#profile-modal` 의 `계정` 블록 아래 새 `settings-block` "언어")에 `<span id="lang-menu-…"></span>` 자리를 두고 `I18N.menuHTML()` 을 넣는다.
- [ ] **Step 3:** `api()` 를 위 Produces 대로. `e.message.includes("인증")` 같은 원문 분기를 `(e.raw||e.message)` 로 (grep `\.message\.includes(` 로 전부).
- [ ] **Step 4:** 정적 HTML 의 한국어 전부를 en · zh 사전에 넣는다. 한 요소 안에 `<b>` 등이 섞여 노드 단위로는 어색한 문장은 그 요소에 `data-i18n-html` 을 붙이고 innerHTML 째 사전에. 서버 오류 문구(약 45개)도 여기서 사전에.
- [ ] **Step 5:** `node tools/i18n/check.mjs app` 에서 `index.html` · `report.html` · `app.py` 출처 누락이 0.
- [ ] **Step 6:** 브라우저: `localStorage.voquiz_lang='en'` 후 로그인 화면 · 설정 창 · 빈 상태 화면이 영어, 메뉴로 中文 → 새로고침되고 중국어, 한국어로 돌아오면 지금과 같음.

---

### Task 4: app.js 문구 감싸기 (앞 절반: 1~1600줄 — 인증 · 대시보드 · 학습 모드 · 단어장 · 업로드)

**Files:**
- Modify: `static/app/app.js`, `static/i18n/app.en.js`, `static/i18n/app.zh.js`

**Interfaces:**
- Consumes: `t(src, vars)`; 변수가 낀 문구는 템플릿을 자리표시로 바꾼다: `` `완료! 🎉 ${n}쌍을 ${s}초에 맞혔어요` `` → `t("완료! 🎉 {n}쌍을 {s}초에 맞혔어요", { n, s })`. HTML 템플릿 안 글자도 `${t("…")}`.
- 무작위 인사말 배열: 배열 원소마다 `t()` (사전에 문장마다).
- ondevice 가 던진 오류를 보여 주는 곳(`toastErr("추출 실패: " + e.message)` 등)은 `t("추출 실패: ") + t(e.message)` 처럼 메시지에도 `t()` → ondevice 의 고정 · 변수 문구(진행 `{i} / {n} 문항`, 오답 보기 부족, WebGPU 미지원, `취소했어요`, 첨삭 FALLBACK)는 사전 · 패턴에.

- [ ] **Step 1:** 감싸지 않은 한국어 검사: `grep -n '[가-힣]' static/app/app.js | sed -n '1,/^1600:/p'` 중 주석이 아닌 줄에서 `t(` 밖에 있는 한국어가 없도록 감싼다. (`console.*` 로그와 관리자 화면 함수(`_admin*`, `renderAdmin*`)는 제외.)
- [ ] **Step 2:** 사전 채우기 → `node tools/i18n/check.mjs app` 에서 app.js 1~1600 출처 누락 0.
- [ ] **Step 3:** `npm test` 기존 테스트 PASS (i18n 사전 테스트는 Task 7 까지 실패 가능).

---

### Task 5: app.js 나머지 (1600~끝 — 시험 만들기 · 응시 · 채점 · 결과 · PDF 창 · 공지 · 공유) + chat.js + report.js

**Files:**
- Modify: `static/app/app.js`, `static/app/chat.js`, `static/app/report.js`, `static/i18n/app.en.js`, `static/i18n/app.zh.js`

**Interfaces:** Task 4 와 같은 규칙.

- 날짜 표시: `toLocaleDateString` / 직접 만든 `"YYYY.MM.DD"` 는 그대로, "분 · 초 · 회" 같은 단위 글자만 `t()`.
- `chat.js` `TUTOR_SUGGESTIONS` (예시 질문)는 언어마다 자연스러운 질문으로 번역.
- [ ] **Step 1:** Task 4 Step 1 과 같은 검사를 1600~끝, chat.js, report.js 에.
- [ ] **Step 2:** `node tools/i18n/check.mjs app` 누락 0 → `npm test` 의 app 사전 테스트 2개 PASS.

---

### Task 6: AI 출력 언어 + PDF

**Files:**
- Modify: `static/app/ondevice/gradeExam.js`, `static/app/ondevice/tutor.js`, `static/app/chat.js`, `static/app/app.js`, `pdf_export.py`, `app.py`
- Test: `tests/gradeExam.test.mjs` (추가), `tests/test_pdf_i18n.py`

**Interfaces:**
- `gradeExam.js`: `buildPrompt(payload, feedbackLang = 'ko')` — 규칙 5 를 `'feedback' must be short and in ${LANG_NAMES[feedbackLang]}.` 로. 채점 진입 함수의 opts 에 `feedbackLang` 을 받아 넘긴다. 고정 피드백 문구("정확해요!" 등)는 모듈에서 그대로 두고 app.js 가 결과를 보여 줄 때 `t()` (패턴 `^정답은 (.+)$`).
- `tutor.js`: `export function chatSystem(lang='ko'): string` — "for Korean students" / "Korean translation" / "Explain in Korean" 을 lang 이름으로. 기존 `CHAT_SYSTEM` 은 `chatSystem('ko')` 로 남겨 호환. 채팅 함수 opts 에 `lang`.
- app.js 기본값: 단어장 만들기 `wbMeaningLang` 기본 선택 = `I18N.lang` (ko→ko, en→en, zh→zh); 시험 만들기 `meaningLang` 라디오 기본 = 같은 규칙, 단 zh 라디오가 없으면 추가(`index.html:385` 근처, `中文` 뜻). `explainLang` 의 `|| CURRENT_USER?.explain_lang || "ko"` 앞에 `I18N.lang` 을 둔다 (예문 첨삭 `app.js:538` 포함). 채점 호출에 `feedbackLang: I18N.lang`. 튜터 호출에 `lang: I18N.lang`.
- PDF:
  - 시험지 창: `openPdfModal` 의 `lang: "ko"` 와 `#pdf-lang` 기본 버튼을 `I18N.lang` 으로.
  - `pdf_export.py`: `REPORT_TEXT = {"ko": {...}, "en": {...}, "zh": {...}}` — `create_report_pdf` · `create_progress_pdf` · `_donut` · `_fmt_secs` · `_fmt_date` 쓰는 곳 · `_watermark` 의 고정 한국어 전부. `FORMAT_LABELS` 의 한국어 3개는 `QUIZ_TEXT[lang]["fmt"]` 로. 두 함수 시그니처에 `lang="ko"` 추가. zh 인데 `CJK_FILES[1]` 없으면 en (기존 시험지 규칙과 같게).
  - `app.py`: `class LangBody(BaseModel): lang: str = "ko"` — `/api/report/pdf`, `/api/attempts/{id}/pdf` 가 `body: LangBody | None = None` 로 받고 `ko|en|zh` 외엔 ko. 다운로드 파일 이름 `학습리포트` / `_결과` / `_정답` 을 lang 별로 (`Progress_Report`/`学习报告`, `_Results`/`_结果`, `_Answers`/`_答案`).
  - app.js 의 두 PDF 요청에 `{ lang: I18N.lang }` 본문.

- [ ] **Step 1: 실패 테스트**
  - `tests/gradeExam.test.mjs`: `assert.match(buildPrompt([], 'en'), /in English\./)`; `assert.match(buildPrompt([]), /in Korean\./)`.
  - `tests/test_pdf_i18n.py` (pytest 없이 `python3 tests/test_pdf_i18n.py`): `REPORT_TEXT` 의 en · zh 키 집합이 ko 와 같고 값에 한글(`[가-힣]`)이 없다; `create_report_pdf(sample, out, lang="en")` · `create_progress_pdf(sample, out, lang="zh")` 가 예외 없이 파일을 만든다.
- [ ] **Step 2:** 두 테스트 실행 → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** `npm test` (gradeExam PASS) · `venv/bin/python tests/test_pdf_i18n.py` PASS. 만든 zh PDF 를 열어 □ 가 없는지 눈으로 확인.

---

### Task 7: 랜딩 페이지

**Files:**
- Create: `static/i18n/landing.en.js`, `static/i18n/landing.zh.js`
- Modify: `static/index.html`, `static/admin.js`, `static/style.css`

**Interfaces:**
- Consumes: `I18N` (Task 1).
- 스크립트 순서: `i18n.js` · 랜딩 사전 → (기존) `script.js` · `admin.js` → 맨 끝 인라인 `I18N.translateDom(document.body)`. admin.js 가 `applyTextOverrides()` / `renderNews()` 를 load 시점에 돌리면 번역은 그 뒤여야 하므로 `admin.js` 끝에서 `window.dispatchEvent(new Event("vs-ready"))`, 번역은 그 이벤트(없으면 `load`)에서.
- `script.js` 의 단어 띠 복제(load 시점)보다 번역이 먼저면 복제본도 번역됨 → 번역을 복제 전에 하거나 복제 뒤 한 번 더 `translateDom` (멱등이라 안전: 이미 번역된 글자는 사전에 없음).
- 내비(`.nav-links` 뒤, `.nav-cta` 앞)에 `I18N.menuHTML()`.
- `admin.js`: 관리자 링크 클릭 시 `I18N.lang !== 'ko'` 면 `localStorage.voquiz_lang='ko'` 후 `location.reload()` 하고 로그인 창은 `sessionStorage` 플래그로 새로고침 뒤 연다. `DEFAULT_NEWS` 와 index.html 의 기본 소식 카드 글자는 사전에.
- `<title>` · `meta description` 도 번역 (`translateDom` 이 `document.title` 은 따로 처리).

- [ ] **Step 1:** 위 연결.
- [ ] **Step 2:** 사전 채우기 → `node tools/i18n/check.mjs landing` 누락 0 → `npm test` 전부 PASS.
- [ ] **Step 3:** 브라우저: en/zh 로 랜딩 전체 스크롤, 단어 띠 · 소식 카드 · FAQ · 가격표 번역 확인. ko 로 관리자 편집 → 문구 수정 → 저장 → 다시 열었을 때 같은 자리에 붙는지. en 에서 "관리자" 누르면 ko 로 바뀌고 로그인 창.

---

### Task 8: 전체 확인

- [ ] **Step 1:** `npm test` · `venv/bin/python tests/test_pdf_i18n.py` 전부 PASS.
- [ ] **Step 2:** `DEV_MODE=1 venv/bin/python -m uvicorn app:app --port 8001`, 세 언어로: 랜딩 → 가입/로그인(틀린 비밀번호 오류 문구) → 단어장 만들기(뜻 언어 기본값) → 학습 모드 8개 → 시험 만들기 → 응시 → 채점(피드백 언어) → 결과 PDF · 시험지 PDF · 학습 리포트 PDF → 공유 리포트 → 튜터 → 설정. 각 언어에서 `localStorage.voquiz_i18n_debug=1` 로 콘솔 누락 경고가 없는지.
- [ ] **Step 3:** 390px 폭에서 en 화면의 버튼 · 탭 · 배지 넘침을 고친다 (해당 CSS 만).
- [ ] **Step 4:** ko 화면을 작업 전과 비교해 달라진 글자가 없는지.
