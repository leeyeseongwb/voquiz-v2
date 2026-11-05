// ★ generateQuiz 테스트 (2주차). AI 를 안 쓰는 형식만 node 에서 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateQuiz, shuffle, isValidQuestion, TOEFL_LEVELS, SAT_QUESTION, buildSatQuestion, buildSatPrompt, buildToeflPrompt, buildPassage } from '../static/app/ondevice/generateQuiz.js';

const WORDS = JSON.parse(readFileSync(new URL('../samples/words_sample.json', import.meta.url), 'utf8'));
const OPTS = { language: 'en', meaningLang: 'ko', explainLang: 'ko' };

test('shuffle: 원본은 그대로, 내용물은 같다', () => {
  const a = [1, 2, 3, 4, 5];
  const b = shuffle(a);
  assert.deepEqual(a, [1, 2, 3, 4, 5]);
  assert.deepEqual([...b].sort(), [1, 2, 3, 4, 5]);
});

test('word_to_meaning: 10문제 모두 규칙을 지킨다', async () => {
  const qs = await generateQuiz(WORDS, 'word_to_meaning', 10, OPTS);
  assert.equal(qs.length, 10);
  for (const q of qs) assert.ok(isValidQuestion(q), JSON.stringify(q));
});

test('fill_meaning: type 이 written 이고 answer 가 그 단어의 뜻', async () => {
  const qs = await generateQuiz(WORDS, 'fill_meaning', 10, OPTS);
  assert.equal(qs.length, 10);
  for (const q of qs) {
    assert.equal(q.type, 'written');
    assert.equal(q.answer, WORDS.find(w => w.word === q.word).meaning);
    assert.ok(isValidQuestion(q), JSON.stringify(q));
  }
});

test('단어 수보다 많이 달라고 하면: 반복해서 쓰되 모든 단어가 한 번씩은 나온다', async () => {
  const five = WORDS.slice(0, 5);
  const qs = await generateQuiz(five, 'fill_meaning', 10, OPTS);
  assert.equal(qs.length, 10);
  assert.equal(new Set(qs.map(q => q.word)).size, 5);
});

test('정답 위치 분포: 100문제의 정답이 A~D 에 고르게 퍼진다', async () => {
  const pos = [0, 0, 0, 0];
  for (let i = 0; i < 10; i++) {
    for (const q of await generateQuiz(WORDS, 'word_to_meaning', 10, OPTS)) pos[q.options.indexOf(q.answer)]++;
  }
  // 고르게 섞이면 칸마다 약 25개. 우연히 치우칠 수 있으니 10개 이상이면 통과로 느슨하게 잡는다
  for (const n of pos) assert.ok(n >= 10, `정답 위치 개수: ${pos}`);
});

test('뜻이 같은 단어가 섞여 있어도 보기가 겹치지 않고, 정답과 같은 뜻은 오답으로 안 나온다', async () => {
  const words = [...WORDS.slice(0, 6), { word: 'twin', meaning: WORDS[0].meaning }];
  for (let i = 0; i < 50; i++) {
    for (const format of ['word_to_meaning', 'meaning_to_word']) {
      for (const q of await generateQuiz(words, format, 7, OPTS)) {
        assert.ok(isValidQuestion(q), JSON.stringify(q));
        // meaning_to_word 에서 같은 뜻의 다른 단어가 보기에 있으면 정답이 두 개가 된다
        if (format === 'meaning_to_word') {
          const sameMeaning = q.options.filter(o => words.find(w => w.word === o).meaning === q.meaning);
          assert.equal(sameMeaning.length, 1, JSON.stringify(q));
        }
      }
    }
  }
});

test('meaningLang en: definition 이 비어 있으면 meaning 으로 대신한다', async () => {
  const opts = { ...OPTS, meaningLang: 'en' };
  const qs = await generateQuiz(WORDS, 'word_to_meaning', 20, opts);
  for (const q of qs) {
    const w = WORDS.find(x => x.word === q.word);
    assert.equal(q.answer, w.definition || w.meaning);
    assert.ok(isValidQuestion(q), JSON.stringify(q));
  }
});

test('4지선다인데 뜻이 다른 단어가 3개뿐이면 알아볼 수 있는 에러', async () => {
  await assert.rejects(() => generateQuiz(WORDS.slice(0, 3), 'word_to_meaning', 3, OPTS), /4개 이상/);
});

