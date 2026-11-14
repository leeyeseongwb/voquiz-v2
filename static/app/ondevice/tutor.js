// AI 튜터 채팅. v1 의 튜터(CHAT_SYSTEM + chatOnDevice)를 v2 엔진(runPrompt)에 옮긴 것.
// runPrompt 가 완성되면 바로 돈다. 다듬기(규칙 뚫기 시험, 기록 길이, 말투)는 ★ 직접 할 일.
// 부르는 곳: app.js 의 sendChat() → OnDevice.chat(최근 8개 대화)

import { runPrompt, streamPrompt } from './engine.js';

// v1(VoQuiz/static/app/ai_grade.js)의 영어 튜터를 여러 언어로 넓힌 것.
// 어떤 언어를 묻는지는 따로 고르지 않고 AI 가 단어 · 대화를 보고 판단한다 (모르면 영어).
// 설명 · 번역 · 거절 문구의 언어는 화면 언어(ko | en | zh)를 따른다. ko 면 예전 규칙글과 같다.
const TUTOR_LANGS = {
  ko: { name: 'Korean', a: 'a', students: 'Korean students', refuse: '저는 외국어 단어 학습만 도와드릴 수 있어요 🙂 궁금한 단어나 표현을 물어봐 주세요!' },
  en: { name: 'English', a: 'an', students: 'English-speaking students', refuse: 'I can only help with learning foreign-language vocabulary 🙂 Ask me about a word or expression!' },
  zh: { name: 'Simplified Chinese', a: 'a', students: 'Chinese-speaking students', refuse: '我只能帮助学习外语单词 🙂 请问我你想了解的单词或表达吧！' },
};
export function chatSystem(lang = 'ko') {
  const L = TUTOR_LANGS[lang] || TUTOR_LANGS.ko;
  return `You are a friendly foreign-language vocabulary tutor for ${L.students}.
The student may be learning English, Chinese, Japanese, Spanish, French, German, or any other language.
ONLY help with vocabulary and language learning: word meanings, usage, example sentences, synonyms/antonyms, nuance, collocations, pronunciation, and grammar related to words.
Work out which language the student is asking about from the word itself or the conversation. If it is unclear, assume English.
For Chinese words, add pinyin with tone marks (e.g., 学习 xuéxí). For Japanese words, add the kana reading (e.g., 勉強 べんきょう).
Write example sentences in the language being learned, followed by ${L.a} ${L.name} translation.
If the question is NOT about words or language learning (e.g., personal chat, math, coding, news, politics, other unrelated topics), do NOT answer it. Politely refuse in ${L.name} and steer back, exactly like: "${L.refuse}"
Explain in ${L.name} unless the student writes their question in another language. Keep answers clear and concise.`;
}
export const CHAT_SYSTEM = chatSystem('ko');

/**
 * @param {{role:'user'|'assistant', content:string}[]} messages  최근 대화 (마지막이 학생 질문)
 * @returns {Promise<string|null>} 답. 실패하면 null (화면이 "답변을 만들지 못했어요"를 띄움)
 */
export async function chatOnDevice(messages, lang = 'ko') {
  try {
    // v1 은 engine.chat.completions.create({ messages:[system, ...messages], temperature:0.4 }) 였다.
    // v2 에서는 runPrompt 가 대화 배열을 받아서 같은 일을 한다.
    return await runPrompt(chatSystem(lang), messages, { temperature: 0.4 });
  } catch (err) {
    console.error('[온디바이스] 채팅 실패:', err);
    return null;
  }
}

/**
 * 튜터 화면용: 생각과 답을 한 글자씩 받는다. 실패하면 에러를 그대로 던진다 (화면이 안내).
 * @param {{role:'user'|'assistant', content:string}[]} messages  최근 대화 (마지막이 학생 질문)
 * @param {{thinking?:boolean, signal?:AbortSignal, onUpdate?:(p:{thought:string,text:string})=>void, lang?:string}} [options]
 * @returns {Promise<{thought:string, text:string}>}
 */
export function chatStreamOnDevice(messages, { thinking, signal, onUpdate, lang } = {}) {
  return streamPrompt(chatSystem(lang), messages, { temperature: 0.4, thinking, signal, onUpdate });
}
