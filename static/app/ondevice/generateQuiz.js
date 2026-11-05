// ★ 직접 구현 — 단어 목록 → 시험 문제
//
// 형식(format) — 화면의 선택 카드와 1:1
//   fill_meaning     단어 보고 뜻 쓰기 (주관식)          AI 안 씀
//   word_to_meaning  단어 보고 뜻 고르기 (4지선다)       AI 안 씀 — 오답 보기는 단어장의 다른 뜻에서
//   meaning_to_word  뜻 보고 단어 고르기 (4지선다)       AI 안 씀 — 위와 거울
//   toefl            문단 속 빈칸 철자 채우기            AI 씀 — 2026 개정 Complete the Words (아래 TOEFL 부분)
//   sat              문맥 속 어휘: 빈칸 · 밑줄 (4지선다)  AI 씀 — 단어 하나 = 문단 하나 = 문항 하나
//
// 문제 하나의 모양 (화면·DB·PDF 가 이 이름 그대로 씀)
//   { type: 'mc'|'written', question, options: string[4] (mc 만), answer, explanation, word, meaning }
//   toefl 만 더: grading: 'exact' (뜻 말고 철자로 채점) · passage: { id, text, blank } (문단째 그리기)
//   answer 는 options 중 하나와 글자까지 똑같아야 한다 (채점이 글자 비교라서)
//   word / meaning 은 "이 문제가 묻는 단어" — 틀린 단어 분석에 쓴다
//   meaningLang 이 'en' 이면 뜻 자리에 영영풀이(definition)를 쓴다

import { runPromptExpectingJson } from './jsonUtil.js';

/**
 * ★ 문제 만들기
 * @param {object[]} words  { word, reading, meaning, definition, example, page }
 * @param {string} format   위 형식 중 하나
 * @param {number} count    만들 문항 수
 * @param {{language:string, meaningLang:string, explainLang:string, difficulty?:'easy'|'normal'|'hard',
 *          satMode?:'mix'|'blank'|'underline', ask?:Function}} opts
 *        difficulty 는 toefl 만, satMode 는 sat 만 씀. ask 는 테스트용 가짜 AI (runPromptExpectingJson 에 그대로 넘김)
 * @param {(percent:number|null, message:string|null, logLine:string|null) => void} report
 * @returns {Promise<object[]>}
 */
