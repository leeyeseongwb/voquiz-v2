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

  if (format === 'toefl' || format === 'sat') {
    throw new Error('TOEFL · SAT 문제는 아직 준비 중이에요 (3주차에 추가). "단어 → 뜻" 같은 다른 형식을 골라 주세요.');
  }
  throw new Error(`모르는 문제 형식이에요: ${format}`);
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