test('모르는 형식은 에러', async () => {
  await assert.rejects(() => generateQuiz(WORDS, 'nope', 5, OPTS), /모르는 문제 형식/);
});

test('report: 문항마다 진행률을 알리고 마지막은 100', async () => {
  const pcts = [];
  await generateQuiz(WORDS, 'meaning_to_word', 10, OPTS, (pct) => { if (pct != null) pcts.push(pct); });
  assert.equal(pcts.length, 10);
  assert.equal(pcts.at(-1), 100);
});

test('isValidQuestion: 빈 보기 · 공백 보기 · 글자가 아닌 answer 는 거른다', () => {
  const base = { type: 'mc', question: 'a', answer: 'x', word: 'a', meaning: 'x' };
  assert.equal(isValidQuestion({ ...base, options: ['x', 'y', 'z', 'w'] }), true);
  assert.equal(isValidQuestion({ ...base, options: ['x', '', 'y', 'z'] }), false);
  assert.equal(isValidQuestion({ ...base, options: ['x', '  ', 'y', 'z'] }), false);
  assert.equal(isValidQuestion({ type: 'written', question: 'a', answer: 3, word: 'a', meaning: 'b' }), false);
});

// ---- TOEFL (3주차) : 가짜 AI 로 node 에서 ----
// 프롬프트의 [Words] 를 읽어 단어마다 한 문장씩 쓰는 가짜 AI. change(word) 로 단어를 바꿔 쓰게 할 수 있다
function fakeAI(change = (w) => w) {
  const calls = [];
  const ask = async (system, user) => {
    const batch = JSON.parse(user.match(/\[Words\] (.*)/)[1]);
    calls.push(batch.map(b => b.word));
    const paragraph = batch.map(b => `Researchers often discuss why ${change(b.word)} matters in modern science.`).join(' ');
    return '```json\n' + JSON.stringify({ paragraph }) + '\n```';
  };
  return { ask, calls };
}

test('toefl: 빈칸 하나 = 문항 하나, 같은 문단끼리 passage 로 이어지고 blank 는 나오는 순서', async () => {
  const { ask } = fakeAI();
  const qs = await generateQuiz(WORDS, 'toefl', 10, { ...OPTS, difficulty: 'normal', ask });
  assert.equal(qs.length, 10);
  for (const [i, q] of qs.entries()) {
    assert.ok(isValidQuestion(q), JSON.stringify(q));
    assert.equal(q.type, 'written');
    assert.equal(q.grading, 'exact');
    assert.equal(q.answer, q.word);
    // 이 문항의 문단에서 k 번째 '_' 묶음이 바로 이 단어 (앞글자가 맞고, 가린 칸 수 = 남은 글자 수)
    const first = qs[i - q.passage.blank];
    assert.equal(first.passage.id, q.passage.id);
    const blanks = [...q.passage.text.matchAll(/([A-Za-z]*)(_+)/g)];
    const [, shown, hidden] = blanks[q.passage.blank];
    assert.equal(shown + 'x'.repeat(hidden.length), q.word.slice(0, shown.length) + 'x'.repeat(q.word.length - shown.length));
    assert.ok(!q.passage.text.toLowerCase().includes(q.word.toLowerCase()), '정답이 문단에 그대로 보이면 안 됨');
    assert.ok(q.question.includes('_'));
  }
});

test('toefl: 문단 하나에 난이도별 단어 수 안팎, 마지막 문단만 작아지지 않게 고르게 나눈다', async () => {
  const { ask, calls } = fakeAI();
  await generateQuiz(WORDS, 'toefl', 12, { ...OPTS, difficulty: 'normal', ask });
  assert.deepEqual(calls.map(c => c.length), [6, 6]);
});

test('toefl 난이도: 쉬움은 앞 절반, 어려움은 첫 글자만 보인다', async () => {
  for (const [difficulty, shownOf] of [['easy', (n) => Math.ceil(n / 2)], ['hard', () => 1]]) {
    const { ask } = fakeAI();
    for (const q of await generateQuiz(WORDS, 'toefl', 5, { ...OPTS, difficulty, ask })) {
      const [, shown, hidden] = [...q.passage.text.matchAll(/([A-Za-z]*)(_+)/g)][q.passage.blank];
      assert.equal(shown.length, shownOf(q.word.length), `${difficulty} ${q.word}`);
      assert.equal(shown.length + hidden.length, q.word.length);
    }
  }
  assert.ok(TOEFL_LEVELS.easy.perPassage < TOEFL_LEVELS.hard.perPassage);
});

