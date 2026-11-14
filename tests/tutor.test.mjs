// AI 튜터 규칙글: 화면 언어로 설명하게
import test from 'node:test';
import assert from 'node:assert/strict';
import { chatSystem, CHAT_SYSTEM } from '../static/app/ondevice/tutor.js';

test('chatSystem: 기본(ko)은 예전 규칙글과 같다', () => {
  assert.equal(chatSystem('ko'), CHAT_SYSTEM);
  assert.match(CHAT_SYSTEM, /Explain in Korean/);
});
test('chatSystem: en · zh 는 그 언어로 설명하고 거절한다', () => {
  for (const [lang, name] of [['en', 'English'], ['zh', 'Simplified Chinese']]) {
    const s = chatSystem(lang);
    assert.match(s, new RegExp(`Explain in ${name}`));
    assert.match(s, new RegExp(`followed by an? ${name} translation`));
    assert.ok(!/[가-힣]/.test(s), `${lang} 규칙글에 한국어가 남았다`);
  }
});
