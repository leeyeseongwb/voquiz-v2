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
// 싱글톤 상태는 함수 밖(모듈)에 둬야 호출이 끝나도 사라지지 않는다.
// 엔진 자체가 아니라 "만드는 중인 Promise"를 저장해야 동시에 두 번 불러도 하나만 만들어진다.
let enginePromise = null;
let engineLoaded = false; // 엔진이 그래픽 메모리에 다 올라왔는지 (화면이 "모델 올리는 중" 안내를 고를 때 씀)

export function getEngine(onProgress, signal) {
  if (!enginePromise) {
    enginePromise = (async () => {
      const gpuSupported = await checkGPUSupport(); // 엔진을 만들기 전에 GPU 지원 여부를 확인
      if (!gpuSupported) { // GPU 지원이 없으면 에러를 던진다
        throw new Error('WebGPU를 지원하지 않는 환경입니다. 최신 브라우저를 사용하여주세요. 원활한 실행을 위해 Chrome 사용을 권장합니다.');
      }
      const modelBlob = await downloadModel(onProgress, signal); // 모델을 다운로드하고 Blob으로 받는다. (Blob: 대용량 파일을 다루기 위한 객체)
      const { Engine } = await loadLiteRt(); // LiteRT-LM 라이브러리를 불러온다
      const engine = await Engine.create({ model: modelBlob }); // 엔진을 생성한다
      engineLoaded = true;
      return engine;
    })().catch((error) => { // 실패하면 싱글톤 상태를 초기화해서 다음 호출 때 다시 시도할 수 있게 한다
      enginePromise = null;
      engineLoaded = false;
      throw error;
    });
  }
  return enginePromise;
}

/** 이번 접속에서 엔진이 이미 올라와 있는지. false 면 다음 질문 때 모델(약 3GB)을 올리느라 수십 초 걸린다. */
export function isEngineLoaded() {
  return engineLoaded;
}

// AI 는 한 번에 한 질문만 받는다. 백그라운드 작업(단어 추출 · 문제 생성)이 도는 중에 채점 · 첨삭 · 튜터가 끼어들면
// 같은 엔진에 대화가 겹치므로, 질문을 줄 세워 앞의 것이 끝난 뒤에 보낸다.
let aiQueue = Promise.resolve();
function withAiTurn(fn) {
  const turn = aiQueue.then(fn, fn);
  aiQueue = turn.catch(() => {}); // 앞 질문이 실패해도 줄은 계속 간다
  return turn;
}

/**
 * Gemma 대화 틀은 user → assistant → user … 순서가 번갈아야 하고 user 로 시작해야 한다 (어기면 에러).
 * 튜터 기록은 slice(-8) 때문에 assistant 로 시작하거나, 답 실패로 user 가 두 번 연속일 수 있어서 정리한다.
 * @param {{role:string,content:string}[]} messages
 */
function toAlternatingTurns(messages) {
  const turns = [];
  for (const msg of messages) {
    if (!turns.length && msg.role !== 'user') continue; // 맨 앞의 assistant 는 버린다
    const last = turns[turns.length - 1];
    if (last && last.role === msg.role) last.content += '\n' + msg.content; // 같은 역할이 연속이면 하나로 합친다
    else turns.push({ role: msg.role, content: msg.content });
  }
  return turns;
}

/** 사용자가 취소했을 때 던지는 에러. 부르는 쪽은 e.name === 'AbortError' 로 실패와 구분한다 */
export function abortError() {
  return new DOMException('취소했어요', 'AbortError');
}

/**
 * promise 를 기다리되, signal 이 abort 되면 그 자리에서 AbortError 로 끝낸다.
 * promise 자체(엔진 올리기 · AI 질문)는 멈추지 않고 뒤에서 마저 끝난다. 화면만 바로 돌려받는 용도.
 * @template T
 * @param {Promise<T>} promise
 * @param {AbortSignal} [signal]
 * @returns {Promise<T>}
 */
export function untilAborted(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) { promise.catch(() => {}); return Promise.reject(abortError()); }
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * ★ 규칙글 + 질문 → AI 의 답 글 전체.
 * @param {string} systemPrompt
 * @param {string|{role:string,content:string}[]} userMessage  글 하나, 또는 대화 기록 배열(튜터)
 * @param {{temperature?:number, maxTokens?:number, signal?:AbortSignal}} [options]
 *   signal: abort 되면 줄 서서 기다리던 질문은 보내지 않고, 답을 쓰는 중이면 멈추고, AbortError 로 끝난다
 * @returns {Promise<string>}
 */
export function runPrompt(systemPrompt, userMessage, options = {}) {
  const { signal, ...samplerParams } = options; // signal 은 샘플링 옵션이 아니라서 따로 뺀다
  return untilAborted(withAiTurn(() => runPromptNow(systemPrompt, userMessage, samplerParams, signal)), signal);
}

