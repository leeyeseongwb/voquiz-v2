// 번역 사전 검사: 화면에 나오는 한국어 문구 중 en · zh 사전에 없는 것을 찾는다.
//   node tools/i18n/check.mjs app       → 앱 (static/app + 서버 오류 문구)
//   node tools/i18n/check.mjs landing   → 랜딩 (static/index.html + 기본 소식)
// 누락이 있으면 목록을 출력하고 exit 1.
//
// 모으는 것
//   · JS : _t("…") · _t('…') · _t(`…`) 의 리터럴 (템플릿에 ${ 가 있으면 건너뜀 — 자리표시 {name} 을 쓸 것)
//   · HTML : 한국어가 든 글자 노드 · placeholder/title/aria-label/data-tip/alt 속성 · <title> · meta description
//            data-i18n-html 요소는 innerHTML 통째로 한 문구. <script>/<style>/data-no-i18n 요소 안은 건너뜀
//   · app.py : HTTPException(…, "…") / detail="…" 의 한국어
//   · admin.js : DEFAULT_NEWS 의 문자열 값
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HANGUL = /[가-힣]/;
const ATTRS = ['placeholder', 'title', 'aria-label', 'data-tip', 'alt'];
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const unescapeHtml = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

export const GROUPS = {
  app: {
    files: ['static/app/index.html', 'static/app/app.js', 'static/app/chat.js', 'static/app/report.html', 'static/app/report.js', 'app.py'],
    dicts: ['static/i18n/app.dict.js'],
  },
  landing: {
    files: ['static/index.html', 'static/script.js', 'static/admin.js'],
    dicts: ['static/i18n/landing.dict.js'],
  },
};

function jsKeys(src, out) {
  // _t( 뒤의 첫 문자열 리터럴
  const re = /\b_t\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`)/g;
  let m;
  while ((m = re.exec(src))) {
    const raw = m[1] ?? m[2] ?? m[3];
    if (m[3] !== undefined && raw.includes('${')) continue;
    const s = raw.replace(/\\n/g, '\n').replace(/\\(["'`\\])/g, '$1');
    if (HANGUL.test(s) && s.trim()) out.add(s.trim());
  }
}

function serverKeys(src, out) {
  const re = /(?:HTTPException\(\s*\d+\s*,\s*|detail\s*=\s*)"([^"]*)"/g;
  let m;
  while ((m = re.exec(src))) if (HANGUL.test(m[1])) out.add(m[1].trim());
}

function newsKeys(src, out) {
  const start = src.indexOf('const DEFAULT_NEWS');
  if (start < 0) return;
  const end = src.indexOf('];', start);
  const block = src.slice(start, end);
  const re = /\b(?:label|sublabel|tag|title|body):\s*"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(block))) if (HANGUL.test(m[1])) out.add(m[1].replace(/\\"/g, '"').trim());
}

// 아주 작은 HTML 훑개: 태그 깊이를 세면서 건너뛸 구역 · data-i18n-html 구역을 안다
export function htmlKeys(src, out) {
  src = src.replace(/<!--[\s\S]*?-->/g, '');
  const title = src.match(/<title>([\s\S]*?)<\/title>/);
  if (title && HANGUL.test(title[1])) out.add(norm(unescapeHtml(title[1])));
  const desc = src.match(/<meta\s+name="description"\s+content="([^"]*)"/);
  if (desc && HANGUL.test(desc[1])) out.add(norm(unescapeHtml(desc[1])));
  const body = src.slice(src.search(/<body[\s>]/));
  const tagRe = /<\/?([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
  const stack = [];   // { name, skip, html, start }
  let last = 0, m;
  const skipping = () => stack.some(s => s.skip || s.html);
  const text = (t) => {
    if (skipping()) return;
    const s = norm(unescapeHtml(t));
    if (HANGUL.test(s)) out.add(s);
  };
  while ((m = tagRe.exec(body))) {
    text(body.slice(last, m.index));
    last = tagRe.lastIndex;
    const [whole, nameRaw, attrs, selfClose] = m;
    const name = nameRaw.toLowerCase();
    if (whole.startsWith('</')) {
      // 맞는 여는 태그까지 꺼낸다
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          const el = stack[i];
          stack.length = i;
          if (el.html && !stack.some(s => s.skip || s.html)) {
            const inner = norm(body.slice(el.start, m.index));
            if (HANGUL.test(inner)) out.add(inner);
          }
          break;
        }
      }
      continue;
    }
    if (!skipping()) {
      for (const a of ATTRS) {
        const am = attrs.match(new RegExp(`\\s${a}="([^"]*)"`));
        if (am && HANGUL.test(am[1]) && !am[1].includes('${')) out.add(norm(unescapeHtml(am[1])));
      }
    }
    if (selfClose || VOID.has(name)) continue;
    const keyAttr = attrs.match(/\sdata-i18n="([^"]*)"/);
    if (keyAttr && !skipping()) out.add(keyAttr[1]);
    const el = { name, skip: name === 'script' || name === 'style' || /\sdata-no-i18n\b/.test(attrs) || !!keyAttr, html: /\sdata-i18n-html\b/.test(attrs), start: tagRe.lastIndex };
    if (el.skip && (name === 'script' || name === 'style')) {
      // 스크립트 · 스타일 내용은 태그로 훑지 않고 통째로 건너뛴다
      const close = body.indexOf(`</${name}>`, tagRe.lastIndex);
      tagRe.lastIndex = last = close < 0 ? body.length : close + name.length + 3;
      continue;
    }
    stack.push(el);
  }
  text(body.slice(last));
}

