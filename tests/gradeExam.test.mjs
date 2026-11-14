// ★ gradeExam 테스트 (2주차 ~ 3주차). 진짜 AI 대신 가짜 ask 를 넘겨서 node 에서 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeExam, normalizeAnswer } from '../static/app/ondevice/gradeExam.js';

const MC = { type: 'mc', question: 'apple', options: ['사과', '배', '감', '귤'], answer: '사과', explanation: 'apple = 사과', word: 'apple', meaning: '사과' };
const WR = { type: 'written', question: 'realist', answer: '현실주의자', explanation: '', word: 'realist', meaning: '현실주의자' };

test('객관식 정답 → 100점, graded_by local', async () => {
  const out = await gradeExam([MC], { 0: '사과' }, () => {}, { useModel: false });
  assert.equal(out.score, 100);
  assert.equal(out.correct, 1);
  assert.equal(out.graded_by, 'local');
  assert.equal(out.results[0].idx, 1);
});

test('빈 답 → 오답, "(미응답)"', async () => {
  const out = await gradeExam([WR], { 0: '   ' }, () => {}, { useModel: false });
  assert.equal(out.results[0].correct, false);
  assert.equal(out.results[0].user_ans, '(미응답)');
});

test('객관식 오답 → 0점, 내 답과 정답이 결과에 남는다', async () => {
  const out = await gradeExam([MC], { 0: '배' }, () => {}, { useModel: false });
  assert.equal(out.score, 0);
  assert.equal(out.correct, 0);
  assert.equal(out.total, 1);
  assert.equal(out.graded_by, 'local');
  assert.equal(out.results[0].correct, false);
  assert.equal(out.results[0].user_ans, '배');
  assert.equal(out.results[0].correct_ans, '사과');
});

test('주관식 + useModel:false → 글자 비교, graded_by fallback', async () => {
  const out = await gradeExam([WR], { 0: ' 현실주의자 ' }, () => {}, { useModel: false });
  assert.equal(out.results[0].correct, true);
  assert.equal(out.graded_by, 'fallback');
});

test('글자 비교로 채점한 주관식만 fallback 표시 (객관식 · 빈 답은 없음)', async () => {
  const out = await gradeExam([MC, WR, WR], { 0: '사과', 1: '현실적인 사람' }, () => {}, { useModel: false });
  assert.equal(out.results[0].fallback, undefined);
  assert.equal(out.results[1].fallback, true);
  assert.equal(out.results[2].fallback, undefined);   // 빈 답은 규칙으로 오답 — 재채점할 필요 없음
});

test('normalizeAnswer: NFC · 대소문자 · 공백만 맞추고 나머지는 엄격', () => {
  assert.equal(normalizeAnswer('가'.normalize('NFD')), '가');      // 맥에서 복사한 한글 (ㄱ+ㅏ)
  assert.equal(normalizeAnswer('  Apple  '), 'apple');
  assert.equal(normalizeAnswer('현실  주의자'), '현실 주의자');
  assert.equal(normalizeAnswer(undefined), '');
  assert.notEqual(normalizeAnswer('현실'), normalizeAnswer('현실주의자'));
});

test('주관식 AI 채점 → AI 판정 · 한마디 반영, graded_by ondevice', async () => {
  const ask = async () => '[{"correct":true,"feedback":"좋아요"}]';
  const out = await gradeExam([WR], { 0: '현실적인 사람' }, () => {}, { useModel: true, ask });
  assert.equal(out.results[0].correct, true);        // 글자는 달라도 AI 가 뜻이 같다고 판정
  assert.equal(out.results[0].feedback, '좋아요');
  assert.equal(out.results[0].fallback, undefined);
  assert.equal(out.graded_by, 'ondevice');
  assert.equal(out.score, 100);
});

