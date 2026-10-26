// ★ generateQuiz 테스트 (2주차). AI 를 안 쓰는 형식만 node 에서 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateQuiz, shuffle, isValidQuestion } from '../static/app/ondevice/generateQuiz.js';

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

test('toefl · sat 는 아직 3주차라고 에러, 모르는 형식도 에러', async () => {
  await assert.rejects(() => generateQuiz(WORDS, 'toefl', 5, OPTS), /3주차/);
  await assert.rejects(() => generateQuiz(WORDS, 'sat', 5, OPTS), /3주차/);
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
