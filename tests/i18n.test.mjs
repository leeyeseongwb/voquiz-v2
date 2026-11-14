// 화면 언어(한국어 · English · 中文) 테스트. static/i18n/i18n.js 는 브라우저용 일반 스크립트라 import 하면 globalThis.I18N 이 생긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../static/i18n/i18n.js';
const I = globalThis.I18N;

test('detect: 브라우저 언어로 화면 언어를 고른다', () => {
  assert.equal(I.detect('zh-CN'), 'zh'); assert.equal(I.detect('zh-TW'), 'zh');
  assert.equal(I.detect('ko-KR'), 'ko'); assert.equal(I.detect('en-US'), 'en'); assert.equal(I.detect('fr'), 'en');
  assert.equal(I.detect(undefined), 'en');
});

test('t: 한국어는 원문 그대로, 자리표시만 채운다', () => {
  I.lang = 'ko';
  assert.equal(I.t('{n}개 정답', { n: 3 }), '3개 정답');
  assert.equal(I.t('그대로'), '그대로');
});

test('t: 사전 · 패턴 · 누락', () => {
  I.add('en', { '{n}개 정답': '{n} correct' }, [[/^"(.+)" 의 오답 보기를 3개 만들 수 없어요.*$/, 'Not enough options for "$1".']]);
  I.lang = 'en';
  assert.equal(I.t('{n}개 정답', { n: 3 }), '3 correct');
  assert.equal(I.t('  {n}개 정답 ', { n: 1 }), '  1 correct ');   // 앞뒤 공백은 원문 그대로 (HTML 조각 이어 붙이기)
  assert.equal(I.t('"bank" 의 오답 보기를 3개 만들 수 없어요 (뜻이 다른 단어 부족).'), 'Not enough options for "bank".');
  assert.equal(I.t('없는 문구'), '없는 문구');
  assert.ok(I.missing.has('없는 문구'));
  assert.equal(I.t(''), '');
  assert.equal(I.t(null), '');
  I.lang = 'ko';
});

test('전역 _t 는 I18N.t 와 같다 (t 는 기존 코드의 지역 변수와 겹쳐서 쓰지 않는다)', () => {
  assert.equal(globalThis._t, I.t);
});

// ---- 사전 검사 (tools/i18n/check.mjs). 사전이 다 채워지기 전(계획 Task 3~7)에는 실패가 정상 ----
import { missingKeys, htmlKeys } from '../tools/i18n/check.mjs';

test('htmlKeys: 글자 · 속성 · data-i18n-html 은 모으고 script · data-no-i18n 은 건너뛴다', () => {
  const out = new Set();
  htmlKeys(`<body><p title="도움말">안녕 <b>세상</b></p><p data-i18n-html>이것은 <b>굵게</b></p>
    <div data-no-i18n><span>관리자</span></div><script>const a = "스크립트";</script><input placeholder="이름"></body>`, out);
  assert.deepEqual([...out].sort(), ['도움말', '세상', '안녕', '이것은 <b>굵게</b>', '이름'].sort());
});

for (const group of ['app', 'landing']) {
  for (const lang of ['en', 'zh']) {
    test(`사전: ${group} 화면 문구가 ${lang} 사전에 다 있다`, async () => {
      const miss = await missingKeys(group, lang);
      assert.deepEqual(miss.slice(0, 20), [], `빠진 문구 ${miss.length}개 — node tools/i18n/check.mjs ${group} --list`);
    });
  }
}

test('addAll: { 한국어: [영어, 중국어] } 표 하나로 두 언어를 넣는다', () => {
  I.addAll({ '저장': ['Save', '保存'] }, [[/^(\d+)개$/, '$1 items', '$1 个']]);
  I.lang = 'zh'; assert.equal(I.t('저장'), '保存'); assert.equal(I.t('3개'), '3 个');
  I.lang = 'en'; assert.equal(I.t('저장'), 'Save'); assert.equal(I.t('3개'), '3 items');
  I.lang = 'ko';
});

import { unwrappedLines } from '../tools/i18n/check.mjs';
for (const f of ['static/app/app.js', 'static/app/chat.js', 'static/app/report.js']) {
  test(`감싸기: ${f} 의 화면 문구가 모두 _t() 안에 있다`, () => {
    const left = unwrappedLines(f);
    assert.deepEqual(left.slice(0, 15), [], `감싸지 않은 한국어 ${left.length}줄`);
  });
}

// AI 모듈(ondevice)이 보내는 진행 · 오류 · 피드백 문구는 _t(…) 리터럴이 아니라서 사전 검사에 안 잡힌다 → 대표 문구를 직접 확인
test('AI 모듈 문구: 런타임 문구가 en · zh 로 바뀐다', async () => {
  await import('../static/i18n/i18n.js?g=runtime');
  await import('../static/i18n/app.dict.js?g=runtime');
  const R = globalThis.I18N;
  const samples = [
    '정확해요!', '정답은 abandon (to leave)', '(미응답)', '답안을 작성하지 않았습니다.', '정답과 일치하지 않습니다.',
    '첨삭에 실패했어요. 잠시 후 다시 시도해 주세요.', '"bank" 의 오답 보기를 3개 만들 수 없어요 (뜻이 다른 단어 부족).',
    '3쪽 단어 정리 중… (2/5)', '✅ 3쪽: 단어 12개 · 41.2초', '3 / 10 문항', '12 / 20 문항 · 다시 만드는 중 (묶음 2/4)',
    '주관식 채점 중 (2/5)', '채점 완료', '단어 12개', '취소했어요', '단어 보고 뜻 채워넣기 (주관식)', '🇺🇸 영어', '업데이트',
    '시험지 생성', '저장하러 가기', '답변을 만들지 못했어요. 다시 물어봐 주세요.', '모델 다운로드가 완료되었습니다.',
  ];
  for (const lang of ['en', 'zh']) {
    R.lang = lang;
    for (const s of samples) {
      const out = R.t(s);
      assert.ok(!/[가-힣]/.test(out), `${lang}: ${s} → ${out}`);
    }
  }
  R.lang = 'ko';
  assert.equal(R.t('정답은 abandon (버리다)'), '정답은 abandon (버리다)');
});

test('htmlKeys: data-i18n="키" 요소는 글자 대신 그 키를 모은다 (같은 한국어라도 뜻이 다른 곳)', () => {
  const out = new Set();
  htmlKeys(`<body><label><span data-i18n="뜻 표기: 단어장 뜻">한국어</span></label></body>`, out);
  assert.deepEqual([...out], ['뜻 표기: 단어장 뜻']);
});
