// ★ parseModelJson · runPromptExpectingJson 테스트. CASES 에 종이에 모은 예시를 옮겨 적는다 (1주차).
// 실행: npm test   (또는 node --test "tests/*.test.mjs")
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseModelJson, runPromptExpectingJson } from '../static/app/ondevice/jsonUtil.js';

// [이름, AI 가 준 글, 원하는 결과(실패면 null)]
const CASES = [
  ['정상 배열', '[{"a":1}]', [{ a: 1 }]],
  ['코드펜스', '```json\n[{"a":1}]\n```', [{ a: 1 }]],
  // TODO: 종이에 모은 예시를 여기에 10개 이상 (앞뒤 설명, 마지막 쉼표, 따옴표 안 괄호, 잘림, JSON 없음, 객체 { } ...)
];

for (const [name, raw, want] of CASES) {
  test(`parseModelJson: ${name}`, () => {
    assert.deepEqual(parseModelJson(raw), want);
  });
}

// 가짜 AI: 미리 정한 답을 차례로 돌려주고, 몇 번 불렸는지 센다
function fakeAsk(replies) {
  const ask = async () => replies[Math.min(ask.calls++, replies.length - 1)];
  ask.calls = 0;
  return ask;
}

test('runPromptExpectingJson: 한 번에 성공', async () => {
  const ask = fakeAsk(['[1,2]']);
  assert.deepEqual(await runPromptExpectingJson('sys', 'q', { ask, retries: 2 }), [1, 2]);
  assert.equal(ask.calls, 1);
});

// TODO: '다시 물어서 성공' (첫 답은 깨진 글, 둘째 답은 정상) — ask.calls 가 2 인지
// TODO: '끝까지 실패' — 결과가 null 이고 ask.calls 가 retries+1 인지
