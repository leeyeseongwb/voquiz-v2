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
