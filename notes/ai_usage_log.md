# ai_usage_log

대학 제출용. AI 도구(ChatGPT, Claude, Copilot 등)를 쓸 때마다 한 줄. 안 쓴 날은 안 적어도 된다.

| 날짜 | 도구 | 무엇을 물었나 / 시켰나 | 결과를 어떻게 썼나 (그대로 / 고쳐서 / 안 씀) | 관련 파일 |
|---|---|---|---|---|
| 2026-10-01 ~ 10-14 | Claude (Claude Code) | 대학 제출용으로 v1을 다시 짜는 계획 상담. 핵심 로직은 내가 쓰고 나머지는 AI 가 맡는 구조로 21일 계획·읽기 자료(PLAN.md, 문법 부록, 완성표 PDF) 작성 | 계획표·읽기 자료는 그대로 사용 (내 요청에 맞춰 Claude 가 작성) | VoQuiz_v2_21일_완성표.pdf, PLAN.md, README.md |
| 2026-10-13 ~ 10-14 | Claude (Claude Code) | v2 뼈대 전체 작성: ondevice/ 의 config·runtime·sha256·hashWorker·hashCheck·ocr 와 나머지 파일의 TODO 뼈대(jsonUtil·engine·modelLoader·extractWords·generateQuiz·gradeExam·checkSentence·tutor), 화면 연결(index.js·index.html), 서버 수정(app.py), tools/ 스크립트, eval.html·eval.js, package.json, 테스트 틀, samples, v1 eval 파일 복사 | 뼈대로 그대로 사용. TODO(핵심) 로 표시된 함수 본문은 내가 채우는 것 | static/app/ondevice/*, tools/*, tests/*, eval/*, app.py, package.json |
| 2026-10-15 | Claude (Claude Code) | Day 1: "AI 가 JSON 을 망가뜨리는 예시 12개" 표를 채워 달라고 요청 → Claude 가 12개를 직접 상상해서 작성. 이어서 그중 일부를 테스트 CASES 로 옮겨 달라고 요청 → Claude 가 11개를 추가 | 그대로 사용 (표와 테스트 케이스는 Claude 가 작성. 내가 만든 것이 아님) | notes/json_cases.md, tests/jsonUtil.test.mjs |
| 2026-10-21 | Claude (Claude Code) | Day 2: 내가 쓴 parseModelJson 을 읽고 버그·피드백 요청 (스코프 문제, 변수 미선언 등 지적) | Claude 는 코드를 고치지 않고 피드백만 줌. 내가 직접 고침 | static/app/ondevice/jsonUtil.js |
| 2026-10-22 | Claude (Claude Code) | Day 3: runPromptExpectingJson 설명 요청(구조 분해, temperature·retries·ask 의미) → 내가 쓴 코드 점검 요청 → Claude 가 for 반복문 닫힘 오류와 옛 throw 를 고치고, 재시도 안내문이 쌓이지 않도록 바꿈 | 고쳐서 사용 (함수 뼈대와 나머지는 내가 작성, 오류 수정과 재시도 방식 개선은 Claude) | static/app/ondevice/jsonUtil.js, tests/jsonUtil.test.mjs |
| 2026-10-22 | Claude (Claude Code) | 모델 다운로드 문제 진단: model/ 의 파일이 4.4GB 로 깨져 있어 삭제하고 tools/model/fetch_model.sh 로 다시 받기 시작 | 운영 작업 (코드 아님) | model/ |
| 2026-10-22 | Claude (Claude Code) | 학교 네트워크 관리자가 접속·API 호출을 볼 수 있는지 질문 (프로젝트와 무관한 일반 질문) | 참고만 함 | — |
| 2026-10-23 | Claude (Claude Code) | Day 4: downloadModel 단계 설명 요청 → 내가 쓴 downloadModel 이 표의 흐름과 맞는지 검토 요청 → 줄마다 주석 작성 요청 | 코드는 내가 작성 (Claude 는 검토만). 줄마다 달린 한국어 주석은 Claude 가 추가 | static/app/ondevice/modelLoader.js |
| 2026-10-23 | Claude (Claude Code) | 위 기록들을 AI 사용 보고서에 정리해 달라고 요청 (세션 기록 + git 기록에서 복원) | 복원한 내용을 notes/ai_usage_log.md 와 docs/AI_사용_보고.md 에 반영 | notes/ai_usage_log.md, docs/AI_사용_보고.md |
| 2026-10-15 | Claude (Claude Code) | 워크북 D1 의 표(모델 로그 확인, JSON 케이스 표)가 무슨 뜻인지 설명 요청 | 설명만 받음 (코드 없음). 이후 케이스 표는 Claude 가 채움(위 Day 1 행 참고) | notes/json_cases.md |
| 2026-10-23 | Claude (Claude Code) | 다운로드 화면 문제 2개를 알려 주고 수정 요청: (1) 다운로드 완료 후 "완료" 안내 표시 (2) 안내 문구의 "1.4GB" 를 실제 크기로 | 그대로 사용 — **Claude 가 작성**. index.js 진행률 처리에서 다 받으면 오버레이 문구 변경 + 토스트, index.html 의 "약 1.4GB" 를 config.js 의 MODEL_SIZE_LABEL 로 채우도록 변경, 캐시 방지용 버전 번호 올림 | static/app/ondevice/index.js, static/app/index.html |
| 2026-10-23 | Claude (Claude Code) | 브라우저에 저장된 모델 삭제 방법과 삭제 확인용 콘솔 명령 질문 (Chrome, Firefox) | 설명만 받음. 내가 직접 실행 | — |
| 2026-10-23 | Claude (Claude Code) | 워크북 D4 의 성공 기준 확인용 콘솔 명령과 timing.md 에 시간·메모리를 기록하는 방법 질문. 내가 측정한 값(12.9초/8.4초, 메모리 스크린샷)을 알려 주고 표 입력 요청 | 측정은 내가 직접 함. 표 입력과 D4 메모 문장은 Claude 가 정리해서 입력 | notes/timing.md |
| 2026-10-23 | Claude (Claude Code) | D1~D4 에서 내가 쓴 것들을 면접에서 설명할 수 있게 한 파일(HTML)로 정리 요청 (왜 있는지, 줄별 설명, 문법, 예상 질문) | 그대로 사용 — **Claude 가 작성**. 내가 읽고 직접 설명할 수 있어야 함 | docs/면접_준비_D1-D4.html |
| 2026-10-23 | Claude (Claude Code) | 지금까지의 사용 기록을 모두 AI 로그에 넣어 달라고 요청 | 위 행들과 이 행을 Claude 가 정리해서 입력 | notes/ai_usage_log.md, docs/AI_사용_보고.md |
| 2026-10-23 | Claude (Claude Code) | D8: runPrompt 오류(`conversation.delete is not a function`) 원인 찾기 → createConversation 이 async 라 await 누락, getEngine 싱글톤 변수가 함수 안에 있어 매번 엔진을 새로 만듦, unloadEngine 이 없는 변수 사용 | 그대로 사용 — **Claude 가 수정**. await 추가, 싱글톤을 "만드는 중인 Promise" 저장 방식으로, unloadEngine 다시 작성. 튜터 대화 배열은 preface 에 넣고 마지막 질문만 보내도록, user/assistant 순서 정리(toAlternatingTurns) 추가 | static/app/ondevice/engine.js |
| 2026-10-23 | Claude (Claude Code) | AI 튜터 화면을 Open WebUI 처럼 바꿔 달라고 요청 (왼쪽 메뉴 전체 화면, 생각 모드 표시, 대화 기록 브라우저 저장, 설정에서 삭제, 동그란 버튼) | 그대로 사용 — **Claude 가 작성**. chat.js 새로 작성, engine.js 에 streamPrompt(스트리밍 · 생각 모드) 추가, tutor.js · index.js · index.html · style.css · app.js 수정 | static/app/chat.js, static/app/ondevice/engine.js, static/app/ondevice/tutor.js, static/app/ondevice/index.js, static/app/index.html, static/app/style.css, static/app/app.js |
| 2026-10-23 | Claude (Claude Code) | D9 점검 요청 → Claude 가 문제 지적(cache.put 없음, verifyModelBlob 결과를 객체째 if 로 봄, 캐시 키에 버전 없음, deleteModelCache 미구현) → 고쳐 달라고 요청 | 그대로 사용 — **Claude 가 작성** (TODO(핵심) 함수지만 내가 직접 쓰지 않음). downloadModel 2단계 · isModelCached · deleteModelCache 를 Claude 가 작성하고 headless Chrome 으로 성공 기준 시험(취소 · 지문 일치 · 두 번째 방문 0건 · 삭제). decisions.md D9-1 · D9-2 와 timing.md 해시 검사 값도 Claude 가 기록 | static/app/ondevice/modelLoader.js, notes/decisions.md, notes/timing.md |