test('toefl: 형태를 바꿔 쓴 단어(-ed)는 빈칸으로 안 쓰고 2판에서 다시 요청한다', async () => {
  let first = true;
  const calls = [];
  const ask = async (system, user) => {
    const batch = JSON.parse(user.match(/\[Words\] (.*)/)[1]);
    calls.push(batch.length);
    // 1판에서만 첫 단어를 -ed 로 바꿔 쓴다
    const paragraph = batch.map((b, j) => `Scholars examine ${first && j === 0 ? b.word + 'ed' : b.word} closely.`).join(' ');
    first = false;
    return JSON.stringify({ paragraph });
  };
  const qs = await generateQuiz(WORDS, 'toefl', 5, { ...OPTS, difficulty: 'easy', ask });
  assert.equal(qs.length, 5);
  assert.deepEqual(calls, [5, 1]);
  assert.equal(new Set(qs.map(q => q.passage.id)).size, 2);
});

test('toefl: AI 가 계속 실패하면 알아볼 수 있는 에러, 띄어쓰기 있는 단어는 뺀다', async () => {
  await assert.rejects(() => generateQuiz(WORDS, 'toefl', 5, { ...OPTS, ask: async () => '모르겠어요' }), /TOEFL 문단을 만들지 못했어요/);
  const { ask, calls } = fakeAI();
  const words = [{ word: 'give up', meaning: '포기하다' }, ...WORDS.slice(0, 3)];
  const qs = await generateQuiz(words, 'toefl', 4, { ...OPTS, ask });
  assert.ok(!calls.flat().includes('give up'));
  assert.equal(qs.length, 3);
});

// ---- SAT (3주차) : 가짜 AI 로 node 에서 ----
// AI 는 형식(blank · underline)을 모른다 → 형식은 문항의 질문 문장으로 확인한다
const satModeOf = (q) => q.question.endsWith(SAT_QUESTION.blank) ? 'blank' : 'underline';

// 프롬프트의 [Data] 를 읽어 단어마다 항목 하나를 돌려주는 가짜 AI. edit(item, b) 로 항목을 망가뜨려 볼 수 있다
function fakeSat(edit = (item) => item) {
  const calls = [];
  const ask = async (system, user) => {
    const batch = JSON.parse(user.match(/\[Data\] (.*)/)[1]);
    calls.push(batch);
    const items = batch.map(b => edit({
      word: b.word,
      paragraph: `Early studies were limited. Later, researchers found that ${b.word} explained the pattern well.`,
      synonym: 'suitable',
      distractors: ['random', 'hostile', 'brief'],
      explanation: '문맥에 맞다.',
    }, b));
    return '```json\n' + JSON.stringify(items.reverse()) + '\n```'; // 순서를 뒤집어도 word 로 짝을 찾아야 한다
  };
  return { ask, calls };
}

test('sat: 모든 문항이 4지선다 규칙을 지키고, 빈칸형 2 : 밑줄형 1 로 섞인다', async () => {
  const { ask, calls } = fakeSat();
  const qs = await generateQuiz(WORDS, 'sat', 9, { ...OPTS, ask });
  assert.equal(qs.length, 9);
  assert.ok(calls.every(c => c.length <= 3), '묶음은 3개 이하');
  assert.deepEqual(qs.map(satModeOf), ['blank', 'blank', 'underline', 'blank', 'blank', 'underline', 'blank', 'blank', 'underline']);
  for (const q of qs) {
    assert.ok(isValidQuestion(q), JSON.stringify(q));
    assert.equal(q.type, 'mc');
    assert.ok(!('passage' in q), 'passage 가 있으면 시험 화면이 TOEFL 로 그림');
    const [text, stem] = q.question.split('\n\n');
    if (satModeOf(q) === 'blank') {
      assert.equal(q.answer, q.word);
      assert.ok(text.includes('______') && !text.toLowerCase().includes(q.word.toLowerCase()), q.question);
    } else {
      assert.equal(stem, SAT_QUESTION.underline(q.word));
      assert.equal(q.answer, 'suitable');
      assert.ok(text.includes(q.word));
    }
  }
});