export async function generateQuiz(words, format, count, opts, report = () => {}) {
  // 뜻 자리에 쓸 글. 영영풀이(en)인데 definition 이 비어 있으면 한국어 뜻(meaning)으로 대신한다
  const meaningOf = (w) => (opts.meaningLang === 'en' && w.definition) ? w.definition : w.meaning;
  const filled = (s) => typeof s === 'string' && s.trim() !== ''; // 비어 있지 않은 글자인지

  // fill_meaning 은 단어 수보다 많이 달라고 하면? → 단어를 섞어서 반복해서 쓴다
  if (format === 'fill_meaning') {
    const qs = [];
    words = shuffle(words);
    for (let i = 0; i < count; i++) {
      const w = words[i % words.length];
      let q = {
        type: 'written',
        question: w.word,
        answer: meaningOf(w),
        explanation: w.example || '',
        word: w.word,
        meaning: meaningOf(w),
      };
      if (!isValidQuestion(q)) {
        report(null, `❌ fill_meaning: ${JSON.stringify(q)}`, null);
        throw new Error('Invalid question');
      }
      qs.push(q);
      report(Math.round((i + 1) / count * 100), `${i + 1} / ${count} 문항`, null);
    }
    return qs;
  }

  // word_to_meaning / meaning_to_word 은 단어 수보다 많이 달라고 하면? → 단어를 섞어서 반복해서 쓴다
  if (format === 'word_to_meaning' || format === 'meaning_to_word') {
    // 4지선다는 뜻이 서로 다른 단어가 4개 이상 있어야 정답 1 + 오답 3 을 만들 수 있다 (decisions.md D10)
    if (new Set(words.map(meaningOf).filter(filled)).size < 4) {
      throw new Error('4지선다 문제는 뜻이 서로 다른 단어가 4개 이상 있어야 만들 수 있어요.');
    }
    const qs = [];
    words = shuffle(words); // 반복문에 들어가기전 섞어서 겹치는 문제를 줄이기
    for (let i = 0; i < count; i++) {
      const w = words[i % words.length];
      const answerMeaning = meaningOf(w);
      // 오답 후보: 정답 단어가 아니고, 뜻이 정답 뜻과 다른 단어들 (뜻이 같으면 정답이 두 개가 된다)
      const others = words.filter(x => x.word !== w.word && meaningOf(x) !== answerMeaning);
      let q;
      if (format === 'word_to_meaning') {
        // 빈 글 거르기 → Set 으로 같은 뜻 하나로 → 섞어서 앞에서 3개
        const pool = [...new Set(others.map(meaningOf).filter(filled))];
        if (pool.length < 3) {
          report(null, `❌ word_to_meaning: ${w.word} 의 오답 보기가 3개가 안 돼요`, null);
          throw new Error(`"${w.word}" 의 오답 보기를 3개 만들 수 없어요 (뜻이 다른 단어 부족).`);
        }
        q = {
          type: 'mc',
          question: w.word,
          options: shuffle([...shuffle(pool).slice(0, 3), answerMeaning]),
          answer: answerMeaning,
          explanation: w.example || '',
          word: w.word,
          meaning: answerMeaning,
        };
      } else { // meaning_to_word
        const pool = [...new Set(others.map(x => x.word).filter(filled))];
        if (pool.length < 3) {
          report(null, `❌ meaning_to_word: ${w.word} 의 오답 보기가 3개가 안 돼요`, null);
          throw new Error(`"${w.word}" 의 오답 보기를 3개 만들 수 없어요 (뜻이 다른 단어 부족).`);
        }
        q = {
          type: 'mc',
          question: answerMeaning,
          options: shuffle([...shuffle(pool).slice(0, 3), w.word]),
          answer: w.word,
          explanation: w.example || '',
          word: w.word,
          meaning: answerMeaning,
        };
      }
      if (!isValidQuestion(q)) {
        report(null, `❌ ${format}: ${JSON.stringify(q)}`, null);
        throw new Error('Invalid question');
      }
      qs.push(q);
      report(Math.round((i + 1) / count * 100), `${i + 1} / ${count} 문항`, null);
    }
    return qs;
  }

  if (format === 'toefl') return generateToefl(words, count, opts, report, meaningOf);
  if (format === 'sat') return generateSat(words, count, opts, report, meaningOf);
  throw new Error(`모르는 문제 형식이에요: ${format}`);
}

// ---- TOEFL (2026.1 개정 Complete the Words) ----
// AI 가 단어 여러 개로 학술 문단 하나를 쓰고, 코드가 그 단어들의 뒷글자를 가린다. 빈칸 하나 = 문항 하나.
// 같은 문단의 빈칸들은 연속된 문항이고 passage { id, text, blank } 를 함께 가진다 (시험 화면이 문단째로 그림).
// 가리기를 AI 에게 안 맡기는 이유: 작은 모델은 토큰 단위로 읽어서 글자 수를 자주 틀린다.
// 채점은 뜻 비교가 아니라 철자 비교라서 grading: 'exact' (gradeExam 이 AI 없이 글자 비교).

// 난이도: 문단 하나에 넣을 단어 수 · 보여 줄 앞글자 수(n = 단어 길이) · 문장 수준
export const TOEFL_LEVELS = {
  easy:   { perPassage: 5, shown: (n) => Math.ceil(n / 2), style: 'Use clear, simple sentences with strong context clues for each word.' },
  normal: { perPassage: 7, shown: (n) => Math.floor(n / 3), style: 'Write like a university textbook.' },
  hard:   { perPassage: 9, shown: () => 1, style: 'Write like a research article. Context clues can be subtle.' },
};

// 문단 만들기의 규칙글(system). 자세한 규칙은 user 글에 (길면 작은 AI 가 JSON 대신 설명을 씀)
const TOEFL_SYSTEM = 'You write short academic paragraphs for vocabulary tests. Reply with only a JSON object, no explanation.';

