// 조각 받기(fetchInParts) 테스트. 진짜 서버 대신 가짜 fetch 가 Range 에 맞춰 바이트를 준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchInParts, RangeUnsupportedError } from '../static/app/ondevice/parallelFetch.js';

const FILE = new Uint8Array(1000).map((_, i) => (i * 7) % 256);

// opts.fail(url, start, n) 가 true 면 그 요청은 네트워크 오류
function fakeServer(opts = {}) {
  const log = [];
  let n = 0;
  const fetchFn = async (url, init) => {
    const [, s, e] = init.headers.Range.match(/bytes=(\d+)-(\d+)/);
    const start = +s, end = +e;
    log.push({ url, start, end });
    if (opts.fail?.(url, start, n++)) throw new TypeError('Failed to fetch');
    if (opts.noRange) return new Response(FILE, { status: 200 });
    // 두 조각으로 나눠 흘려보낸다 (스트림 읽기 확인)
    const body = FILE.slice(start, end + 1);
    const half = Math.ceil(body.length / 2);
    const stream = new ReadableStream({ start(c) { c.enqueue(body.slice(0, half)); c.enqueue(body.slice(half)); c.close(); } });
    return new Response(stream, { status: 206, headers: { 'Content-Range': `bytes ${start}-${end}/${FILE.length}` } });
  };
  return { fetchFn, log };
}
const bytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
const memStore = () => { const m = new Map(); return { m, get: async (i) => m.get(i) ?? null, put: async (i, b) => { m.set(i, b); } }; };

test('조각으로 나눠 받아서 원래 파일과 똑같이 합친다 · 진행률은 끝에 100%', async () => {
  const { fetchFn, log } = fakeServer();
  const seen = [];
  const blob = await fetchInParts({ urls: ['/m'], total: FILE.length, partSize: 300, concurrency: 3, fetchFn, onProgress: (a, b) => seen.push([a, b]) });
  assert.deepEqual(await bytes(blob), FILE);
  assert.equal(log.length, 4); // 300 · 300 · 300 · 100
  assert.deepEqual(log.map(l => [l.start, l.end]).sort((a, b) => a[0] - b[0]), [[0, 299], [300, 599], [600, 899], [900, 999]]);
  assert.deepEqual(seen.at(-1), [1000, 1000]);
});

test('저장해 둔 조각은 다시 받지 않는다 (이어받기)', async () => {
  const store = memStore();
  store.m.set(0, new Blob([FILE.slice(0, 300)]));
  store.m.set(2, new Blob([FILE.slice(600, 900)]));
  store.m.set(3, new Blob([new Uint8Array(5)]));            // 크기가 틀린 조각은 버리고 다시 받는다
  const { fetchFn, log } = fakeServer();
  const blob = await fetchInParts({ urls: ['/m'], total: FILE.length, partSize: 300, fetchFn, store });
  assert.deepEqual(await bytes(blob), FILE);
  assert.deepEqual(log.map(l => l.start).sort((a, b) => a - b), [300, 900]);
  assert.equal(store.m.get(3).size, 100);                    // 새로 받은 조각은 저장
});

test('첫 주소가 안 되면 다음 주소로 바꿔서 계속 받는다', async () => {
  const { fetchFn, log } = fakeServer({ fail: (url) => url === 'https://model.example/m' });
  const blob = await fetchInParts({ urls: ['https://model.example/m', '/m'], total: FILE.length, partSize: 300, concurrency: 2, fetchFn, backoffMs: 1 });
  assert.deepEqual(await bytes(blob), FILE);
  assert.ok(log.filter(l => l.url === 'https://model.example/m').length <= 2); // 바로 포기하고 옮겨 감
});

test('잠깐 실패한 조각은 다시 받는다', async () => {
  const { fetchFn } = fakeServer({ fail: (url, start, n) => start === 300 && n < 3 });
  const blob = await fetchInParts({ urls: ['/m'], total: FILE.length, partSize: 300, concurrency: 1, fetchFn, backoffMs: 1 });
  assert.deepEqual(await bytes(blob), FILE);
});

test('끝까지 실패하면 몇 번째 조각인지 알려 주며 실패한다', async () => {
  const { fetchFn } = fakeServer({ fail: () => true });
  await assert.rejects(fetchInParts({ urls: ['/m'], total: FILE.length, partSize: 300, fetchFn, maxRetries: 2, backoffMs: 1 }), /받지 못했어요/);
});

test('서버가 Range 를 무시하고 200 을 주면 RangeUnsupportedError', async () => {
  const { fetchFn } = fakeServer({ noRange: true });
  await assert.rejects(fetchInParts({ urls: ['/m'], total: FILE.length, partSize: 300, fetchFn }), RangeUnsupportedError);
});

test('취소하면 AbortError 로 바로 멈춘다', async () => {
  const ctl = new AbortController();
  const { fetchFn } = fakeServer({ fail: () => { ctl.abort(); return true; } });
  await assert.rejects(fetchInParts({ urls: ['/m'], total: FILE.length, partSize: 300, fetchFn, signal: ctl.signal, backoffMs: 1 }), { name: 'AbortError' });
});

// ---- 조각 파일 방식 (Cloudflare 가 캐시하는 /parts/{i}.bin) ----
function partServer(opts = {}) {
  const log = [];
  const fetchFn = async (url, init) => {
    log.push(url);
    const m = url.match(/\/parts\/(\d+)\.bin$/);
    if (m) {
      if (opts.partsDown) return new Response('nope', { status: 404 });
      const i = +m[1];
      return new Response(FILE.slice(i * 300, Math.min(1000, i * 300 + 300)), { status: 200 });
    }
    const [, s, e] = init.headers.Range.match(/bytes=(\d+)-(\d+)/);
    return new Response(FILE.slice(+s, +e + 1), { status: 206, headers: { 'Content-Range': `bytes ${s}-${e}/${FILE.length}` } });
  };
  return { fetchFn, log };
}

test('조각 파일 주소가 있으면 조각마다 그 파일을 받는다 (Range 없이)', async () => {
  const { fetchFn, log } = partServer();
  const blob = await fetchInParts({ sources: [{ url: (i) => `/parts/${i}.bin`, range: false }, { url: '/m', range: true }], total: FILE.length, partSize: 300, fetchFn });
  assert.deepEqual(await bytes(blob), FILE);
  assert.deepEqual(log.sort(), ['/parts/0.bin', '/parts/1.bin', '/parts/2.bin', '/parts/3.bin']);
});

test('조각 파일 주소가 없으면(404) Range 방식으로 넘어간다', async () => {
  const { fetchFn, log } = partServer({ partsDown: true });
  const blob = await fetchInParts({ sources: [{ url: (i) => `/parts/${i}.bin`, range: false }, { url: '/m', range: true }], total: FILE.length, partSize: 300, concurrency: 1, fetchFn, backoffMs: 1 });
  assert.deepEqual(await bytes(blob), FILE);
  assert.equal(log.filter(u => u.includes('/parts/')).length, 1);
});

test('Range 를 못 쓰는 곳은 건너뛰고 다른 곳에서 계속 받는다', async () => {
  const ok = partServer().fetchFn;
  const fetchFn = async (url, init) => (url === '/norange' ? new Response(FILE, { status: 200 }) : ok(url, init));
  const blob = await fetchInParts({ sources: [{ url: '/norange', range: true }, { url: (i) => `/parts/${i}.bin`, range: false }], total: FILE.length, partSize: 300, concurrency: 2, fetchFn, backoffMs: 1 });
  assert.deepEqual(await bytes(blob), FILE);
});
