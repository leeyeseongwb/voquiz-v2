// 큰 파일을 여러 조각으로 나눠 동시에 받는다 (HTTP Range 요청) + 받은 조각은 저장해 두고 이어 받는다.
//
// 왜: 2.8GB 를 연결 하나로 받으면, 먼 곳(중국 등)에서는 회선이 조금만 흔들려도 그 연결이 크게 느려지고,
//     끊기면 처음부터 다시 받아야 한다. 조각으로 나누면
//       · 연결 여러 개가 동시에 받아서 하나가 느려져도 전체는 덜 느려지고
//       · 조각 하나가 실패하면 그 조각(32MB)만 다시 받고
//       · 다 받은 조각은 store(Cache Storage)에 남아서, 새로고침 · 취소 뒤에도 이어 받는다.
//
// 주소가 여러 개면(urls) 앞에서부터 쓰다가, 실패하면 다음 주소로 바꿔서 계속 받는다.
// 서버가 Range 를 지원하지 않으면(206 대신 200) RangeUnsupportedError 를 던진다 → 부르는 쪽이 한 번에 받기로 돌아간다.

export class RangeUnsupportedError extends Error {
  constructor(msg) { super(msg); this.name = 'RangeUnsupportedError'; }
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason ?? new DOMException('취소했어요', 'AbortError'));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason ?? new DOMException('취소했어요', 'AbortError')); }, { once: true });
});

/**
 * @param {object} o
 * @param {string[]} o.urls            받을 주소 후보 (앞에서부터)
 * @param {number}   o.total           파일 전체 크기 (바이트)
 * @param {number}   [o.partSize]      조각 크기 (기본 32MB)
 * @param {number}   [o.concurrency]   동시에 받을 조각 수 (기본 4)
 * @param {number}   [o.maxRetries]    조각 하나를 다시 받는 최대 횟수 (기본 8)
 * @param {{get(i:number):Promise<Blob|null>, put(i:number, b:Blob):Promise<void>}} [o.store]  이어받기 저장소
 * @param {(loaded:number, total:number) => void} [o.onProgress]
 * @param {AbortSignal} [o.signal]
 * @param {typeof fetch} [o.fetchFn]   테스트용 가짜 fetch
 * @param {number}   [o.backoffMs]     다시 받기 전 기다림의 시작값 (기본 1초, 두 배씩 최대 15초)
 * @returns {Promise<Blob>}
 */
export async function fetchInParts(o) {
  const {
    urls, total, partSize = 32 * 1024 * 1024, concurrency = 4, maxRetries = 8,
    store = null, onProgress = () => {}, signal, fetchFn = fetch, backoffMs = 1000,
  } = o;
  if (!urls?.length) throw new Error('받을 주소가 없어요');
  if (!(total > 0)) throw new RangeUnsupportedError('전체 크기를 몰라서 조각으로 받을 수 없어요');

  const count = Math.ceil(total / partSize);
  const sizeOf = (i) => Math.min(partSize, total - i * partSize);
  const parts = new Array(count).fill(null);

  // 1) 저장해 둔 조각부터 (이어받기)
  let done = 0;
  if (store) {
    for (let i = 0; i < count; i++) {
      let b = null;
      try { b = await store.get(i); } catch { b = null; }
      if (b && b.size === sizeOf(i)) { parts[i] = b; done += b.size; }
    }
  }
  const inflight = new Map(); // 조각 번호 → 지금까지 받은 바이트
  const report = () => {
    let sum = done;
    for (const v of inflight.values()) sum += v;
    onProgress(Math.min(sum, total), total);
  };
  report();

  // 2) 주소 고르기: 지금 잘 되는 주소(prefer)를 모두가 같이 쓴다. 그 주소가 실패하면 다음 주소로 바꾼다.
  let prefer = 0;
  const demote = (idx) => { if (idx === prefer) prefer = (prefer + 1) % urls.length; };

  async function fetchPart(i) {
    const start = i * partSize, end = start + sizeOf(i) - 1;
    let wait = backoffMs;
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      const idx = prefer;
      inflight.set(i, 0);
      try {
        const r = await fetchFn(urls[idx], { headers: { Range: `bytes=${start}-${end}` }, signal, cache: 'no-store' });
        if (r.status === 200) throw new RangeUnsupportedError(`${urls[idx]} 가 조각 받기(Range)를 지원하지 않아요`);
        if (r.status !== 206) throw new Error(`${urls[idx]} → ${r.status}`);
        const cr = r.headers.get('Content-Range') || '';
        const m = cr.match(/bytes (\d+)-(\d+)\/(\d+|\*)/);
        if (!m || +m[1] !== start || +m[2] !== end || (m[3] !== '*' && +m[3] !== total)) {
          throw new Error(`조각 범위가 달라요: ${cr || '(없음)'} (기대 ${start}-${end}/${total})`);
        }
        const reader = r.body.getReader();
        const chunks = [];
        let got = 0;
        while (true) {
          const { done: end_, value } = await reader.read();
          if (end_) break;
          chunks.push(value);
          got += value.length;
          inflight.set(i, got);
          report();
        }
        if (got !== sizeOf(i)) throw new Error(`조각 ${i} 크기가 달라요 (${got} / ${sizeOf(i)})`);
        const blob = new Blob(chunks);
        inflight.delete(i);
        parts[i] = blob;
        done += blob.size;
        report();
        if (store) { try { await store.put(i, blob); } catch (e) { console.warn('[조각 받기] 저장 실패 (이어받기만 안 될 뿐 계속 받아요)', e); } }
        return;
      } catch (err) {
        inflight.delete(i);
        report();
        if (signal?.aborted || err?.name === 'AbortError') throw err;
        if (err instanceof RangeUnsupportedError) throw err;
        if (attempt >= maxRetries) throw new Error(`조각 ${i + 1}/${count} 을(를) 받지 못했어요: ${err.message}`);
        const switched = urls.length > 1 && idx === prefer;
        demote(idx);
        console.warn(`[조각 받기] 조각 ${i + 1}/${count} 실패 (${err.message}) → ${switched ? '다른 주소로 바로' : `${wait / 1000}초 뒤`} 다시`);
        if (!switched) { await sleep(wait, signal); wait = Math.min(wait * 2, 15000); }
      }
    }
  }

  // 3) 일꾼 여러 명이 남은 조각을 하나씩 가져가서 받는다
  let next = 0;
  const todo = () => { while (next < count && parts[next]) next++; return next < count ? next++ : -1; };
  let firstError = null;
  const worker = async () => {
    for (let i = todo(); i !== -1 && !firstError; i = todo()) {
      try { await fetchPart(i); } catch (e) { firstError ??= e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker));
  if (firstError) throw firstError;
  return new Blob(parts);
}
