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
  // 1. 서버에서 "이름표"(manifest)를 받는다. fetch 는 Promise 를 주므로 await 로 기다린다.
  //    r.json() 은 응답 글자를 JS 객체로 바꿔 준다. signal 은 취소 신호(D9 에서 사용).
  const manifest = await fetch(MANIFEST_URL, { signal }).then(r => r.json());
  // 2. 주소 후보 중 첫 번째('/model/{file}')의 {file} 자리에 실제 파일 이름을 끼워 넣는다.
  const address = MODEL_SOURCES[0].replace('{file}', manifest.file);
  // 3. 모델 파일을 요청한다. 이 시점엔 "헤더"만 도착했고, 3GB 본문은 아직 오는 중이다.
  const response = await fetch(address, { signal });
  // 4. fetch 는 404 같은 에러도 "성공"으로 친다. response.ok 가 false 면 직접 에러를 던진다.
  if (!response.ok) throw new Error(`모델 파일을 받는 데 실패했습니다: ${response.status} ${response.statusText}`);
  // 5. 서버가 알려 준 전체 크기. 헤더 값은 글자이거나 null 이다.
  const contentLength = response.headers.get('Content-Length');
  // 6. 있으면 숫자로 바꾸고(parseInt, 10진수), 없으면 manifest 의 size_bytes 로 대신한다.
  //    (0 으로 나누거나 NaN 이 되는 걸 막는다)
  const totalBytes = contentLength ? parseInt(contentLength, 10) : manifest.size_bytes;
  // 7. 지금까지 받은 바이트 수. 조각이 올 때마다 늘어난다. 값이 바뀌므로 let.
  let loadedBytes = 0;
  // 8. 본문 스트림에서 조각을 하나씩 꺼낼 "읽기 도구"를 만든다.
  const reader = response.body.getReader();
  // 9. 받은 조각들을 모아 둘 빈 배열.
  const chunks = [];
  // 10. 끝날 때까지 계속 반복한다. 끝나면 아래 break 로 빠져나간다.
  while (true) {
    // 11. 다음 조각을 기다린다. done 은 "다 읽었나", value 는 바이트 조각(Uint8Array).
    const { done, value } = await reader.read();
    // 12. 다 읽었으면 반복을 끝낸다. (이때 value 는 없다)
    if (done) break;
    // 13. 받은 조각을 배열에 보관한다.
    chunks.push(value);
    // 14. 조각의 바이트 수만큼 "받은 양"을 더한다.
    loadedBytes += value.length;
    // 15. 호출한 쪽에 진행 상황을 알린다. 콘솔에서는 (받은 양 / 전체 * 100)% 로 찍힌다.
    onProgress(loadedBytes, totalBytes);
  }
  // 16. 모은 조각들을 하나의 Blob(큰 파일 덩어리)으로 합쳐 돌려준다.
  return new Blob(chunks);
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
