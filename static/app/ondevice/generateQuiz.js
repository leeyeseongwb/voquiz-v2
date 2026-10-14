// ★ 직접 구현 — 단어 목록 → 시험 문제
//
// 형식(format) — 화면의 선택 카드와 1:1
//   fill_meaning     단어 보고 뜻 쓰기 (주관식)          AI 안 씀
//   word_to_meaning  단어 보고 뜻 고르기 (4지선다)       AI 안 씀 — 오답 보기는 단어장의 다른 뜻에서
//   meaning_to_word  뜻 보고 단어 고르기 (4지선다)       AI 안 씀 — 위와 거울
//   toefl            문맥 속 어휘 (4지선다)              AI 씀 — 예문 속 단어와 가장 가까운 뜻
//   sat              정의·유의어 고난도 (4지선다)        AI 씀
//
// 문제 하나의 모양 (화면·DB·PDF 가 이 이름 그대로 씀)
//   { type: 'mc'|'written', question, options: string[4] (mc 만), answer, explanation, word, meaning }
//   answer 는 options 중 하나와 글자까지 똑같아야 한다 (채점이 글자 비교라서)
//   word / meaning 은 "이 문제가 묻는 단어" — 틀린 단어 분석에 쓴다
//   meaningLang 이 'en' 이면 뜻 자리에 영영풀이(definition)를 쓴다

/**
 * ★ 문제 만들기
 * @param {object[]} words  { word, reading, meaning, definition, example, page }
 * @param {string} format   위 형식 중 하나
 * @param {number} count    만들 문항 수
 * @param {{language:string, meaningLang:string, explainLang:string}} opts
 * @param {(percent:number|null, message:string|null, logLine:string|null) => void} report
 * @returns {Promise<object[]>}
 */
export async function generateQuiz(words, format, count, opts, report = () => {}) {
  // TODO(핵심): 구현 — 형식에 따라 makeLocalQuestions / makeAiQuestions 로 나눠 부르기
  throw new Error('generateQuiz 가 아직 구현되지 않았습니다 (static/app/ondevice/generateQuiz.js)');
}

/** ★ Fisher–Yates 로 섞은 새 배열 (원본은 안 바꿈) */
export function shuffle(arr) {
  // TODO(핵심): 구현
  throw new Error('shuffle 이 아직 구현되지 않았습니다 (static/app/ondevice/generateQuiz.js)');
}

/** ★ 문제 하나가 규칙을 지키는지: 보기 4개 · 빈 칸 없음 · 겹치는 보기 없음 · answer 가 보기 안에 */
export function isValidQuestion(q) {
  // TODO(핵심): 구현
  throw new Error('isValidQuestion 이 아직 구현되지 않았습니다 (static/app/ondevice/generateQuiz.js)');
}