test('sat: AI 에게는 형식(mode)을 보내지 않는다 (형식별 정답 규칙을 작은 모델이 섞어 씀)', async () => {
  const { ask, calls } = fakeSat();
  await generateQuiz(WORDS, 'sat', 6, { ...OPTS, ask });
  for (const b of calls.flat()) assert.deepEqual(Object.keys(b), ['word', 'meaning']);
});

test('sat: satMode 로 한 가지 형식만 낼 수 있다', async () => {
  for (const satMode of ['blank', 'underline']) {
    const { ask } = fakeSat();
    const qs = await generateQuiz(WORDS, 'sat', 4, { ...OPTS, satMode, ask });
    assert.ok(qs.every(q => satModeOf(q) === satMode), satMode);
  }
});

test('sat: satMode 가 mix 거나 모르는 값이면 빈칸형 2 : 밑줄형 1 로 섞는다', async () => {
  for (const satMode of ['mix', 'nope', undefined]) {
    const { ask } = fakeSat();
    const qs = await generateQuiz(WORDS, 'sat', 6, { ...OPTS, satMode, ask });
    assert.deepEqual(qs.map(satModeOf), ['blank', 'blank', 'underline', 'blank', 'blank', 'underline'], String(satMode));
  }
});

test('sat: 섞기에서 유의어를 쓸 수 없으면 AI 를 다시 부르지 않고 같은 문단으로 빈칸형을 만든다', async () => {
  for (const synonym of ['corroborate', '확증하다', '', 'random']) { // 단어 자신 · 한글 · 빈 값 · 오답과 겹침
    const { ask, calls } = fakeSat((it) => ({ ...it, synonym: synonym === 'corroborate' ? it.word : synonym }));
    const logs = [];
    const qs = await generateQuiz(WORDS, 'sat', 3, { ...OPTS, ask }, (p, m, line) => { if (line) logs.push(line); });
    assert.equal(qs.length, 3, synonym);
    assert.equal(calls.length, 1, '다시 요청하지 않음');
    assert.ok(qs.every(q => satModeOf(q) === 'blank'));
    assert.ok(logs.some(l => l.startsWith('↪ SAT') && l.includes('빈칸형')), logs.join(' | '));
  }
});

test('sat: 밑줄형만 고른 경우에는 빈칸형으로 바꾸지 않고 다시 요청한다', async () => {
  let first = true;
  const { ask, calls } = fakeSat((it) => {
    if (!first) return it;
    first = false;
    return { ...it, synonym: it.word };
  });
  const qs = await generateQuiz(WORDS, 'sat', 3, { ...OPTS, satMode: 'underline', ask });
  assert.equal(qs.length, 3);
  assert.ok(qs.every(q => satModeOf(q) === 'underline'));
  assert.deepEqual(calls.map(c => c.length), [3, 1]);
});

test('sat: 검사를 못 넘은 단어(겹치는 보기 · 한글 보기 · 형태 바꿈 · 두 번 씀)는 버리고 2판에서 다시 요청한다', async () => {
  const breakers = [
    (it) => ({ ...it, distractors: ['hostile', 'hostile', 'hostile'] }), // 실측: AI 가 오답을 같은 말로 반복
    (it) => ({ ...it, distractors: ['무작위', 'hostile', 'brief'] }),
    (it) => ({ ...it, paragraph: it.paragraph.replace(it.word, it.word + 'ed') }),
    (it) => ({ ...it, paragraph: `${it.paragraph} Thus ${it.word} matters.` }),
  ];
  for (const breakIt of breakers) {
    const broken = new Set();
    // 1판에서만 첫 단어를 망가뜨린다
    const { ask, calls } = fakeSat((it, b) => {
      if (broken.size === 0) { broken.add(b.word); return breakIt(it, b); }
      return it;
    });
    const qs = await generateQuiz(WORDS, 'sat', 3, { ...OPTS, ask });
    assert.equal(qs.length, 3, breakIt.toString());
    assert.deepEqual(calls.map(c => c.length), [3, 1]);
    assert.equal(calls[1][0].word, [...broken][0]);
    assert.deepEqual(qs.map(satModeOf).sort(), ['blank', 'blank', 'underline'], '2판도 같은 형식');
  }
});

