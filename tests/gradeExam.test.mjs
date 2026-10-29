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

// TODO: 주관식 AI 채점 — ask 가 '[{"correct":true,"feedback":"좋아요"}]' 를 주면 graded_by 'ondevice'
// TODO: AI 실패 — ask 가 '이상한 글' 만 주면 글자 비교로 채점되고 graded_by 'fallback'
// TODO: 결과 개수가 문제 수와 다르면? (내가 정한 규칙대로)