// batch: [{ word, meaning }, ...]  meaning 은 뜻이 여러 개인 단어를 단어장의 뜻으로 쓰게 하려고 같이 보낸다
export function buildToeflPrompt(batch, level = 'normal') {
  return `You are an English teacher making a TOEFL "Complete the Words" passage for Korean students.
Write ONE academic paragraph on a single topic that uses every word in [Words].

[Words] ${JSON.stringify(batch)}

[Rules]
1. Use each "word" EXACTLY as written. Do not change its form (no -s, -ed, -ing, -ly).
2. Use each word only once.
3. Use each word with its given "meaning".
4. ${TOEFL_LEVELS[level].style}
5. About ${batch.length * 15} words. Plain text only: do NOT bold, underline, quote, or blank out the words.

[Example]
[Words] [{"word": "abundant", "meaning": "풍부한"}, {"word": "migrate", "meaning": "이동하다"}]
[Output] {"paragraph": "Tropical rainforests provide abundant food for many animals throughout the year. In drier regions, however, some species must migrate long distances when the seasons change."}

[Output] {"paragraph": "..."}
`;
}

// arr 를 size 개 안팎의 묶음으로 고르게 나눈다 (12개를 7개씩 → 6 · 6, 마지막 묶음만 작아지지 않게)
function splitEven(arr, size) {
  const n = Math.ceil(arr.length / size);
  const groups = [];
  for (let g = 0, at = 0; g < n; g++) {
    const len = Math.ceil((arr.length - at) / (n - g));
    groups.push(arr.slice(at, at + len));
    at += len;
  }
  return groups;
}

// 문단에서 단어가 통째로(대소문자 무시) 정확히 한 번 나오는 위치. 없거나 두 번 이상이면 -1
// word 는 영어 글자만이라 정규식에 그대로 넣어도 된다 (generateToefl 에서 거름)
function findOnce(text, word) {
  const hits = [...text.matchAll(new RegExp(`\\b${word}\\b`, 'gi'))];
  return hits.length === 1 ? hits[0].index : -1;
}

/**
 * AI 문단 하나 → 그 문단의 문항들 (문단에 나오는 순서대로). 문단에 제대로 못 들어간 단어는 missed 로.
 * 가린 글은 글자를 '_' 로 바꾸기만 해서 원래 글과 길이가 같다 → 같은 위치로 문장을 잘라 쓸 수 있다.
 */
export function buildPassage(paragraph, group, level, passageId, meaningOf) {
  // 굵게(**) 같은 마크다운은 떼고 공백 정리. '_' 가 남아 있으면 빈칸과 헷갈리니 문단 전체를 버린다
  const text = String(paragraph ?? '').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
  if (!text || text.includes('_')) return { questions: [], missed: group };

  const hits = [];
  const missed = [];
  for (const w of group) {
    const word = w.word.trim();
    const at = findOnce(text, word);
    if (at < 0) missed.push(w); // 안 썼거나, 형태를 바꿨거나(abandoned), 두 번 썼다
    else hits.push({ w, word, at });
  }
  hits.sort((a, b) => a.at - b.at);

  // 앞글자 몇 개만 남기고 가리기. 적어도 한 글자는 보이고 한 글자는 가린다
  let masked = text;
  for (const h of hits) {
    const len = h.word.length;
    const shown = Math.min(Math.max(TOEFL_LEVELS[level].shown(len), 1), len - 1);
    masked = masked.slice(0, h.at + shown) + '_'.repeat(len - shown) + masked.slice(h.at + len);
  }

  // 문장 단위로 자르기 (미리보기 · PDF · 결과 화면은 문항 하나만 보여 주니까 그 빈칸이 있는 문장만)
  const sentences = [...masked.matchAll(/[^.!?]+[.!?]*\s*/g)].map(m => ({ start: m.index, end: m.index + m[0].length }));
  const sentenceAt = (at) => sentences.find(s => at >= s.start && at < s.end) ?? { start: 0, end: text.length };

  const questions = hits.map((h, k) => {
    const s = sentenceAt(h.at);
    const meaning = meaningOf(h.w);
    return {
      type: 'written',
      grading: 'exact',
      question: masked.slice(s.start, s.end).trim(),
      answer: h.word,
      explanation: `${text.slice(s.start, s.end).trim()} (${h.word}: ${meaning})`,
      word: h.word,
      meaning,
      passage: { id: passageId, text: masked, blank: k },
    };
  });
  return { questions, missed };
}

