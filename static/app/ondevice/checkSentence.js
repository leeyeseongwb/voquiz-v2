// ★ 직접 구현 — 예문 첨삭. 학생이 단어로 직접 쓴 문장을 AI 가 보고 맞는지 · 고칠 점을 알려 준다.
// 부르는 곳: app.js 의 checkSentence() (플래시카드 뒷면의 "AI 첨삭받기" 버튼)
//
// 돌려줄 모양 (화면이 그대로 씀)
//   { correct: boolean, feedback: string (1~2문장, explainLang 언어), correction: string (틀리면 고친 문장, 맞으면 "") }
// AI 가 실패해도 에러를 던지지 말고 아래 FALLBACK 을 돌려준다 (화면이 안 깨지게).

export const FALLBACK = { correct: false, feedback: '첨삭에 실패했어요. 잠시 후 다시 시도해 주세요.', correction: '' };

/**
 * @param {{word:string, meaning:string, sentence:string, language:string, explainLang:string}} input
 * @returns {Promise<{correct:boolean, feedback:string, correction:string}>}
 */
export async function checkSentence(input) {
  // TODO(핵심): 구현 — 프롬프트 → runPromptExpectingJson → 모양 검사 → 실패면 FALLBACK
  throw new Error('checkSentence 가 아직 구현되지 않았습니다 (static/app/ondevice/checkSentence.js)');
}
