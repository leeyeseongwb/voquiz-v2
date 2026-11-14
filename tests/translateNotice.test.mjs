// 공지 번역 테스트. 진짜 AI 대신 가짜 ask 를 넘긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSections, translateNotice, translateNoticeAll } from '../static/app/ondevice/translateNotice.js';

test('parseSections: 칸 표시로 나누고, 마크다운 줄바꿈은 그대로', () => {
  const out = parseSections('[TITLE]\nServer maintenance\n[PEEK]\nTonight\n10 PM\n[BODY]\n# Notice\n- **Tonight** 10 PM\n- [Link](https://voquiz.com)');
  assert.deepEqual(out, { title: 'Server maintenance', peek: 'Tonight 10 PM', body: '# Notice\n- **Tonight** 10 PM\n- [Link](https://voquiz.com)' });
});

test('parseSections: ``` 로 감싸도 읽고, [TITLE] 이 없거나 비면 null', () => {
  assert.equal(parseSections('```\n[TITLE]\nHi\n[BODY]\n\n```').title, 'Hi');
  assert.equal(parseSections('Sorry, I cannot.'), null);
  assert.equal(parseSections('[TITLE]\n\n[BODY]\nx'), null);
});

test('translateNotice: 원문에 없던 칸은 비우고, 형식이 틀리면 한 번만 다시 묻는다', async () => {
  let calls = 0;
  const ask = async () => (++calls === 1 ? 'hmm' : '[TITLE]\nNew feature\n[PEEK]\n(empty)\n[BODY]\nText');
  const out = await translateNotice({ title: '새 기능', peek: '', body: '내용' }, 'en', { ask });
  assert.equal(calls, 2);
  assert.deepEqual(out, { title: 'New feature', peek: '', body: 'Text' });

  calls = 0;
  const fail = await translateNotice({ title: '새 기능' }, 'zh', { ask: async () => { calls++; return 'no'; } });
  assert.equal(fail, null);
  assert.equal(calls, 2);
});

test('translateNoticeAll: en · zh 를 묻고, 실패한 언어는 빠진다', async () => {
  const ask = async (system) => (system.includes('Chinese') ? 'bad' : '[TITLE]\nHello\n[PEEK]\n[BODY]\n');
  const out = await translateNoticeAll({ title: '안녕' }, { ask });
  assert.deepEqual(Object.keys(out), ['en']);
  assert.equal(out.en.title, 'Hello');
});