test('AI 실패 (JSON 없는 글만) → 글자 비교, graded_by fallback', async (t) => {
  t.mock.method(console, 'error', () => {});         // 일부러 낸 실패 로그는 숨김
  const ask = async () => '이상한 글';
  const out = await gradeExam([WR, WR], { 0: '현실주의자', 1: '현실적인 사람' }, () => {}, { useModel: true, ask });
  assert.equal(out.results[0].correct, true);        // 글자가 같으면 정답
  assert.equal(out.results[1].correct, false);       // 뜻이 같아도 글자가 다르면 오답 (엄격)
  assert.equal(out.results[0].fallback, true);
  assert.equal(out.graded_by, 'fallback');
});

test('AI 결과 개수가 보낸 수와 다르면 → 그 묶음 전체를 글자 비교', async (t) => {
  t.mock.method(console, 'error', () => {});
  const ask = async () => '[{"correct":true,"feedback":"좋아요"}]';   // 2개 보냈는데 1개만 옴
  const out = await gradeExam([WR, WR], { 0: '현실적인 사람', 1: '현실주의자' }, () => {}, { useModel: true, ask });
  assert.equal(out.results[0].correct, false);       // AI 의 true 를 0번에 붙이지 않음
  assert.equal(out.results[1].correct, true);
  assert.ok(out.results.every((r) => r.fallback === true));
  assert.equal(out.graded_by, 'fallback');
});

test('결과는 문항 순서대로 · 빈 답은 AI 에게 안 보냄', async () => {
  const sent = [];
  const ask = async (system, user) => { sent.push(user); return '[{"correct":true,"feedback":"좋아요"}]'; };
  const out = await gradeExam([WR, MC, WR], { 0: '현실적인 사람', 1: '사과' }, () => {}, { useModel: true, ask });
  assert.deepEqual(out.results.map((r) => r.idx), [1, 2, 3]);
  assert.equal(out.results[2].user_ans, '(미응답)');
  assert.equal(sent.length, 1);
  assert.ok(sent[0].includes('"correct_ans":"현실주의자"'));   // AI 가 비교할 정답을 받는다
});

test('철자 채점(grading exact): AI 안 부르고 대소문자 · 앞뒤 공백만 봐준다', async () => {
  const quiz = [
    { type: 'written', grading: 'exact', question: 'abu____ food', answer: 'abundant', word: 'abundant', meaning: '풍부한' },
    { type: 'written', grading: 'exact', question: 'abu____ food', answer: 'abundant', word: 'abundant', meaning: '풍부한' },
    { type: 'written', grading: 'exact', question: 'abu____ food', answer: 'abundant', word: 'abundant', meaning: '풍부한' },
  ];
  const ask = async () => { throw new Error('AI 를 부르면 안 됨'); };
  const out = await gradeExam(quiz, { 0: 'Abundant ', 1: 'abundent', 2: 'abu nt' }, () => {}, { useModel: true, ask });
  assert.deepEqual(out.results.map(r => r.correct), [true, false, false]);
  assert.equal(out.graded_by, 'local');
});

// ---- 화면 언어: 주관식 AI 채점 피드백 언어 ----
import { buildPrompt } from '../static/app/ondevice/gradeExam.js';
test('buildPrompt: 피드백 언어를 고를 수 있다 (기본은 한국어)', () => {
  assert.match(buildPrompt([]), /'feedback' must be short and in Korean\./);
  assert.match(buildPrompt([], 'en'), /'feedback' must be short and in English\./);
  assert.match(buildPrompt([], 'zh'), /'feedback' must be short and in Chinese/);
});
test('gradeExam: opts.feedbackLang 이 AI 질문 글에 들어간다', async () => {
  let sent = '';
  const ask = async (system, user) => { sent = user; return '[{"correct": true, "feedback": "Correct!"}]'; };
  await gradeExam([WR], { 0: 'a realist' }, () => {}, { useModel: true, ask, feedbackLang: 'en' });
  assert.match(sent, /in English\./);
});