export function collectKeys(files) {
  const out = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    if (f.endsWith('.html')) htmlKeys(src, out);
    else if (f.endsWith('.py')) serverKeys(src, out);
    else {
      jsKeys(src, out);
      if (f.endsWith('admin.js')) newsKeys(src, out);
    }
  }
  return out;
}

// 묶음마다 새 I18N (?g= 로 모듈을 따로 불러서 앱 · 랜딩 사전이 섞이지 않게)
const cache = {};
async function loadDicts(group) {
  if (cache[group]) return cache[group];
  const q = `?g=${group}`;
  await import(pathToFileURL(path.join(ROOT, 'static/i18n/i18n.js')).href + q);
  const I = globalThis.I18N;
  { const files = GROUPS[group].dicts;
    for (const f of files) {
      if (fs.existsSync(path.join(ROOT, f))) await import(pathToFileURL(path.join(ROOT, f)).href + q);
    }
  }
  return (cache[group] = I);
}

export async function missingKeys(group, lang) {
  const I = await loadDicts(group);
  const keys = collectKeys(GROUPS[group].files);
  const prev = I.lang;
  I.lang = lang;
  const miss = [...keys].filter(k => I.lookup(k) === null);
  I.lang = prev;
  return miss.sort();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const group = process.argv[2] || 'app';
  let bad = 0;
  for (const lang of ['en', 'zh']) {
    const miss = await missingKeys(group, lang);
    bad += miss.length;
    console.log(`[${group}/${lang}] 빠진 문구 ${miss.length}개`);
    if (process.argv.includes('--list')) miss.forEach(k => console.log('  ' + JSON.stringify(k)));
  }
  process.exit(bad ? 1 : 0);
}

// ---- 감싸지 않은 한국어 찾기 (JS) ----
// 주석 · console.* · _t(…) 리터럴 · i18n-skip 구역을 빼고도 한국어가 남은 줄을 돌려준다.
export function unwrappedLines(file, from = 1, to = Infinity) {
  const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
  const out = [];
  let skip = false, block = false;
  lines.forEach((line, i) => {
    const n = i + 1;
    if (/i18n-skip-start/.test(line)) skip = true;
    if (/i18n-skip-end/.test(line)) { skip = false; return; }
    if (skip || n < from || n > to) return;
    let s = line;
    if (block) { const e = s.indexOf('*/'); if (e < 0) return; s = s.slice(e + 2); block = false; }
    s = s.replace(/\/\*[\s\S]*?\*\//g, '');
    const bs = s.indexOf('/*'); if (bs >= 0) { s = s.slice(0, bs); block = true; }
    if (/i18n-ok/.test(line)) return;
    if (/^\s*(\/\/|\*)/.test(s) || /\bconsole\.(log|info|warn|error|debug)\(/.test(s)) return;
    s = s.replace(/\b_t\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g, '_t(""');
    s = s.replace(/(^|[\s;,){}])\/\/.*$/, '$1');   // 줄 끝 주석
    if (HANGUL.test(s)) out.push(`${file}:${n}: ${line.trim().slice(0, 140)}`);
  });
  return out;
}
