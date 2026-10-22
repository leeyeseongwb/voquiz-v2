// ★ parseModelJson · runPromptExpectingJson 테스트. CASES 에 종이에 모은 예시를 옮겨 적는다 (1주차).
// 실행: npm test   (또는 node --test "tests/*.test.mjs")
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseModelJson, runPromptExpectingJson } from '../static/app/ondevice/jsonUtil.js';

// [이름, AI 가 준 글, 원하는 결과(실패면 null)]
const CASES = [
  ['정상 배열', '[{"a":1}]', [{ a: 1 }]],
  ['코드펜스', '```json\n[{"a":1}]\n```', [{ a: 1 }]],
  // notes/json_cases.md 의 케이스 2~7, 9~12
  ['앞에 설명', '네, 퀴즈 만들어드릴게요: {"q":"1+1?","a":"2"}', { q: '1+1?', a: '2' }],
  ['뒤에 설명', '{"q":"1+1?","a":"2"} 이상입니다. 더 필요하면 말씀하세요.', { q: '1+1?', a: '2' }],
  ['객체 마지막 쉼표', '{"q":"1+1?","a":"2",}', { q: '1+1?', a: '2' }],
  ['배열 마지막 쉼표', '["사과","배","감",]', ['사과', '배', '감']],
  ['따옴표 안의 ]', '{"q":"배열 끝은 ]","a":"a]b"}', { q: '배열 끝은 ]', a: 'a]b' }],
  ['따옴표 안의 \\"', '{"q":"그가 \\"안녕\\" 이라고 했다","a":"인사"}', { q: '그가 "안녕" 이라고 했다', a: '인사' }],
  ['객체 안 배열', '{"quiz":[{"q":"1+1?","a":"2"},{"q":"2+2?","a":"4"}]}', { quiz: [{ q: '1+1?', a: '2' }, { q: '2+2?', a: '4' }] }],
  ['배열 뒤 [1] 이 든 설명', '[{"q":"1+1?","a":"2"}] 위 [1] 번 문제는 쉬운 편입니다.', [{ q: '1+1?', a: '2' }]],
  ['중간에 잘림', '[{"q":"1+1?","a":"2"},{"q":"2+2?","a":', null],
  ['JSON 없음', '죄송하지만 퀴즈를 만들 수 없어요.', null],
  ['빈 글', '', null],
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

test('runPromptExpectingJson: 다시 물어서 성공', async () => {
  const ask = fakeAsk(['[1,2', '[3,4]']);
  assert.deepEqual(await runPromptExpectingJson('sys', 'q', { ask, retries: 2 }), [3, 4]);
  assert.equal(ask.calls, 2);
});

test('runPromptExpectingJson: 끝까지 실패', async () => {
  const ask = fakeAsk(['[1,2', '[3,4', 'not json']);
  assert.deepEqual(await runPromptExpectingJson('sys', 'q', { ask, retries: 2 }), null);
  assert.equal(ask.calls, 3);
});
