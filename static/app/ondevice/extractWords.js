// 단어장 PDF → 단어 목록.
//   extractWordsFromFile : 연결 코드 (OCR → 쪽마다 extractWordsFromText → finalizeWords). 완성돼 있음
//   extractWordsFromText : ★ 직접 구현. 한 쪽 글자 → AI → 단어 배열
//   finalizeWords        : ★ 직접 구현. 빈 항목 지우기 · 중복 지우기 · seq 붙이기
//
// 결정: 단어를 "고르지" 않는다. 단어장에 있는 단어는 전부 남기고, 비어 있는 뜻·정의·예문만 AI 가 채운다.
//
// 단어 하나의 모양 (화면·DB·PDF 가 이 이름 그대로 씀)
//   { word, reading, meaning, definition, example, page, seq }
//   reading 은 중국어 병음 같은 발음 (영어는 ""), page 는 원본 쪽 번호, seq 는 1부터 순번

import { extractTextFromFile } from './ocr.js';

/**
 * 파일 하나에서 단어를 뽑는다. (연결 코드)
 * @param {File} file
 * @param {{startPage:number, endPage:number, language:string, meaningLang:string}} opts
 * @param {(percent:number|null, message:string|null, logLine:string|null) => void} report
 * @returns {Promise<object[]>}
 */
export async function extractWordsFromFile(file, opts, report = () => {}) {
  // 1) 글자 읽기: 진행바의 0~30% 를 쓴다
  const pages = await extractTextFromFile(
    file,
    { startPage: opts.startPage, endPage: opts.endPage, lang: opts.language === 'zh' ? 'chi_sim+kor' : 'eng+kor' },
    (pct, msg, line) => report(pct == null ? null : Math.round(pct * 0.3), msg, line),
  );

  // 2) 쪽마다 AI 로 단어 뽑기: 30~95%
  let all = [];
  for (let i = 0; i < pages.length; i++) {
    const { page, text } = pages[i];
    report(30 + Math.round((i / pages.length) * 65), `${page}쪽 단어 정리 중… (${i + 1}/${pages.length})`, null);
    if (!text.trim()) { report(null, null, `⚠️ ${page}쪽: 글자가 없어서 건너뜀`); continue; }
    const words = await extractWordsFromText(text, { language: opts.language, meaningLang: opts.meaningLang, page });
    report(null, null, `✅ ${page}쪽: 단어 ${words?.length ?? 0}개`);
    all = all.concat(words || []);
  }

  // 3) 마무리: 빈 것·중복 지우고 번호 붙이기
  report(97, '마무리 중…', null);
  const result = finalizeWords(all);
  report(100, `단어 ${result.length}개`, null);
  return result;
}

/**
 * ★ 직접 구현 — 글자 한 덩어리(보통 한 쪽)에서 단어를 뽑는다.
 * @param {string} text   ocr.js 가 준 한 쪽 글자
 * @param {{language:string, meaningLang:string, page?:number}} opts
 * @returns {Promise<object[]>}  단어 객체 배열 (page 는 채워서, seq 는 아직 안 붙여도 됨)
 */
export async function extractWordsFromText(text, opts) {
  // TODO(핵심): 프롬프트 만들기 → runPromptExpectingJson → 필드 이름 맞추기 (빈 값은 "")
  throw new Error('extractWordsFromText 가 아직 구현되지 않았습니다 (static/app/ondevice/extractWords.js)');
}

/**
 * ★ 직접 구현 — 여러 쪽에서 모은 단어를 정리한다.
 * @param {object[]} words
 * @returns {object[]}  word 가 빈 항목 없음, 같은 단어 한 번만, seq 1부터 빠짐없이
 */
export function finalizeWords(words) {
  // TODO(핵심): 빈 word 지우기 → "같은 단어" 기준 정해서 중복 지우기 → seq 붙이기
  throw new Error('finalizeWords 가 아직 구현되지 않았습니다 (static/app/ondevice/extractWords.js)');
}
