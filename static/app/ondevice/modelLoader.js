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

// 서버에서 "이름표"(manifest: file · version · size_bytes · sha256)를 받는다.
async function fetchManifest(signal) {
  const r = await fetch(MANIFEST_URL, { signal });
  // fetch 는 404 같은 에러도 "성공"으로 친다. 직접 확인한다.
  if (r.status === 503) throw new Error('서버에 AI 모델 파일을 준비하는 중이에요. 잠시 후 다시 시도해 주세요.'); // 서버의 모델 파일이 덜 올라옴
  if (!r.ok) throw new Error(`모델 이름표를 받지 못했습니다: ${r.status} ${r.statusText}`);
  return r.json();
}

// 캐시 키 = 주소 + 버전. 모델이 새 버전으로 바뀌면 키가 달라져서 자동으로 새로 받는다.
// 실제로 받는 주소일 필요는 없다. 저장할 때와 찾을 때 같은 글자면 된다.
function cacheKey(manifest) {
  return `/model/${manifest.file}?v=${encodeURIComponent(manifest.version || manifest.sha256 || '')}`;
}

// 캐시를 연다. 브라우저가 Cache Storage 를 막아 두었으면(시크릿 창 등) null — 그때는 받기만 하고 저장은 못 한다.
async function openModelCache() {
  try {
    return await caches.open(MODEL_CACHE_NAME);
  } catch (err) {
    console.warn('[모델] 캐시를 열 수 없어요. 이번에는 받기만 합니다.', err);
    return null;
  }
}

/**
 * ★ 모델을 (필요하면 받아서) Blob 으로 돌려준다.
 * @param {(loadedBytes:number, totalBytes:number) => void} onProgress
 * @param {AbortSignal} [signal]
 * @returns {Promise<Blob>}
 */
export async function downloadModel(onProgress = () => {}, signal) {
  // 1. 이름표를 받는다. 캐시 키도 여기서 정해진다.
  const manifest = await fetchManifest(signal);
  const key = cacheKey(manifest);
  const cache = await openModelCache();

  // 2. 캐시에 같은 버전이 있으면 그걸 꺼내 쓴다.
  //    지문은 캐시에 넣기 전에 이미 검사했으니 여기서는 크기만 본다 (sha256 은 20~40초 걸려서 매번 하지 않는다).
  const cached = cache && await cache.match(key);
  if (cached) {
    const blob = await cached.blob(); // cache.match 는 Response 를 준다. .blob() 으로 꺼낸다.
    if (!manifest.size_bytes || blob.size === manifest.size_bytes) {
      onProgress(blob.size, blob.size); // 진행바를 한 번에 100% 로
      return blob;
    }
    console.warn(`[모델] 캐시 파일 크기가 달라요 (${blob.size} / ${manifest.size_bytes}). 지우고 다시 받습니다.`);
    await cache.delete(key);
  }

  // 3. 없으면 주소 후보를 차례로 시도한다. {file} 자리에 실제 파일 이름을 끼워 넣는다.
  let response = null;
  let lastError = null;
  for (const source of MODEL_SOURCES) {
    const address = source.replace('{file}', manifest.file);
    try {
      // 이 시점엔 "헤더"만 도착했고, 3GB 본문은 아직 오는 중이다.
      const r = await fetch(address, { signal });
      if (r.ok) { response = r; break; }
      lastError = new Error(`${address} → ${r.status} ${r.statusText}`);
    } catch (err) {
      if (signal?.aborted) throw err; // 사용자가 취소했으면 다음 후보로 가지 않는다
      lastError = err;
    }
  }
  if (!response) throw new Error(`모델 파일을 받는 데 실패했습니다 (fetch): ${lastError?.message}`);

  // 4. 조각(청크)으로 읽으며 진행률을 알린다.
  //    서버가 알려 준 전체 크기. 헤더 값은 글자이거나 null 이라 숫자로 바꾸고, 없으면 이름표의 size_bytes 로 대신한다.
  const contentLength = response.headers.get('Content-Length');
  const totalBytes = contentLength ? parseInt(contentLength, 10) : manifest.size_bytes;
  let loadedBytes = 0;
  const reader = response.body.getReader();
  const chunks = []; // 조각을 배열에 모았다가 Blob 으로 합친다 (decisions.md D9-1)
  while (true) {
    // 취소되면 fetch 에 넘긴 signal 때문에 여기서 AbortError 가 난다. 받은 조각은 그냥 버려진다.
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loadedBytes += value.length;
    onProgress(loadedBytes, totalBytes);
  }
  const blob = new Blob(chunks);
  chunks.length = 0; // 조각 배열은 이제 필요 없다 (Blob 만 남긴다)

  // 5. 지문 검사: 다 받은 직후, 캐시에 넣기 전. 크기가 다르면 바로 실패, 같으면 sha256 을 worker 에서 계산한다.
  //    같은 signal 을 넘겨서 검사 중에도 취소할 수 있다.
  const check = await verifyModelBlob(blob, manifest, undefined, signal);
  // '손상' 이라는 단어가 있어야 index.js 의 friendlyError 가 알맞은 안내를 고른다.
  if (!check.ok) throw new Error(`모델 파일이 손상됐어요 (${check.reason})`);

  // 6. 캐시에 넣는다. 저장이 실패해도(공간 부족 등) 받은 Blob 은 손에 있으니 이번엔 그대로 쓴다 (decisions.md D9-2).
  if (cache) {
    try {
      await cache.put(key, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } }));
      // 옛 버전 모델은 지운다 (안 지우면 버전이 바뀔 때마다 3GB 씩 쌓인다)
      const keep = new URL(key, location.href).href;
      for (const req of await cache.keys()) {
        if (req.url !== keep) await cache.delete(req);
      }
    } catch (err) {
      console.warn('[모델] 캐시에 저장하지 못했어요. 이번엔 그대로 쓰고, 다음 방문 때 다시 받습니다.', err);
    }
  }

  // 7. Blob 을 돌려준다.
  return blob;
}

/** ★ 최신 버전 모델이 캐시에 있는지 (받지 않고 확인만). @returns {Promise<boolean>} */
export async function isModelCached() {
  try {
    // caches.open 은 없으면 새로 만들어 버리니, 확인만 할 때는 has 로 먼저 본다.
    if (!(await caches.has(MODEL_CACHE_NAME))) return false;
    const manifest = await fetchManifest();
    const cache = await caches.open(MODEL_CACHE_NAME);
    return !!(await cache.match(cacheKey(manifest))); // 이름표 → 캐시 키 → match. 3GB 를 꺼내지 않는다.
  } catch (error) {
    console.warn('[모델] 캐시 확인 중 오류', error);
    return false;
  }
}

/** ★ 우리 모델 캐시만 지운다 (caches.keys() 전부 지우면 다른 캐시까지 날아감). @returns {Promise<void>} */
export async function deleteModelCache() {
  await caches.delete(MODEL_CACHE_NAME); // 없으면 false 를 줄 뿐 에러는 아니다
}

// 개발용 콘솔 접근
if (typeof window !== 'undefined') window.VoDev = { ...(window.VoDev || {}), downloadModel, isModelCached, deleteModelCache, MANIFEST_URL, MODEL_SOURCES, MODEL_CACHE_NAME, verifyModelBlob };