async function runPromptNow(systemPrompt, userMessage, options, signal) {
  if (signal?.aborted) throw abortError(); // 차례를 기다리는 동안 사용자가 취소했으면 보내지 않는다
  const engine = await getEngine(); // 싱글톤 엔진을 가져온다
  // 글 하나면 그게 질문. 대화 기록 배열(튜터)이면 마지막이 이번 질문이고, 그 앞은 이미 오간 대화다.
  const messages = Array.isArray(userMessage) ? toAlternatingTurns(userMessage) : [{ role: 'user', content: userMessage }];
  const history = messages.slice(0, -1); // 지난 대화 (학생 질문 + AI 답)
  const question = messages[messages.length - 1]; // 이번에 답할 질문
  //createConversation은 대화를 생성하는 메서드로, preface와 sessionConfig를 설정할 수 있다. preface에는 시스템 메시지와 지난 대화를 넣고(답을 새로 만들지 않고 그대로 기억만 시킨다), sessionConfig에는 샘플링 옵션을 설정한다.
  const conversation = await engine.createConversation({
    preface: { messages: [{ role: 'system', content: systemPrompt }, ...history] },
    sessionConfig: { samplerParams: options },
  }); // 대화 생성
  const stop = () => conversation.cancel(); // 답을 쓰는 중에 취소하면 생성을 멈춘다 (다음 질문이 빨리 차례를 받게)
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const t0 = performance.now(); // 측정: 질문 하나에 걸린 시간 · 토큰 수 (느린 원인 찾기용)
    const response = await conversation.sendMessage(question.content); // 이번 질문만 보내고 답을 받는다
    if (signal?.aborted) throw abortError(); // 멈춘 답은 중간에 잘린 글이라 쓰지 않는다
    const text = (response?.content ?? []).map(c => c.text ?? '').join(''); // 답 글
    const sec = (performance.now() - t0) / 1000;
    const tokens = await conversation.getTokenCount().catch(() => '?'); // 규칙글 + 질문 + 답을 합친 토큰 수
    console.info(`[AI] ${sec.toFixed(1)}초 · 전체 ${tokens}토큰 · 답 ${text.length}글자 · 끝: ${JSON.stringify(text.slice(-30))}`);
    return text;
  } finally {
    signal?.removeEventListener('abort', stop);
    await conversation.delete(); // 성공 여부와 관계없이 대화 정리 (delete 도 async)
  }
}

// Gemma 4 생각 모드: 답 앞에 <|channel>thought …생각… <channel|> 이 붙어 나온다.
// 라이브러리가 channels.thought 로 따로 나눠 주면 그걸 쓰고, 글 안에 섞여 오면 여기서 떼어 낸다.
const THOUGHT_OPEN = '<|channel>';
const THOUGHT_CLOSE = '<channel|>';
function partText(content) {
  if (typeof content === 'string') return content;
  return (content ?? []).map(c => c.text ?? '').join('');
}
function splitThought(raw, channelThought) {
  const i = raw.indexOf(THOUGHT_OPEN);
  if (i < 0) return { thought: channelThought, text: raw };
  const j = raw.indexOf(THOUGHT_CLOSE, i);
  const inner = raw.slice(i + THOUGHT_OPEN.length, j < 0 ? undefined : j).replace(/^thought\s*/, '');
  const text = raw.slice(0, i) + (j < 0 ? '' : raw.slice(j + THOUGHT_CLOSE.length));
  return { thought: channelThought + inner, text: text.trimStart() };
}

/**
 * runPrompt 의 스트리밍판 (튜터 화면용). 생각과 답이 한 조각씩 올 때마다 onUpdate 로 지금까지 모인 글을 알린다.
 * signal 이 abort 되면 그 자리에서 멈추고 거기까지의 글을 돌려준다.
 * @param {string} systemPrompt
 * @param {string|{role:string,content:string}[]} userMessage
 * @param {{temperature?:number, thinking?:boolean, signal?:AbortSignal,
 *          onUpdate?:(p:{thought:string, text:string}) => void}} [options]
 * @returns {Promise<{thought:string, text:string}>}
 */
export function streamPrompt(systemPrompt, userMessage, options = {}) {
  return withAiTurn(() => streamPromptNow(systemPrompt, userMessage, options));
}

async function streamPromptNow(systemPrompt, userMessage, { temperature, thinking = false, signal, onUpdate }) {
  if (signal?.aborted) return { thought: '', text: '' }; // 차례를 기다리는 동안 사용자가 멈췄으면 보내지 않는다
  const engine = await getEngine();
  const messages = Array.isArray(userMessage) ? toAlternatingTurns(userMessage) : [{ role: 'user', content: userMessage }];
  const history = messages.slice(0, -1);
  const question = messages[messages.length - 1];
  const preface = { messages: [{ role: 'system', content: systemPrompt }, ...history] };
  if (thinking) preface.extra_context = { enable_thinking: true }; // 대화 틀(chat template)의 enable_thinking 을 켠다
  const conversation = await engine.createConversation({
    preface,
    sessionConfig: temperature === undefined ? {} : { samplerParams: { temperature } },
  });
  const reader = conversation.sendMessageStreaming(question.content).getReader();
  const stop = () => { reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', stop, { once: true });
  let raw = '';
  let channelThought = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      raw += partText(value?.content); // 조각마다 새로 생긴 글만 온다
      channelThought += value?.channels?.thought ?? '';
      onUpdate?.(splitThought(raw, channelThought));
    }
  } catch (err) {
    if (!signal?.aborted) throw err; // 사용자가 멈춘 거면 에러가 아니다
  } finally {
    signal?.removeEventListener('abort', stop);
    await conversation.delete();
  }
  return splitThought(raw, channelThought);
}

/** ★ 엔진을 메모리에서 내린다 (설정의 "캐시 삭제"가 부름). */
export async function unloadEngine() {
  if (!enginePromise) return;
  const pending = enginePromise;
  enginePromise = null; // 싱글톤 상태 초기화
  engineLoaded = false;
  try {
    const engine = await pending;
    await engine.delete(); // 엔진 삭제
  } catch {
    // 만들다 실패한 엔진은 지울 것도 없다
  }
}

// 개발용: 콘솔에서 바로 시험해 볼 수 있게 꺼내 둔다 (예: await VoDev.runPrompt('너는 선생님', '안녕'))
if (typeof window !== 'undefined') window.VoDev = { ...(window.VoDev || {}), checkGPUSupport, getEngine, runPrompt, unloadEngine };