async function chooseWords(words, count, opts, report, meaningOf) {
  // 영어 글자로만 된 단어 · 같은 단어는 한 번 (띄어쓰기 · 하이픈이 있는 단어는 글자 칸으로 가리기 어려워서 뺀다)
  const seen = new Set();
  const pool = shuffle(words).filter(w => {
    const key = String(w.word ?? '').trim().toLowerCase();
    if (!/^[a-z]{2,}$/.test(key) || !meaningOf(w) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!pool.length) throw new Error('문제로 낼 수 있는 단어가 없어요 (띄어쓰기 · 기호 없는 영어 단어만 돼요).');
  // 진행률은 그대로 두고 안내만 (100 을 넣으면 시작하자마자 막대가 끝까지 찼다가 돌아간다)
  if (pool.length < count) report(null, `문제로 낼 수 있는 단어가 ${pool.length}개뿐이에요.`, null);
  return pool;
}

async function generateToefl(words, count, opts, report, meaningOf) {
  const level = TOEFL_LEVELS[opts.difficulty] ? opts.difficulty : 'normal';

  // 문단에 넣을 단어 결정. 단어 수가 count 보다 적으면 있는 만큼만 (반복해서 쓰지 않는다)
  const pool = await chooseWords(words, count, opts, report, meaningOf);

  const qs = [];
  let passageId = 0;
  let todo = pool.slice(0, count);
  // 1판: 전부. 2판: 1판에서 문단에 제대로 못 들어간 단어로 한 번 더. 그래도 모자라면 있는 만큼만
  for (let round = 0; round < 2 && todo.length; round++) {
    const missedAll = [];
    for (const group of splitEven(todo, TOEFL_LEVELS[level].perPassage)) {
      const batch = group.map(w => ({ word: w.word.trim(), meaning: meaningOf(w) }));
      const out = await runPromptExpectingJson(TOEFL_SYSTEM, buildToeflPrompt(batch, level), { temperature: 0.3, ask: opts.ask });
      let { questions, missed } = buildPassage(out?.paragraph, group, level, passageId, meaningOf);
      // 하나라도 검사를 못 넘으면 문단째 버린다 (빈칸 k 번 ↔ 문단의 k 번째 '_' 묶음 짝이 어긋나니까)
      if (!questions.every(isValidQuestion)) {
        report(null, null, `❌ 문단 검사 실패: ${JSON.stringify(questions)}`);
        questions = [];
        missed = group;
      }
      if (questions.length) {
        qs.push(...questions);
        passageId++;
      }
      missedAll.push(...missed);
      report(Math.round(Math.min(qs.length / count, 1) * 100), `${qs.length} / ${count} 빈칸 · 문단 ${passageId}개`,
        `문단: ${questions.length}/${group.length} 단어 통과${missed.length ? ` · 못 씀: ${missed.map(w => w.word).join(', ')}` : ''}`);
    }
    todo = missedAll;
  }

  if (!qs.length) throw new Error('TOEFL 문단을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
  if (qs.length < count) report(100, `${qs.length} / ${count} 빈칸 (일부 단어는 문단에 못 넣었어요)`, null);
  return qs;
}

// ---- SAT (Digital SAT Words in Context) ----
// 단어 하나 = 짧은 학술 문단 하나 = 4지선다 한 문항.
//   blank      문단의 단어를 코드가 ______ 로 바꾸고 "가장 알맞은 단어는?" — 정답은 그 단어 자체
//   underline  단어는 그대로 두고 "문맥상 이 단어의 뜻과 가장 가까운 것은?" — 정답은 AI 가 준 유의어
// AI 는 형식(blank · underline)을 모른 채 모든 단어에 같은 것(문단 · 유의어 1 · 오답 3 · 해설)만 쓴다.
// 형식마다 정답 규칙을 다르게 주었더니 작은 모델이 섞어 썼다 (빈칸형에 유의어, 밑줄형에 단어 자신 — 실측 9개 중 4개 실패).
// 형식 · 빈칸 · 질문 문장 · 보기 섞기는 코드가 한다. 오답 3개는 두 형식에 똑같이 쓴다 (품사가 같고 이 문맥에서 틀린 말).

// 문항 질문 문장 (실제 SAT 문구 그대로)
export const SAT_QUESTION = {
  blank: 'Which choice completes the text with the most logical and precise word or phrase?',
  underline: (word) => `As used in the text, what does the word "${word}" most nearly mean?`,
};

// 해설 언어 (explainLang 코드 → 프롬프트에 쓸 이름)
const EXPLAIN_LANG_NAMES = { ko: 'Korean', en: 'English', ja: 'Japanese', zh: 'Chinese' };

// SAT 문항 만들기의 규칙글(system). 자세한 규칙은 user 글에 (길면 작은 AI 가 JSON 대신 설명을 씀)
const SAT_SYSTEM = 'You write SAT reading and writing vocabulary questions. Reply with only a JSON array, no explanation.';

// batch: [{ word, meaning }, ...]  — 형식(mode)은 보내지 않는다 (위 설명)
export function buildSatPrompt(batch, explainLang = 'ko') {
  const lang = EXPLAIN_LANG_NAMES[explainLang] ?? 'Korean';
  return `You are an English teacher writing Digital SAT "Words in Context" questions for Korean students.
For each item in [Data], write ONE short academic paragraph that uses "word" with the given "meaning". Then give one synonym and three wrong choices.

[Data] ${JSON.stringify(batch)}

[Rules]
1. Topic: a subject that appears on the SAT (biology, chemistry, physics, history, economics, literature, art).
2. 40 to 70 words, formal academic tone, 2 or 3 sentences.
3. Use "word" EXACTLY as written and exactly ONCE. Do not change its form (no -s, -ed, -ing, -ly). Do not repeat it.
4. Write "word" normally. Do NOT underline, bold, quote, or blank it out.
5. The context must make the meaning of "word" clear.
6. "synonym": ONE different English word that could replace "word" in this paragraph without changing the meaning.
7. "distractors": 3 English words with the same part of speech and form as "word". Each must sound possible but be clearly wrong in this paragraph. They must not be synonyms of "word".
8. "explanation": one short sentence in ${lang} explaining what "word" means in this paragraph.

[Example]
[Data] [{"word": "corroborate", "meaning": "확증하다"}, {"word": "novel", "meaning": "새로운"}]
[Output]
[{"word": "corroborate", "paragraph": "Geologists once proposed that a single massive flood carved the canyon. The idea was doubted at first, but sediment samples collected decades later helped corroborate it: the layers of debris matched one sudden event rather than slow erosion.", "synonym": "confirm", "distractors": ["undermine", "postpone", "imitate"], "explanation": "새 증거가 처음의 가설을 뒷받침했으므로 '확증하다'의 뜻이다."},
 {"word": "novel", "paragraph": "Instead of relying on chemical fertilizers, the researchers tested a novel approach: adding soil bacteria that help crops absorb nitrogen from the air. Early field trials suggest the method could lower costs for farmers.", "synonym": "innovative", "distractors": ["fictional", "lengthy", "customary"], "explanation": "기존 방식 대신 처음 시도한 방법이므로 '새로운'의 뜻이다."}]

[Output] JSON array, same length and order as [Data]:
[{"word": "...", "paragraph": "...", "synonym": "...", "distractors": ["...", "...", "..."], "explanation": "..."}]
`;
}

// SAT 보기 하나: 영어 단어나 짧은 구 (한글 · 숫자 · 기호가 든 보기는 거른다)
const SAT_OPTION = /^[A-Za-z][A-Za-z '-]*$/;

/**
 * AI 가 준 항목 하나(o) → SAT 문항 하나. 검사를 못 넘으면 q 는 null 이고 reason 에 이유.
 * underline 인데 유의어를 쓸 수 없으면, fallback 이 true 일 때 AI 를 다시 부르지 않고 같은 문단 · 오답으로 blank 를 만든다
 * (그때 fellBack 에 underline 이 안 된 이유). AI 의 날것(o)에는 type · question · options 가 없어서 isValidQuestion 은 문항을 다 만든 뒤에 돌린다.
 */
export function buildSatQuestion(o, w, mode, meaningOf, { fallback = true } = {}) {
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fail = (reason) => ({ q: null, reason });
  const word = w.word.trim();
  const lower = word.toLowerCase();

  const paragraph = clean(String(o?.paragraph ?? '').replace(/\*\*|__/g, ''));
  const at = findOnce(paragraph, word);
  if (at < 0) {
    const n = paragraph ? [...paragraph.matchAll(new RegExp(`\\b${word}\\b`, 'gi'))].length : 0;
    return fail(n > 1 ? `문단에 단어가 ${n}번 나옴` : '문단에 단어가 그대로 없음 (안 썼거나 형태를 바꿈)');
  }
  const distractors = Array.isArray(o.distractors) ? o.distractors.map(clean) : [];
  if (distractors.length !== 3) return fail('오답이 3개가 아님');

  const meaning = meaningOf(w);
  // 정답 하나로 문항을 만들어 본다. blank 의 정답은 대상 단어 그대로, underline 은 유의어
  const make = (m) => {
    const answer = m === 'blank' ? word : clean(o.synonym);
    const options = [answer, ...distractors];
    if (!options.every(s => SAT_OPTION.test(s))) return fail(`영어가 아닌 보기: ${options.join(' / ')}`);
    if (new Set(options.map(s => s.toLowerCase())).size !== 4) return fail(`겹치는 보기: ${options.join(' / ')}`); // isValidQuestion 은 대소문자를 구분해서 따로
    // underline 은 "이 단어의 뜻은?" 이라 보기에 단어 자신이 들어가면 안 된다 (정답 · 오답 모두)
    if (m === 'underline' && options.some(s => s.toLowerCase().includes(lower))) return fail(`보기에 대상 단어가 들어감: ${options.join(' / ')}`);
    const text = m === 'blank' ? paragraph.slice(0, at) + '______' + paragraph.slice(at + word.length) : paragraph;
    const q = {
      type: 'mc',
      question: `${text}\n\n${m === 'blank' ? SAT_QUESTION.blank : SAT_QUESTION.underline(word)}`,
      options: shuffle(options), // AI 는 정답을 첫 칸에 두니까 다시 섞기
      answer,
      explanation: clean(o.explanation) || `${word}: ${meaning}`,
      word,
      meaning,
    };
    return isValidQuestion(q) ? { q, reason: null } : fail('문항 규칙 검사 실패');
  };

  const first = make(mode);
  if (first.q || mode === 'blank' || !fallback) return first;
  const asBlank = make('blank');
  return asBlank.q ? { ...asBlank, fellBack: first.reason } : first;
}

async function generateSat(words, count, opts, report, meaningOf) {
  // 단어 고르기 — generateToefl 의 pool 만드는 부분과 같아 함수로 빼서 사용
  const pool = await chooseWords(words, count, opts, report, meaningOf);
  // 형식: opts.satMode 가 'blank' · 'underline' 이면 그것만, 아니면 섞기 (실제 SAT 처럼 빈칸형 2 : 밑줄형 1)
  const modeOf = (i) => (opts.satMode === 'blank' || opts.satMode === 'underline') ? opts.satMode : (i % 3 === 2 ? 'underline' : 'blank');
  // 섞기일 때만 밑줄형 → 빈칸형으로 살린다 (밑줄형만 고른 사람에게 빈칸형을 주면 안 됨)
  const fallback = opts.satMode !== 'underline';

  const qs = [];
  // mode 는 단어마다 정해 두고 2판에서도 같은 mode 로 다시 요청
  let todo = pool.slice(0, count).map((w, i) => ({ w, mode: modeOf(i) }));
  // 1판: 전부. 2판: 1판에서 검사를 못 넘은 단어로 한 번 더. 그래도 모자라면 있는 만큼만
  for (let round = 0; round < 2 && todo.length; round++) {
    const missedAll = [];
    // 3개씩: SAT 는 단어마다 문단 · 보기 · 해설이 따로라 출력이 길다 (많이 묶으면 JSON 이 잘리거나 깨지기 쉬움)
    const groups = splitEven(todo, 3);
    for (const [g, group] of groups.entries()) {
      // AI 한 번에 10초 넘게 걸리니, 기다리는 동안 무엇을 하는지 먼저 알린다
      report(null, `${qs.length} / ${count} 문항 · ${round ? '다시 만드는 중' : '만드는 중'} (묶음 ${g + 1}/${groups.length})`, null);
      const batch = group.map(({ w }) => ({ word: w.word.trim(), meaning: meaningOf(w) }));
      const started = Date.now();
      const out = await runPromptExpectingJson(SAT_SYSTEM, buildSatPrompt(batch, opts.explainLang), { temperature: 0.3, ask: opts.ask });
      if (!Array.isArray(out)) report(null, null, `❌ SAT: AI 답이 JSON 배열이 아님 ${JSON.stringify(out)}`);
      const items = Array.isArray(out) ? out : [];

      // 개수 · 순서는 믿지 않고 word 로 짝을 찾는다 (하나가 빠져도 나머지는 살린다)
      const missed = [];
      for (const item of group) {
        const o = items.find(x => String(x?.word ?? '').trim().toLowerCase() === item.w.word.trim().toLowerCase());
        const { q, reason, fellBack } = o ? buildSatQuestion(o, item.w, item.mode, meaningOf, { fallback }) : { q: null, reason: 'AI 답에 이 단어가 없음' };
        if (q) {
          qs.push(q);
          if (fellBack) report(null, null, `↪ SAT ${item.w.word}: 밑줄형 대신 빈칸형 (${fellBack})`);
        } else {
          missed.push(item);
          report(null, null, `❌ SAT ${item.w.word} (${item.mode}): ${reason}`);
        }
      }
      missedAll.push(...missed);
      report(Math.round(Math.min(qs.length / count, 1) * 100), `${qs.length} / ${count} 문항`,
        `묶음: ${group.length - missed.length}/${group.length} 단어 통과 · ${((Date.now() - started) / 1000).toFixed(1)}초`);
    }
    todo = missedAll;
  }

  if (!qs.length) throw new Error('SAT 문항을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
  if (qs.length < count) report(100, `${qs.length} / ${count} 문항 (일부 단어는 검사를 못 넘었어요)`, null);
  return qs;
}

/** ★ Fisher–Yates 로 섞은 새 배열 (원본은 안 바꿈) */
export function shuffle(arr) {
  // Fisher-Yates Shuffle
  const l = [...arr];
  const n = l.length;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

/** ★ 문제 하나가 규칙을 지키는지: 보기 4개 · 빈 칸 없음 · 겹치는 보기 없음 · answer 가 보기 안에 */
export function isValidQuestion(q) {
  if (q.type === 'mc') { // MCQ일 떄
    if (!q.options || q.options.length !== 4) return false; // 보기가 4개인지 확인
    if (!q.options.every(o => typeof o === 'string' && o.trim() !== '')) return false; // 빈 보기 · 공백만 있는 보기 없는지 확인
    const uniqueOptions = new Set(q.options); // 다른 4개의 보기를 저장
    if (uniqueOptions.size !== 4) return false; // 겹치는 보기 있는지 확인
    if (!q.options.includes(q.answer)) return false; // answer 가 보기 안에 있는지 확인
  }
  if (!q.question || !q.answer || !q.word || !q.meaning) return false; // 빈 칸 없는지 확인
  if (typeof q.question !== 'string' || typeof q.answer !== 'string') return false; // 글자가 아니면 .trim() 에서 오류가 나므로 먼저 거른다

  if (q.question.trim() === '' || q.answer.trim() === '') return false; // 주관식에서 question/answer 가 빈 문자열인지 확인

  return true;
}
