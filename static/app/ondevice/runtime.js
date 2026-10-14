// LiteRT-LM 라이브러리를 우리 서버(/vendor)에서 불러온다. engine.js 가 이걸 쓴다.
// 라이브러리 불러오기만 한다. 엔진(모델)을 만드는 건 engine.js 의 getEngine 이 할 일.
//
// 쓰는 법 (engine.js 안에서)
//   const { Engine, SamplerType } = await loadLiteRt();
//   const engine = await Engine.create({ model: blob });

import { LITERT_MODULE_URL, LITERT_WASM_DIR } from './config.js';

let libPromise = null;

/** @returns {Promise<{Engine:any, SamplerType:any, Backend:any}>} */
export function loadLiteRt() {
  if (!libPromise) {
    libPromise = (async () => {
      const lib = await import(LITERT_MODULE_URL);
      // WASM 을 CDN 대신 우리 서버 폴더에서 받게 경로를 먼저 정해 둔다 (한 번만)
      await lib.getOrLoadGlobalLiteRtLm(LITERT_WASM_DIR);
      return { Engine: lib.Engine, SamplerType: lib.SamplerType, Backend: lib.Backend };
    })().catch((err) => {
      libPromise = null; // 실패하면 다음에 다시 시도할 수 있게 비운다
      throw err;
    });
  }
  return libPromise;
}
