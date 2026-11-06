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
import { runPromptExpectingJson } from './jsonUtil.js';


// 언어 코드 → 프롬프트에 넣을 언어 이름 (AI 는 'ko' 같은 코드보다 이름을 잘 알아듣는다)
const LANG_NAMES = { ko: 'Korean', en: 'English', ja: 'Japanese', zh: 'Chinese', es: 'Spanish', fr: 'French', de: 'German' };

/**
 * 단어 추출 규칙글(system). OCR 글자는 여기 넣지 않고 질문(user)으로 따로 보낸다.
 * v1 PROMPT_EN 에서 가져온 것: "정의가 있으면 그 정의에 맞는 뜻" (bank → 둑). 버린 것: 그림(image) 관련 문장.
 * @param {string} language     단어장 언어 ('en' | 'zh' ...) → word · definition · example 의 언어
 * @param {string} meaningLang  뜻 언어 ('ko' | 'en' ...) → meaning 의 언어
 * @returns {string}
 */
function buildExtractSystem(language, meaningLang) {
  const src = LANG_NAMES[language] || 'English';
  const mean = LANG_NAMES[meaningLang] || 'Korean';
  // 속도: 시간은 AI 가 쓰는 글자(출력 토큰) 수에 거의 비례한다.
  // 그래서 reading 은 중국어일 때만 쓰게 하고 (그 밖은 toText 가 "" 로 채움), 정의 · 예문은 짧게 쓰게 한다.
  const withReading = language === 'zh';
  const readingField = withReading ? '\n- "reading": Pinyin with tone marks (e.g. "xué xí").' : '';
  const example = [
    { word: 'bank', meaning: '둑', definition: 'sloping land beside a river', example: 'We sat on the river bank.' },
    { word: 'abandon', meaning: '버리다', definition: 'to leave something forever', example: 'They abandoned the car.' },
  ].map(({ word, ...rest }) => JSON.stringify(withReading ? { word, reading: '', ...rest } : { word, ...rest }));

  return `You are a dictionary editor. You turn the text of one vocabulary-list page into a JSON array.

[RULES]
1. Keep EVERY vocabulary entry on the page, in the original order. Do not skip, merge, or add words.
2. Only headwords are entries. Titles (e.g. "Day 1 Vocabulary"), page numbers, and list numbers ("1.", "2)") are NOT words. Words inside definitions or example sentences are NOT entries.
3. If the page already has a meaning, definition or example for a word, copy it as is. Only fill in the fields that are missing.
4. "meaning" must fit the definition on the page. Example: word "bank", definition "sloping land beside a river" -> meaning "둑" (not "은행").
5. Keep generated text SHORT. Output ONLY a JSON array. No explanation, no markdown. If there are no words, output [].

[FIELDS] (use exactly these names)
- "word": the headword as written (${src}).${readingField}
- "meaning": a short meaning in ${mean}.
- "definition": a short definition in ${src} (at most 8 words).
- "example": one short example sentence in ${src} (at most 10 words).

[EXAMPLE]
Input:
Day 1 Vocabulary
1. bank - sloping land beside a river
2. abandon
Output:
[${example.join(',\n ')}]`;
}

/** 단어 추출 질문(user): 한 쪽의 OCR 글자 */
function buildExtractUser(text) {
  return `Page text:\n${text}`;
}

/**
 * 파일 하나에서 단어를 뽑는다. (연결 코드)
 * @param {File} file
 * @param {{startPage:number, endPage:number, language:string, meaningLang:string, signal?:AbortSignal}} opts
 *   signal: abort 되면 하던 일을 멈추고 AbortError 를 던진다 (화면의 '취소' 버튼)
 * @param {(percent:number|null, message:string|null, logLine:string|null) => void} report
 * @returns {Promise<object[]>}
 */
