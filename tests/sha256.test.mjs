// sha256.js(모델 지문 검사용) 가 node 의 crypto 와 같은 답을 내는지 확인. 이미 통과하는 테스트.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { Sha256 } from '../static/app/ondevice/sha256.js';

test('빈 입력의 sha256', () => {
  assert.equal(new Sha256().hex(), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('조각 크기가 달라도 node crypto 와 같다', () => {
  for (const n of [1, 55, 56, 64, 65, 1000, 70000]) {
    const data = randomBytes(n);
    const s = new Sha256();
    for (let i = 0; i < n; i += 37) s.update(data.subarray(i, i + 37));
    assert.equal(s.hex(), createHash('sha256').update(data).digest('hex'), `길이 ${n}`);
  }
});