test('sat: 정답 위치가 A~D 에 고르게 퍼진다 (AI 는 정답을 첫 칸에 둠)', async () => {
  const pos = [0, 0, 0, 0];
  for (let i = 0; i < 10; i++) {
    const { ask } = fakeSat();
    for (const q of await generateQuiz(WORDS, 'sat', 10, { ...OPTS, ask })) pos[q.options.indexOf(q.answer)]++;
  }
  for (const n of pos) assert.ok(n >= 10, `정답 위치 개수: ${pos}`);
});

test('sat: AI 가 계속 실패하면 알아볼 수 있는 에러', async () => {
  await assert.rejects(() => generateQuiz(WORDS, 'sat', 3, { ...OPTS, ask: async () => '모르겠어요' }), /SAT 문항을 만들지 못했어요/);
});

test('sat: AI 가 단어 하나를 빼먹어도 나머지는 살리고, 빠진 단어만 다시 요청한다', async () => {
  let first = true;
  const { ask, calls } = fakeSat();
  const askMissing = async (system, user) => {
    const items = JSON.parse((await ask(system, user)).replace(/```(json)?/g, ''));
    if (first) { first = false; items.pop(); } // 1판에서 하나 빼먹기
    return JSON.stringify(items);
  };
  const qs = await generateQuiz(WORDS, 'sat', 3, { ...OPTS, ask: askMissing });
  assert.equal(qs.length, 3);
  assert.deepEqual(calls.map(c => c.length), [3, 1]);
});

test('sat: 쓸 수 있는 단어보다 많이 달라고 하면 있는 만큼만, 띄어쓰기 · 기호 단어는 뺀다', async () => {
  const { ask, calls } = fakeSat();
  const words = [{ word: 'give up', meaning: '포기하다' }, { word: 'well-being', meaning: '행복' }, ...WORDS.slice(0, 2)];
  const logs = [];
  const qs = await generateQuiz(words, 'sat', 5, { ...OPTS, ask }, (pct, msg) => { if (msg) logs.push(msg); });
  assert.equal(qs.length, 2);
  assert.ok(!calls.flat().some(b => /[ -]/.test(b.word)));
  assert.ok(logs.some(m => m.includes('2개뿐')), logs.join(' | '));
});

test('sat: meaningLang en 이면 meaning 에 영영풀이 (없으면 한국어 뜻)', async () => {
  const { ask, calls } = fakeSat();
  const qs = await generateQuiz(WORDS, 'sat', 10, { ...OPTS, meaningLang: 'en', ask });
  const meaningOf = (word) => { const w = WORDS.find(x => x.word === word); return w.definition || w.meaning; };
  for (const q of qs) assert.equal(q.meaning, meaningOf(q.word));
  assert.ok(calls.flat().every(b => b.meaning === meaningOf(b.word)));
});

test('sat: report — AI 를 기다리기 전에 무엇을 하는지 알리고, 진행률은 0~100 · 마지막은 100', async () => {
  const { ask } = fakeSat();
  const pcts = [];
  const msgs = [];
  await generateQuiz(WORDS, 'sat', 7, { ...OPTS, ask }, (pct, msg) => { if (pct != null) pcts.push(pct); if (msg) msgs.push(msg); });
  assert.ok(pcts.every(p => p >= 0 && p <= 100), pcts.join(','));
  assert.equal(pcts.at(-1), 100);
  assert.match(msgs[0], /만드는 중 \(묶음 1\/3\)/);
});

// buildSatQuestion 을 직접: 좋은 항목 하나를 기준으로 한 군데씩 바꿔 본다
const SAT_W = { word: 'corroborate', meaning: '확증하다', definition: 'to confirm' };
const SAT_OK = {
  word: 'corroborate',
  paragraph: 'The idea was doubted at first, but later samples helped corroborate it.',
  synonym: 'confirm',
  distractors: ['undermine', 'postpone', 'imitate'],
  explanation: '증거가 뒷받침했다.',
};
const satQ = (o, mode = 'blank', opts) => buildSatQuestion(o, SAT_W, mode, (w) => w.meaning, opts);

test('buildSatQuestion: 좋은 항목은 통과하고 문항 모양이 맞다', () => {
  const { q, reason, fellBack } = satQ(SAT_OK);
  assert.equal(reason, null);
  assert.equal(fellBack, undefined);
  assert.equal(q.question, 'The idea was doubted at first, but later samples helped ______ it.\n\n' + SAT_QUESTION.blank);
  assert.equal(q.answer, 'corroborate');
  assert.deepEqual([...q.options].sort(), ['corroborate', 'imitate', 'postpone', 'undermine']);
  assert.equal(q.explanation, '증거가 뒷받침했다.');
  assert.equal(q.meaning, '확증하다');
});

test('buildSatQuestion: underline 은 단어를 그대로 두고 질문에 단어 이름, 정답은 유의어 · 오답은 빈칸형과 같다', () => {
  const { q } = satQ(SAT_OK, 'underline');
  assert.equal(q.question, SAT_OK.paragraph + '\n\n' + SAT_QUESTION.underline('corroborate'));
  assert.equal(q.answer, 'confirm');
  assert.deepEqual([...q.options].sort(), ['confirm', 'imitate', 'postpone', 'undermine']);
  assert.ok(isValidQuestion(q));
});

test('buildSatQuestion: 봐주는 것 — 문장 첫머리 대문자 · 마크다운 굵게 · 보기 앞뒤 공백 · 빈 해설', () => {
  const { q } = satQ({ ...SAT_OK, paragraph: 'Corroborate is hard. Evidence matters.' });
  assert.equal(q.answer, 'corroborate', '빈칸 정답은 단어장 글자로');
  assert.ok(q.question.startsWith('______ is hard.'));
  assert.ok(satQ({ ...SAT_OK, paragraph: 'Samples helped **corroborate** it.' }).q.question.startsWith('Samples helped ______ it.'));
  assert.ok(satQ({ ...SAT_OK, distractors: [' undermine ', 'postpone', 'imitate'] }).q.options.includes('undermine'));
  assert.ok(satQ({ ...SAT_OK, synonym: '  confirm ' }, 'underline').q.options.includes('confirm'));
  assert.equal(satQ({ ...SAT_OK, explanation: '' }).q.explanation, 'corroborate: 확증하다');
});

test('buildSatQuestion: 거르는 것 — 이유가 reason 에 남는다', () => {
  const noFallback = { fallback: false };
  const cases = [
    [{ ...SAT_OK, paragraph: 'Samples helped corroborate it, and they corroborate more.' }, 'blank', /2번 나옴/],
    [{ ...SAT_OK, paragraph: 'Samples corroborated it.' }, 'blank', /그대로 없음/],
    [{ ...SAT_OK, paragraph: undefined }, 'blank', /그대로 없음/],
    [{ ...SAT_OK, distractors: ['undermine', 'postpone'] }, 'blank', /3개/],
    [{ ...SAT_OK, distractors: 'undermine, postpone, imitate' }, 'blank', /3개/],
    [{ ...SAT_OK, distractors: ['undermine', 'postpone', '흉내내다'] }, 'blank', /영어가 아닌/],
    [{ ...SAT_OK, distractors: ['undermine', 'postpone', '42'] }, 'blank', /영어가 아닌/],
    [{ ...SAT_OK, distractors: ['undermine', 'Undermine', 'imitate'] }, 'blank', /겹치는/],
    [{ ...SAT_OK, distractors: ['corroborate', 'postpone', 'imitate'] }, 'blank', /겹치는/],
    [{ ...SAT_OK, synonym: 'corroborate' }, 'underline', /대상 단어가 들어감/],
    [{ ...SAT_OK, synonym: 'to corroborate' }, 'underline', /대상 단어가 들어감/],
    [{ ...SAT_OK, synonym: '' }, 'underline', /영어가 아닌/],
    [{ ...SAT_OK, synonym: 'postpone' }, 'underline', /겹치는/],
  ];
  for (const [o, mode, why] of cases) {
    const { q, reason } = satQ(o, mode, noFallback);
    assert.equal(q, null, JSON.stringify(o));
    assert.match(reason, why, JSON.stringify(o));
  }
});

test('buildSatQuestion: underline 이 안 되면 fallback 으로 blank, 둘 다 안 되면 underline 의 이유', () => {
  const r = satQ({ ...SAT_OK, synonym: 'corroborate' }, 'underline');
  assert.equal(satModeOf(r.q), 'blank');
  assert.match(r.fellBack, /대상 단어가 들어감/);
  const both = satQ({ ...SAT_OK, synonym: '확증', distractors: ['a1', 'b', 'c'] }, 'underline');
  assert.equal(both.q, null);
  assert.match(both.reason, /영어가 아닌/);
});

test('buildSatPrompt: [Data] 를 그대로 넣고, 해설 언어가 바뀌고, 예시 JSON 은 파싱된다', () => {
  const batch = [{ word: 'meticulous', meaning: '꼼꼼한' }];
  const ko = buildSatPrompt(batch, 'ko');
  assert.deepEqual(JSON.parse(ko.match(/\[Data\] (.*)/)[1]), batch);
  assert.ok(!ko.includes('"mode"'), '프롬프트에 형식 얘기가 없어야 함');
  assert.match(ko, /one short sentence in Korean/);
  assert.match(buildSatPrompt(batch, 'en'), /one short sentence in English/);
  assert.match(buildSatPrompt(batch, 'xx'), /one short sentence in Korean/, '모르는 언어는 한국어');
  const example = ko.split('[Output]\n')[1].split('\n\n')[0];
  const items = JSON.parse(example); // 둥근 따옴표가 섞이면 여기서 실패
  assert.equal(items.length, 2);
  for (const it of items) {
    assert.deepEqual(Object.keys(it), ['word', 'paragraph', 'synonym', 'distractors', 'explanation']);
    // 예시 자체도 두 형식 모두 우리 검사를 통과해야 AI 가 따라 해도 통과한다
    for (const mode of ['blank', 'underline']) {
      const r = buildSatQuestion(it, { word: it.word, meaning: 'x' }, mode, (w) => w.meaning, { fallback: false });
      assert.equal(r.reason, null, `${it.word} ${mode}`);
    }
  }
});

// ---- TOEFL 추가: 프롬프트 · 문단 검사 ----
test('buildToeflPrompt: 난이도별 문장 수준 · 길이가 들어가고 모르는 난이도는 보통', () => {
  const batch = WORDS.slice(0, 4).map(w => ({ word: w.word, meaning: w.meaning }));
  for (const level of ['easy', 'normal', 'hard']) {
    const p = buildToeflPrompt(batch, level);
    assert.ok(p.includes(TOEFL_LEVELS[level].style), level);
    assert.match(p, /About 60 words/);
    assert.deepEqual(JSON.parse(p.match(/\[Words\] (.*)/)[1]), batch);
  }
  assert.equal(buildToeflPrompt(batch), buildToeflPrompt(batch, 'normal'));
});

test('buildPassage: 문단에 _ 가 있거나 비어 있으면 문단째 버린다', () => {
  const group = WORDS.slice(0, 2);
  for (const paragraph of ['', null, `A ${group[0].word} and ${group[1].word} fill the ___ here.`]) {
    const { questions, missed } = buildPassage(paragraph, group, 'normal', 0, (w) => w.meaning);
    assert.equal(questions.length, 0, String(paragraph));
    assert.equal(missed.length, 2);
  }
});

test('buildPassage: 빈칸은 문단에 나오는 순서대로 blank 0,1,… 이고 question 은 그 빈칸이 든 문장만', () => {
  const [a, b] = WORDS.slice(0, 2);
  const text = `First, ${b.word} appears here. Then ${a.word} appears later.`;
  const { questions } = buildPassage(text, [a, b], 'hard', 7, (w) => w.meaning);
  assert.deepEqual(questions.map(q => q.word), [b.word, a.word]);
  assert.deepEqual(questions.map(q => q.passage.blank), [0, 1]);
  assert.ok(questions.every(q => q.passage.id === 7));
  assert.ok(questions[0].question.startsWith('First,') && !questions[0].question.includes('Then'));
  assert.ok(questions[1].question.startsWith('Then'));
  assert.ok(questions[0].explanation.includes(b.word), '해설에는 원래 문장');
});

test('toefl: report 의 진행률은 0~100 이고 마지막은 100', async () => {
  const { ask } = fakeAI();
  const pcts = [];
  await generateQuiz(WORDS, 'toefl', 12, { ...OPTS, ask }, (pct) => { if (pct != null) pcts.push(pct); });
  assert.ok(pcts.every(p => p >= 0 && p <= 100), pcts.join(','));
  assert.equal(pcts.at(-1), 100);
});
