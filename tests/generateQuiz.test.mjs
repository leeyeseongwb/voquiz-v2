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

// TODO: fill_meaning — type 이 'written' 이고 answer 가 단어장의 뜻인지
// TODO: 단어 수보다 많이 달라고 하면? (내가 정한 규칙대로)
// TODO: 정답 위치 분포 — 100문제 만들어서 options.indexOf(answer) 가 0~3 에 고르게 퍼지는지
