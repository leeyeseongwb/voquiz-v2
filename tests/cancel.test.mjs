// 단어장 만들기 취소 테스트. 진짜 AI 없이 가짜 ask · 가짜 Promise 로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractWordsFromText } from '../static/app/ondevice/extractWords.js';
import { untilAborted } from '../static/app/ondevice/engine.js';

test('extractWordsFromText: 취소 신호(signal)가 AI 질문까지 넘어간다', async () => {
  const ctl = new AbortController();
  let got;
  const ask = async (system, user, o) => { got = o.signal; return '[]'; };
  await extractWordsFromText('abandon', { language: 'en', meaningLang: 'ko', page: 1, ask, signal: ctl.signal });
  assert.equal(got, ctl.signal);
});

test('extractWordsFromText: AI 질문이 AbortError 로 끝나면 다시 묻지 않고 그대로 던진다', async () => {
  let calls = 0;
  const ask = async () => { calls++; throw new DOMException('취소했어요', 'AbortError'); };
  await assert.rejects(
    extractWordsFromText('abandon', { language: 'en', meaningLang: 'ko', page: 1, ask }),
    { name: 'AbortError' },
  );
  assert.equal(calls, 1);
});

test('untilAborted: 기다리는 중에 취소하면 promise 가 안 끝나도 바로 AbortError', async () => {
  const ctl = new AbortController();
  const never = new Promise(() => {});
  const p = untilAborted(never, ctl.signal);
  ctl.abort();
  await assert.rejects(p, { name: 'AbortError' });
});

test('untilAborted: 이미 취소된 신호면 바로 AbortError, 신호가 없으면 원래 결과', async () => {
  const ctl = new AbortController();
  ctl.abort();
  await assert.rejects(untilAborted(Promise.resolve(1), ctl.signal), { name: 'AbortError' });
  assert.equal(await untilAborted(Promise.resolve(2)), 2);
  assert.equal(await untilAborted(Promise.resolve(3), new AbortController().signal), 3);
});
