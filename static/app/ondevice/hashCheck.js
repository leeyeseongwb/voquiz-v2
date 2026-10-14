// 모델 파일 지문(sha256) 검사. 받은 파일이 깨지지 않았는지 manifest 의 sha256 과 비교한다.
// modelLoader.js 의 downloadModel 이 다 받은 뒤 캐시에 넣기 전에 한 줄로 부른다:
//   const check = await verifyModelBlob(blob, manifest, (done, total) => ..., signal);
//   if (!check.ok) throw new Error('모델 파일이 손상됐어요 (sha256 불일치)');

import { VERIFY_MODEL_HASH } from './config.js';

/**
 * Blob 의 sha256 을 worker 에서 계산한다.
 * @param {Blob} blob
 * @param {(done:number, total:number) => void} [onProgress]
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>} 64글자 hex
 */
export function sha256OfBlob(blob, onProgress = () => {}, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./hashWorker.js', import.meta.url), { type: 'module' });
    const stop = () => { worker.terminate(); reject(new DOMException('해시 계산을 취소했어요', 'AbortError')); };
    if (signal?.aborted) return stop();
    signal?.addEventListener('abort', stop, { once: true });
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.done, m.total);
      else {
        worker.terminate();
        signal?.removeEventListener('abort', stop);
        m.type === 'done' ? resolve(m.hex) : reject(new Error(m.message));
      }
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || '해시 worker 오류')); };
    worker.postMessage({ blob });
  });
}

/**
 * 받은 모델이 manifest 와 같은지 확인한다. 크기 → sha256 순서 (크기가 다르면 해시는 안 봄).
 * @param {Blob} blob
 * @param {{size_bytes?:number, sha256?:string}} manifest
 * @returns {Promise<{ok:boolean, reason:string, actual?:string, ms:number}>}
 */
export async function verifyModelBlob(blob, manifest, onProgress, signal) {
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  if (manifest?.size_bytes && blob.size !== manifest.size_bytes) {
    return { ok: false, reason: `크기 불일치: 받은 ${blob.size} / 기대 ${manifest.size_bytes}`, ms: ms() };
  }
  if (!VERIFY_MODEL_HASH || !manifest?.sha256) return { ok: true, reason: '해시 검사 생략', ms: ms() };
  const actual = await sha256OfBlob(blob, onProgress, signal);
  const ok = actual === manifest.sha256.toLowerCase();
  console.log(`[해시] ${ok ? '일치' : '불일치'} ${actual} (${ms()}ms)`);
  return { ok, reason: ok ? 'sha256 일치' : 'sha256 불일치', actual, ms: ms() };
}