export async function extractWordsFromFile(file, opts, report = () => {}) {
  const { signal } = opts;
  // 1) 글자 읽기: 진행바의 0~30% 를 쓴다
  const pages = await extractTextFromFile(
    file,
    { startPage: opts.startPage, endPage: opts.endPage, lang: opts.language === 'zh' ? 'chi_sim+kor' : 'eng+kor', signal },
    (pct, msg, line) => report(pct == null ? null : Math.round(pct * 0.3), msg, line),
  );

  // 2) AI 준비: 이번 접속에서 처음이면 모델(약 3GB)을 그래픽 메모리에 올린다. 진행바가 30% 에서 오래 멈추는 첫 번째 이유
  const { getEngine, isEngineLoaded, untilAborted } = await import('./engine.js');
  if (!isEngineLoaded()) {
    report(30, 'AI 모델을 메모리에 올리는 중… (이번 접속에서 처음 한 번, 수십 초)', '🧠 AI 모델을 그래픽 메모리에 올려요 (이번 접속에서 처음 한 번만)');
    const t0 = performance.now();
    await untilAborted(getEngine(), signal); // 취소해도 엔진은 마저 올린다 (다음에 바로 쓰게). 기다리기만 그만둔다
    report(null, null, `🧠 AI 준비 끝 · ${((performance.now() - t0) / 1000).toFixed(1)}초`);
  }

  // 3) 쪽마다 AI 로 단어 뽑기: 30~95%. 쪽 하나가 끝나야 진행바가 오른다 (쪽마다 수십 초)
  let all = [];
  for (let i = 0; i < pages.length; i++) {
    signal?.throwIfAborted();
    const { page, text } = pages[i];
    report(30 + Math.round((i / pages.length) * 65), `${page}쪽 단어 정리 중… (${i + 1}/${pages.length})`, null);
    if (!text.trim()) { report(null, null, `⚠️ ${page}쪽: 글자가 없어서 건너뜀`); continue; }
    const t0 = performance.now(); // 쪽마다 걸린 시간 (timing.md 에 옮겨 적기)
    const words = await extractWordsFromText(text, { language: opts.language, meaningLang: opts.meaningLang, page, signal });
    const sec = ((performance.now() - t0) / 1000).toFixed(1);
    report(null, null, `✅ ${page}쪽: 단어 ${words?.length ?? 0}개 · ${sec}초`);
    all = all.concat(words || []);
  }

  // 4) 마무리: 빈 것·중복 지우고 번호 붙이기
  report(97, '마무리 중…', null);
  const result = finalizeWords(all);
  report(100, `단어 ${result.length}개`, null);
  return result;
}

/**
 * ★ 직접 구현 — 글자 한 덩어리(보통 한 쪽)에서 단어를 뽑는다.
 * @param {string} text   ocr.js 가 준 한 쪽 글자
 * @param {{language:string, meaningLang:string, page?:number, signal?:AbortSignal}} opts
 * @returns {Promise<object[]>}  단어 객체 배열 (page 는 채워서, seq 는 아직 안 붙여도 됨)
 */
export async function extractWordsFromText(text, opts) {
  // 프롬프트 가지고 AI 호출. 몇 번 물었는지 센다 (JSON 이 깨져 다시 물으면 그만큼 느려진다)
  // opts.ask 로 가짜 AI 를 넣으면 node 테스트도 된다 (generateQuiz 와 같은 방식)
  let calls = 0;
  const ask = async (system, user, o) => {
    calls++;
    const askFn = opts.ask ?? (await import('./engine.js')).runPrompt;
    return askFn(system, user, { ...o, signal: opts.signal }); // 취소 신호를 AI 질문까지 넘긴다
  };
  const out = await runPromptExpectingJson(buildExtractSystem(opts.language, opts.meaningLang), buildExtractUser(text), { temperature: 0, ask });
  if (calls > 1) console.warn(`extractWordsFromText: ${opts.page}쪽은 JSON 이 깨져서 ${calls}번 물었음 (느려지는 원인)`);

  // 배열인지 아닌지 체크 - 배열 아니면 []
  if (!Array.isArray(out)) {
    console.error('extractWordsFromText: AI 출력이 배열이 아님', out);
    return [];
  }

  // 항목마다 6개 칸을 글자로 (글자가 아니면 "", 앞뒤 공백 정리). null · 글자처럼 객체가 아닌 항목은 버림
  const words = out
    .filter(item => item && typeof item === 'object')
    .map(item => ({
      word: stripListNumber(toText(item.word)),
      reading: toText(item.reading),
      meaning: toText(item.meaning),
      definition: toText(item.definition),
      example: toText(item.example),
      page: Number(opts.page) || 0,
    }));

  // 프롬프트 규칙을 AI 가 어길 때를 대비한 코드 검사: 제목 · 번호뿐인 항목, 원문에 없는 단어(지어낸 단어)는 버린다
  const kept = [];
  for (const w of words) {
    if (!w.word) continue;
    if (isHeading(w.word)) { console.warn(`extractWordsFromText: ${opts.page}쪽 제목/번호라서 뺌:`, w.word); continue; }
    if (!appearsIn(w.word, text)) { console.warn(`extractWordsFromText: ${opts.page}쪽 원문에 없어서 뺌:`, w.word); continue; }
    kept.push(w);
  }
  return kept;
}

