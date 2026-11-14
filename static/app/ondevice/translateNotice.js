// 공지 번역: 관리자가 한국어로 쓴 공지를 영어 · 중국어로 옮긴다.
// 관리자가 저장할 때 관리자 기기의 AI 로 한 번만 번역해서 서버에 같이 저장한다 → 보는 사람은 기다리지 않는다.
//
// 답 형식은 JSON 대신 [TITLE] [PEEK] [BODY] 칸 표시로 받는다.
// 본문은 마크다운이라 줄바꿈 · 따옴표가 많아서, 작은 모델이 JSON 이스케이프를 자주 틀리기 때문.

const LANG_NAMES = { en: 'English', zh: 'Simplified Chinese' };
const SECTIONS = ['TITLE', 'PEEK', 'BODY'];

function buildSystem(lang) {
  return `You translate a Korean app announcement into ${LANG_NAMES[lang]}.

[RULES]
1. Translate naturally for app users. Keep the meaning, tone and length.
2. Keep Markdown exactly: # headings, **bold**, lists, > quotes, links [text](url), \`code\`, line breaks. Never translate URLs.
3. Keep app names, numbers and dates as they are (VoQuiz stays VoQuiz).
4. Output ONLY the sections below, in this order, each marker on its own line. No explanation.

[TITLE]
(translated title)
[PEEK]
(translated one-line summary, or empty)
[BODY]
(translated body, or empty)`;
}

function buildUser({ title, peek, body }) {
  return `[TITLE]\n${title || ''}\n[PEEK]\n${peek || ''}\n[BODY]\n${body || ''}`;
}

/**
 * AI 답 → { title, peek, body }. [TITLE] 이 없으면 null (번역 실패).
 * @param {string} raw
 */
export function parseSections(raw) {
  const text = String(raw || '').replace(/^```[a-z]*\n?|```\s*$/gim, '');
  const marker = new RegExp(`^\\s*\\[(${SECTIONS.join('|')})\\]\\s*$`, 'gim');
  const found = [...text.matchAll(marker)];
  if (!found.some(m => m[1].toUpperCase() === 'TITLE')) return null;
  const out = { title: '', peek: '', body: '' };
  found.forEach((m, i) => {
    const end = i + 1 < found.length ? found[i + 1].index : text.length;
    out[m[1].toLowerCase()] = text.slice(m.index + m[0].length, end).trim();
  });
  if (!out.title) return null;
  out.title = out.title.split('\n')[0].trim();
  out.peek = out.peek.split('\n').map(s => s.trim()).filter(Boolean).join(' ');
  return out;
}

/**
 * 공지 하나를 한 언어로 번역한다. 실패하면 한 번 더 묻고, 그래도 안 되면 null.
 * @param {{title:string, peek?:string, body?:string}} notice  한국어 원문
 * @param {'en'|'zh'} lang
 * @param {{ask?:Function, signal?:AbortSignal}} [opts]  ask: 가짜 AI (node 테스트용)
 * @returns {Promise<{title:string, peek:string, body:string}|null>}
 */
export async function translateNotice(notice, lang, opts = {}) {
  if (!LANG_NAMES[lang]) throw new Error(`모르는 언어: ${lang}`);
  const ask = opts.ask ?? (await import('./engine.js')).runPrompt;
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await ask(buildSystem(lang), buildUser(notice), { temperature: 0, signal: opts.signal });
    const out = parseSections(raw);
    if (out) {
      // 원문에 없던 칸은 비워 둔다 (AI 가 "(empty)" 같은 걸 써도 안 보이게)
      if (!(notice.peek || '').trim()) out.peek = '';
      if (!(notice.body || '').trim()) out.body = '';
      return out;
    }
    console.warn(`translateNotice(${lang}): 답 형식이 틀려서 다시 물음`, raw);
  }
  return null;
}

/**
 * 공지를 영어 · 중국어로 번역해 { en:{…}, zh:{…} } 로. 실패한 언어는 빠진다 (그 언어 화면엔 한국어 원문이 보임).
 * @param {{title:string, peek?:string, body?:string}} notice
 * @param {{ask?:Function, signal?:AbortSignal}} [opts]
 */
export async function translateNoticeAll(notice, opts = {}) {
  const out = {};
  for (const lang of Object.keys(LANG_NAMES)) {
    const t = await translateNotice(notice, lang, opts);
    if (t) out[lang] = t;
  }
  return out;
}
