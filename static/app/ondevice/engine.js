// ★ 직접 구현 — Gemma 4 엔진. 모델을 그래픽 메모리에 올리고(한 번만) 질문을 보내 답 글을 받는다.
// 추출 · 문제 만들기 · 채점 · 첨삭 · 튜터가 전부 runPrompt 하나를 거친다.
//
// 라이브러리: runtime.js 의 loadLiteRt() → { Engine, SamplerType }
//   엔진 만들기   Engine.create({ model: blob, mainExecutorSettings: { maxNumTokens } })
//   대화 만들기   engine.createConversation({ preface: { messages }, sessionConfig })
//   질문 보내기   conversation.sendMessage(글) → { content: [{ type:'text', text }] }
//   정리         conversation.delete() · engine.delete()
// 자세한 건 21일 완성표 1주 D5 · 2주 D8 카드와 4부 읽기 자료 R5 참고.

import { loadLiteRt } from './runtime.js';
import { downloadModel } from './modelLoader.js';

// ---- v1(VoQuiz/static/app/ai_grade.js)에서 그대로 가져온 코드 ----
export async function checkGPUSupport() { // async는 코드 안에 await를 해야하는 느린 작업이 있을 떄 쓰임
    if (!navigator.gpu) return false;
    try {
    const adapter = await navigator.gpu.requestAdapter();
    return adapter !== null;
    } catch {
    return false;
    }
}
// ---- v1 코드 끝 ----

/**
 * ★ 엔진을 한 번만 만들어 다시 쓴다 (싱글톤). 동시에 두 번 불러도 하나만 만들어져야 한다.
 * 실패하면 저장해 둔 상태를 되돌려서 다음 호출 때 다시 시도할 수 있어야 한다.
 * @param {(loadedBytes:number, totalBytes:number) => void} [onProgress]  모델 받는 진행률 (downloadModel 로 넘김)
 * @param {AbortSignal} [signal]
 * @returns {Promise<object>} 엔진
 */
export async function getEngine(onProgress, signal) {
  // TODO(핵심): 구현 — checkGPUSupport → downloadModel(onProgress, signal) → loadLiteRt → Engine.create
  throw new Error('getEngine 이 아직 구현되지 않았습니다 (static/app/ondevice/engine.js)');
}

/**
 * ★ 규칙글 + 질문 → AI 의 답 글 전체.
 * @param {string} systemPrompt
 * @param {string|{role:string,content:string}[]} userMessage  글 하나, 또는 대화 기록 배열(튜터)
 * @param {{temperature?:number, maxTokens?:number}} [options]
 * @returns {Promise<string>}
 */
export async function runPrompt(systemPrompt, userMessage, options = {}) {
  // TODO(핵심): 구현 — 질문마다 새 대화를 만들고, 끝나면 delete
  throw new Error('runPrompt 가 아직 구현되지 않았습니다 (static/app/ondevice/engine.js)');
}

/** ★ 엔진을 메모리에서 내린다 (설정의 "캐시 삭제"가 부름). */
export function unloadEngine() {
  // TODO(핵심): 구현
  throw new Error('unloadEngine 이 아직 구현되지 않았습니다 (static/app/ondevice/engine.js)');
}

// 개발용: 콘솔에서 바로 시험해 볼 수 있게 꺼내 둔다 (예: await VoDev.runPrompt('너는 선생님', '안녕'))
if (typeof window !== 'undefined') window.VoDev = { ...(window.VoDev || {}), checkGPUSupport, getEngine, runPrompt, unloadEngine };