/** AI 가 준 값 → 글자. 글자가 아니면(숫자 · 배열 · undefined) "" */
function toText(v) {
  return typeof v === 'string' ? v.trim() : '';
}

/** 단어 앞에 붙은 목록 번호를 뗀다: "1. abandon" · "2) bank" · "(3) mitigate" → 단어만. "3D" 처럼 번호 뒤에 구분이 없으면 그대로 */
export function stripListNumber(word) {
  return word.replace(/^\(?\d{1,4}(?:[.)\]:]|\s)\s*/, '').trim();
}

/**
 * 단어가 아니라 제목 · 번호인지.
 *   "Day 1 Vocabulary" · "Unit 3" · "Lesson 2 Words" · "p. 12" · "第1课" · "12" · "—"
 * "vocabulary" 한 단어는 진짜 표제어일 수 있어서 남긴다 (여러 단어일 때만 제목으로 본다).
 * "words" 는 "in other words" 같은 표현이 있어서 제목 단어로 보지 않는다.
 */
export function isHeading(word) {
  const w = word.trim();
  if (/^[\d\s\p{P}\p{S}]*$/u.test(w)) return true;                                        // 숫자 · 기호뿐 (쪽 번호 등)
  if (/^(day|unit|chapter|lesson|week|part|section|test|page|p\.)\s*\d+/i.test(w)) return true; // Day 1 · Unit 3 · p. 12
  if (/\s/.test(w) && /\b(vocabulary|word\s?list)\b/i.test(w)) return true;             // Vocabulary List · Word List 2
  if (/^第\s*[\d一二三四五六七八九十百]+\s*[课課章单單元天]/.test(w)) return true;           // 第1课 · 第三章
  return false;
}

// OCR 이 자주 헷갈리는 글자를 같게 보고, 글자(문자)만 남겨 비교한다. AI 가 OCR 오타를 고쳐 썼어도 원문과 맞게 하려고.
function looseText(s) {
  return s.toLowerCase().replace(/rn/g, 'm').replace(/[1|!]/g, 'l').replace(/0/g, 'o').replace(/[^\p{L}]/gu, '');
}

/** 단어가 그 쪽 원문(text)에 있는지. 띄어쓰기 · 문장부호 · 대소문자 · OCR 혼동(l↔1, rn↔m, 0↔o)은 무시 */
export function appearsIn(word, text) {
  const w = looseText(word);
  return !w || looseText(text).includes(w);
}

/** 같은 단어 기준 키: 앞뒤 공백 빼고 소문자 */
function wordKey(w) {
  return toText(w.word).toLowerCase();
}

/**
 * ★ 직접 구현 — 여러 쪽에서 모은 단어를 정리한다.
 * @param {object[]} words
 * @returns {object[]}  word 가 빈 항목 없음, 같은 단어 한 번만, seq 1부터 빠짐없이
 */
export function finalizeWords(words) {
  // word 빈 것 제거
  const nonEmpty = words.filter(w => w && wordKey(w) !== '');

  // word 중복 제거 (앞에 있는 것 우선). 앞의 것에 빈 칸이 있으면 뒤의 것으로 채운다
  // Map 은 넣은 순서를 지키므로 원래 단어 순서가 그대로 남는다
  const byKey = new Map();
  for (const w of nonEmpty) {
    const key = wordKey(w);
    const first = byKey.get(key);
    if (!first) {
      byKey.set(key, { ...w, word: toText(w.word) });
      continue;
    }
    for (const field of ['reading', 'meaning', 'definition', 'example']) {
      if (!first[field] && w[field]) first[field] = w[field];
    }
  }

  // seq 붙이기
  return [...byKey.values()].map((w, i) => ({ ...w, seq: i + 1 }));
}
