// checkSentence 테스트. 진짜 AI 대신 가짜 ask 를 넘겨서 node 에서 돌린다.
// AI 가 어떤 답을 하든 화면이 쓸 모양 { correct, feedback, correction } 만 나가는지, 실패하면 FALLBACK 인지 시험한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSentence, buildPrompt, FALLBACK } from '../static/app/ondevice/checkSentence.js';

const INPUT = { word: 'realist', meaning: '현실주의자', sentence: 'She are a realist about money.', language: 'en', explainLang: 'ko' };

// 정해 둔 글을 답하는 가짜 ask. 받은 질문은 calls 에 남긴다
function fakeAsk(...replies) {
  const calls = [];
  const ask = async (system, user, o) => {
    calls.push({ system, user, o });
    return replies[Math.min(calls.length - 1, replies.length - 1)];
  };
  return { ask, calls };
}

// 테스트 중 console.error 가 화면을 어지럽히지 않게 잠깐 끈다
function quiet(fn) {
  return async () => {
    const orig = console.error;
    console.error = () => {};
    try { await fn(); } finally { console.error = orig; }
  };
}

test('system 은 짧은 규칙글, user 는 학생 데이터가 든 프롬프트', async () => {
  const { ask, calls } = fakeAsk('{"correct": true, "feedback": "좋아요", "correction": ""}');
  await checkSentence(INPUT, { ask });
  assert.match(calls[0].system, /only one JSON object/);
  assert.ok(calls[0].user.includes('"She are a realist about money."'));
  assert.ok(calls[0].user.includes('"현실주의자"'));
});

test('틀린 문장 → correct=false, 고친 문장 · 피드백 앞뒤 공백 정리', async () => {
  const { ask } = fakeAsk('```json\n{"correct": false, "feedback": "  are 대신 is 를 써요. ", "correction": " She is a realist about money. "}\n```');
  const out = await checkSentence(INPUT, { ask });
  assert.deepEqual(out, { correct: false, feedback: 'are 대신 is 를 써요.', correction: 'She is a realist about money.' });
});

test('맞은 문장인데 AI 가 correction 을 써도 "" 로 비운다 · 다른 키는 버린다', async () => {
  const { ask } = fakeAsk('{"correct": true, "feedback": "잘 썼어요", "correction": "She is a realist.", "score": 10}');
  const out = await checkSentence({ ...INPUT, sentence: 'She is a realist.' }, { ask });
  assert.deepEqual(out, { correct: true, feedback: '잘 썼어요', correction: '' });
});

test('피드백이 빈 글이면 FALLBACK 피드백으로 채운다', async () => {
  const { ask } = fakeAsk('{"correct": false, "feedback": "   ", "correction": "She is a realist."}');
  const out = await checkSentence(INPUT, { ask });
  assert.equal(out.feedback, FALLBACK.feedback);
  assert.equal(out.correction, 'She is a realist.');
});

test('처음에 JSON 이 아니면 다시 묻고, 두 번째 답을 쓴다', async () => {
  const { ask, calls } = fakeAsk('잘 모르겠어요.', '{"correct": true, "feedback": "좋아요", "correction": ""}');
  const out = await checkSentence(INPUT, { ask });
  assert.equal(calls.length, 2);
  assert.ok(calls[1].user.includes('"She are a realist about money."')); // 재질문에도 원래 데이터가 남아 있다
  assert.equal(out.correct, true);
});

test('끝까지 JSON 이 아니면 FALLBACK', quiet(async () => {
  const { ask, calls } = fakeAsk('JSON 못 써요');
  const out = await checkSentence(INPUT, { ask });
  assert.equal(calls.length, 3); // 처음 1번 + 재시도 2번
  assert.deepEqual(out, FALLBACK);
}));

test('키가 빠지거나 타입이 틀리면 FALLBACK', quiet(async () => {
  for (const reply of [
    '{"correct": "true", "feedback": "좋아요", "correction": ""}', // correct 가 글자
    '{"correct": true, "feedback": "좋아요"}',                    // correction 없음
    '[{"correct": true, "feedback": "좋아요", "correction": ""}]', // 객체 대신 배열
    'null',
  ]) {
    const { ask } = fakeAsk(reply);
    assert.deepEqual(await checkSentence(INPUT, { ask }), FALLBACK, reply);
  }
}));

test('AI 가 에러를 던져도 에러 대신 FALLBACK', quiet(async () => {
  const ask = async () => { throw new Error('engine not loaded'); };
  assert.deepEqual(await checkSentence(INPUT, { ask }), FALLBACK);
}));

test('buildPrompt: 언어 코드를 이름으로 바꾸고, 모르는 코드는 English · Korean', () => {
  const p = buildPrompt({ ...INPUT, language: 'ja', explainLang: 'en' });
  assert.match(p, /You are a kind but honest Japanese teacher/);
  assert.match(p, /in English\./);
  const q = buildPrompt({ ...INPUT, language: 'xx', explainLang: undefined });
  assert.match(q, /honest English teacher/);
  assert.match(q, /in Korean\./);
});
