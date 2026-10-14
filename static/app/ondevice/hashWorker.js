// 해시 계산 전용 worker. 3GB 를 화면 스레드에서 계산하면 화면이 멈추니까 따로 돌린다.
// 받는 메시지: { blob, chunkSize }   보내는 메시지: {type:'progress', done, total} → {type:'done', hex} | {type:'error', message}

import { Sha256 } from './sha256.js';

self.onmessage = async (e) => {
  const { blob, chunkSize = 8 * 1024 * 1024 } = e.data;
  try {
    const sha = new Sha256();
    for (let off = 0; off < blob.size; off += chunkSize) {
      // blob.slice 는 그 조각만 메모리에 올린다 (전체를 한 번에 안 읽음)
      const part = new Uint8Array(await blob.slice(off, off + chunkSize).arrayBuffer());
      sha.update(part);
      self.postMessage({ type: 'progress', done: Math.min(off + chunkSize, blob.size), total: blob.size });
    }
    self.postMessage({ type: 'done', hex: sha.hex() });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
