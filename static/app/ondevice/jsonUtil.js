// ★ 직접 구현 — AI 답에서 JSON 만 꺼내기 + 형식이 틀리면 다시 묻기
//
// AI 는 "JSON 만 써" 라고 해도 ```json 으로 감싸거나, 앞뒤에 설명을 붙이거나, 마지막에 쉼표를 남긴다.
// 그대로 JSON.parse 하면 터지니까 한 번 걸러 주는 함수가 필요하다.
// 추출 · 문제 만들기 · 채점 · 첨삭이 전부 이 파일을 거친다.

// ---- v1(VoQuiz/static/app/ai_grade.js)에서 그대로 가져온 코드 ----
// 배열([ ])만 찾고, 결과를 "글자"로 돌려준다. parseModelJson 을 만들 때 출발점으로 쓴다.
// 모델 응답에서 JSON 배열만 추출 (마크다운 코드펜스나 앞뒤 잡텍스트 제거)
export function extractJson(text) { 
    let t = (text || "").replace(/```(?:json)?/gi, "").replace(/```/g, ""); // 코드펜스 제거
    const start = t.indexOf("[");
    if (start === -1) return t.trim();
    // 첫 '['부터 괄호 깊이를 세서 짝 맞는 ']'까지만 추출 (뒤에 붙는 설명/코드의 대괄호는 무시).
    // 문자열 안의 대괄호는 세지 않도록 따옴표 상태를 추적한다.
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < t.length; i++) {
        const c = t[i];
        if (inStr) {
            if (esc) esc = false;
            else if (c === "\\") esc = true;
            else if (c === '"') inStr = false;
        } else if (c === '"') inStr = true;
        else if (c === "[") depth++;
        else if (c === "]" && --depth === 0) { end = i; break; }
    }
    const json = (end === -1) ? t.slice(start) : t.slice(start, end + 1);
    return json.replace(/,\s*([\]}])/g, "$1"); // 후행 콤마 제거 (Gemma가 종종 },] 로 붙임)
}
// ---- v1 코드 끝 ----

/**
 * ★ AI 원문에서 JSON 을 꺼내 파싱한다. 실패하면 null.
 * v1 extractJson 과 다른 점: { } 객체도 찾는다 · 파싱까지 한다 · 실패하면 에러 대신 null.
 * @param {string} raw
 * @returns {any|null}
 */
export function parseModelJson(raw) {
  const text = (raw || "").replace(/```(?:json)?/gi, "");
  const iCurly = text.indexOf("{");
  const iSquare = text.indexOf("[");

  // 둘 다 없으면 JSON 없음
  if (iCurly === -1 && iSquare === -1) return null;

  // 더 먼저 나오는 쪽이 시작점 (-1은 제외)
  const useCurly = iSquare === -1 || (iCurly !== -1 && iCurly < iSquare);
  const start = useCurly ? iCurly : iSquare;
  const open = useCurly ? "{" : "[";
  const close = useCurly ? "}" : "]";

  // 짝 맞추기
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) { end = i; break; }
  }

  let json = end === -1 ? text.slice(start) : text.slice(start, end + 1);
  json = json.replace(/,\s*([\]}])/g, "$1");

  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}


/**
 * ★ AI 에게 묻고 JSON 으로 받는다. 형식이 틀리면 retries 번까지 다시 묻는다. 끝내 실패하면 null.
 * ask 를 바꿔 끼울 수 있게 해 두면 진짜 AI 없이 node 테스트를 할 수 있다 (가짜 AI 주입).
 * @param {string} systemPrompt
 * @param {string} userMessage
 * @param {{temperature?:number, retries?:number, ask?:(system:string, user:string, opts:object)=>Promise<string>}} [options]
 * @returns {Promise<any|null>}
 */
export async function runPromptExpectingJson(systemPrompt, userMessage, options = {}) {
  // temperature (창의도)는 낮게 두어 이상한 답을 주는 것을 방지
  // retries (JSON이 아닌 형식이 들어왔을 때 다시 물어볼 횟수)는 2로 두어, 3번 시도 후에도 실패하면 null 반환 (온디바이스는 느리기에 많이 할 시 시간이 걸린다)
  const { temperature = 0.2, retries = 2, ask } = options;

  // ask가 없으면 engine.js 의 runPrompt 를 쓴다 (import 는 함수 안에서 동적으로)
  let askFn = ask;
  if (ask == null) {
    const { runPrompt } = await import('./engine.js');
    askFn = runPrompt;
  }

  // 재시도 반복문 — 첫 시도는 원래 질문, 재시도부터는 원래 질문 뒤에 안내 문장을 붙인다 (누적되지 않게 매번 새로 만든다)
  const retryMessage = `${userMessage}\n\n방금 답은 JSON 이 아니었다. 설명 없이 JSON 만 다시 써라.`;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const raw = await askFn(systemPrompt, attempt === 0 ? userMessage : retryMessage, { temperature });
    const parsed = parseModelJson(raw);
    if (parsed !== null) return parsed;
  }

  return null; // 끝까지 실패
}
