// extractWords 테스트. 진짜 AI 대신 가짜 ask 를 넘겨서 node 에서 돌린다.
// 프롬프트로 "제목 · 번호는 단어 아님" 을 말해도 AI 가 어길 수 있어서, 코드 검사(번호 떼기 · 제목 거르기 · 원문 대조)를 시험한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractWordsFromText, finalizeWords, stripListNumber, isHeading, appearsIn } from '../static/app/ondevice/extractWords.js';

const PAGE = `Day 1 Vocabulary
1. conversely      반대로, 대조적으로
2. trajectory      궤적, 경로
3. meticulous      꼼꼼한, 세심한
12`;

// AI 가 답할 JSON 글을 정해 두는 가짜 ask
const fakeAsk = (reply) => async () => JSON.stringify(reply);
const run = (reply, text = PAGE) =>
  extractWordsFromText(text, { language: 'en', meaningLang: 'ko', page: 1, ask: fakeAsk(reply) });

test('stripListNumber: 앞 번호를 떼고, 번호 뒤 구분이 없으면 그대로', () => {
  assert.equal(stripListNumber('1. conversely'), 'conversely');
  assert.equal(stripListNumber('2) trajectory'), 'trajectory');
  assert.equal(stripListNumber('(3) meticulous'), 'meticulous');
  assert.equal(stripListNumber('4 ambiguous'), 'ambiguous');
  assert.equal(stripListNumber('3D'), '3D');
  assert.equal(stripListNumber('abandon'), 'abandon');
});

test('isHeading: 제목 · 쪽 번호는 true, 진짜 단어는 false', () => {
  for (const h of ['Day 1 Vocabulary', 'DAY 12', 'Unit 3', 'Lesson 2 Words', 'p. 12', 'Page 4', 'Word List 2', 'Vocabulary List', '12', '—', '第1课', '第三章']) {
    assert.equal(isHeading(h), true, h);
  }
  for (const w of ['vocabulary', 'conversely', 'in other words', 'day', 'give up', '学习', 'test']) {
    assert.equal(isHeading(w), false, w);
  }
});

test('appearsIn: 대소문자 · 띄어쓰기 · OCR 혼동(rn↔m, 1↔l)은 같게 본다', () => {
  assert.equal(appearsIn('Conversely', PAGE), true);
  assert.equal(appearsIn('meticulous', 'rneticu1ous  꼼꼼한'), true); // 스캔본 OCR 오타를 AI 가 고쳐 쓴 경우
  assert.equal(appearsIn('give up', 'giveup 포기하다'), true);
  assert.equal(appearsIn('abandon', PAGE), false);
});

test('제목 · 번호 · 지어낸 단어는 빼고, 번호 붙은 단어는 번호만 뗀다', async () => {
  const out = await run([
    { word: 'Day 1 Vocabulary', meaning: '1일차 단어' },
    { word: '1. conversely', meaning: '반대로, 대조적으로', definition: 'in an opposite way', example: 'Conversely, she left.' },
    { word: 'trajectory', meaning: '궤적, 경로' },
    { word: 'meticulous', meaning: '꼼꼼한, 세심한' },
    { word: 'abandon', meaning: '버리다' },   // 원문에 없음 → AI 가 지어냄
    { word: '12', meaning: '' },              // 쪽 번호
  ]);
  assert.deepEqual(out.map(w => w.word), ['conversely', 'trajectory', 'meticulous']);
  assert.equal(out[0].meaning, '반대로, 대조적으로');
  assert.equal(out[0].page, 1);
});

test('AI 가 배열이 아닌 답만 주면 [] (전체가 멈추지 않음)', async () => {
  const out = await extractWordsFromText(PAGE, { language: 'en', meaningLang: 'ko', page: 1, ask: async () => '모르겠어요' });
  assert.deepEqual(out, []);
});

test('finalizeWords: 빈 단어 빼기 · 같은 단어(대소문자 · 공백) 한 번 · seq 1부터', () => {
  const out = finalizeWords([
    { word: 'Bank', meaning: '', definition: 'sloping land', page: 1 },
    { word: ' bank ', meaning: '둑', definition: 'other', page: 2 },
    { word: '   ', meaning: 'x', page: 1 },
    { word: 'abandon', meaning: '버리다', page: 2 },
  ]);
  assert.deepEqual(out.map(w => [w.word, w.seq]), [['Bank', 1], ['abandon', 2]]);
  assert.equal(out[0].meaning, '둑');              // 앞의 것에 비어 있던 칸은 뒤의 것으로 채움
  assert.equal(out[0].definition, 'sloping land'); // 이미 있는 칸은 앞의 것 유지
});
