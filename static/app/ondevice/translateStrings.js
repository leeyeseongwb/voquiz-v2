// 짧은 문구 여러 개를 한 번에 번역한다 (랜딩 페이지 관리자 "🌐 번역" 패널이 쓴다).
//
// 한 줄 문구는 번호를 붙여 여러 개를 한 번에 묻는다:   1) 문구  →  1) translation
// 여러 줄 문구(소식 본문 같은 마크다운)는 하나씩 묻는다.
// 답에서 빠진 번호는 하나씩 한 번 더 묻고, 그래도 안 되면 결과에서 뺀다 (화면엔 한국어 원문이 남는다).

const LANG_NAMES = { en: 'English', zh: 'Simplified Chinese' };
const BATCH = 12;

function buildSystem(lang) {
  return `You translate Korean text from the website of VoQuiz (an AI vocabulary-quiz app) into ${LANG_NAMES[lang]}.

[RULES]
1. Translate naturally, like a real product website. Keep it about the same length.
2. Keep HTML tags (<b>, <em>, <br>, <a ...>) and Markdown (**bold**, # heading, - list, [text](url)) exactly where they belong.
3. Keep placeholders like {name}, numbers, emoji, URLs and product names (VoQuiz, Gemma, TOEFL, SAT, PDF) as they are.
4. Output ONLY the translation in the requested format. No explanation.`;
}

/**
 * "1) …" 번호 줄 답 → Map(번호 → 번역)
 * @param {string} raw
 */
export function parseNumbered(raw) {
  const out = new Map();
  for (const line of String(raw || '').split('\n')) {
    const m = line.match(/^\s*(\d+)\s*[).:]\s?(.*)$/);
    if (m && m[2].trim()) out.set(Number(m[1]), m[2].trim());
  }
  return out;
}

function cleanSingle(raw) {
  return String(raw || '').replace(/^```[a-z]*\n?|```\s*$/gim, '').trim();
}

/**
 * @param {string[]} items  한국어 문구들
 * @param {'en'|'zh'} lang
 * @param {{ask?:Function, signal?:AbortSignal, onProgress?:(done:number, total:number)=>void}} [opts]
 * @returns {Promise<Map<string,string>>}  원문 → 번역 (실패한 것은 빠짐)
 */
export async function translateStrings(items, lang, opts = {}) {
  if (!LANG_NAMES[lang]) throw new Error(`모르는 언어: ${lang}`);
  const ask = opts.ask ?? (await import('./engine.js')).runPrompt;
  const q = (user) => ask(buildSystem(lang), user, { temperature: 0, signal: opts.signal });
  const uniq = [...new Set(items.map(s => String(s).trim()).filter(Boolean))];
  const result = new Map();
  let done = 0;
  const tick = () => opts.onProgress?.(done, uniq.length);

  const one = async (src) => {
    const t = cleanSingle(await q(`Translate this. Output only the translation.\n\n${src}`));
    if (t) result.set(src, t);
  };

  const single = uniq.filter(s => !s.includes('\n'));
  const multi = uniq.filter(s => s.includes('\n'));

  for (let i = 0; i < single.length; i += BATCH) {
    const batch = single.slice(i, i + BATCH);
    const raw = await q(`Translate each numbered line. Answer with the same numbers, one per line, like "1) ...".\n\n`
      + batch.map((s, j) => `${j + 1}) ${s}`).join('\n'));
    const got = parseNumbered(raw);
    for (let j = 0; j < batch.length; j++) {
      if (got.has(j + 1)) result.set(batch[j], got.get(j + 1));
      else await one(batch[j]);           // 답에서 빠진 줄은 하나씩 다시
      done++;
    }
    tick();
  }
  for (const src of multi) {
    await one(src);
    done++;
    tick();
  }
  return result;
}
