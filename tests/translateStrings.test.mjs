// 랜딩 문구 일괄 번역 테스트. 가짜 ask 로 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumbered, translateStrings } from '../static/app/ondevice/translateStrings.js';

test('parseNumbered: "1) …" "2." "3:" 모양을 읽고 빈 번역은 버린다', () => {
  const m = parseNumbered('1) Hello\n2. <b>Free</b> to use\n3:\nnoise\n 4 ) Go');
  assert.deepEqual([...m.entries()], [[1, 'Hello'], [2, '<b>Free</b> to use'], [4, 'Go']]);
});

test('translateStrings: 한 줄은 묶어서, 빠진 번호 · 여러 줄 문구는 하나씩 묻는다', async () => {
  const calls = [];
  const ask = async (system, user) => {
    calls.push(user);
    if (user.startsWith('Translate each')) return '1) Start\n3) Free';            // 2번이 빠짐
    if (user.includes('시험')) return 'Exam';
    if (user.includes('# 제목')) return '```\n# Title\n- item\n```';
    return '';
  };
  const out = await translateStrings(['시작', '시험', '무료', '시작', '# 제목\n- 항목'], 'en', { ask });
  assert.deepEqual(Object.fromEntries(out), { '시작': 'Start', '무료': 'Free', '시험': 'Exam', '# 제목\n- 항목': '# Title\n- item' });
  assert.equal(calls.length, 3); // 묶음 1번 + 빠진 '시험' 1번 + 여러 줄 1번 (중복 '시작' 은 한 번만)
});

test('translateStrings: 끝내 답이 없으면 결과에서 뺀다', async () => {
  const out = await translateStrings(['가'], 'zh', { ask: async () => '' });
  assert.equal(out.size, 0);
});
