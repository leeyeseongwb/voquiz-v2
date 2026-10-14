// ★ 직접 구현 — 모델 파일(약 3GB) 받기 + 브라우저 캐시에 저장
//
// 우리 서버(/model/...)에서 받는다. HuggingFace 는 중국에서 막혀서 안 쓴다.
// 한 번 받으면 Cache Storage 에 넣어 두고, 다음 방문부터는 네트워크 없이 꺼낸다.
// 화면(진행바)은 index.js 담당. 여기서는 DOM 을 안 만지고 onProgress 만 부른다.
//
// 연결된 부품
//   config.js     MANIFEST_URL, MODEL_SOURCES, MODEL_CACHE_NAME
//   hashCheck.js  verifyModelBlob(blob, manifest) — 다 받은 뒤 지문(sha256) 검사. 완성된 함수라 부르기만 하면 됨
//   engine.js     getEngine 이 downloadModel 이 준 Blob 으로 엔진을 만든다

import { MANIFEST_URL, MODEL_SOURCES, MODEL_CACHE_NAME } from './config.js';
import { verifyModelBlob } from './hashCheck.js';

/**
 * ★ 모델을 (필요하면 받아서) Blob 으로 돌려준다.
 * @param {(loadedBytes:number, totalBytes:number) => void} onProgress
 * @param {AbortSignal} [signal]
 * @returns {Promise<Blob>}
 */
export async function downloadModel(onProgress = () => {}, signal) {
  // TODO(핵심): manifest → 캐시 확인 → 주소 차례로 fetch → 조각 읽기+진행률 → verifyModelBlob → cache.put
  throw new Error('downloadModel 이 아직 구현되지 않았습니다 (static/app/ondevice/modelLoader.js)');
}

/** ★ 최신 버전 모델이 캐시에 있는지 (받지 않고 확인만). @returns {Promise<boolean>} */
export async function isModelCached() {
  // TODO(핵심): 구현
  throw new Error('isModelCached 가 아직 구현되지 않았습니다 (static/app/ondevice/modelLoader.js)');
}

/** ★ 우리 모델 캐시만 지운다 (caches.keys() 전부 지우면 다른 캐시까지 날아감). @returns {Promise<void>} */
export async function deleteModelCache() {
  // TODO(핵심): 구현
  throw new Error('deleteModelCache 가 아직 구현되지 않았습니다 (static/app/ondevice/modelLoader.js)');
}

// 개발용 콘솔 접근
if (typeof window !== 'undefined') window.VoDev = { ...(window.VoDev || {}), downloadModel, isModelCached, deleteModelCache, MANIFEST_URL, MODEL_SOURCES, MODEL_CACHE_NAME, verifyModelBlob };
