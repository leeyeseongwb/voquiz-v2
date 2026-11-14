// 온디바이스 AI 연결 파일. 화면(app.js)과 부품(이 폴더의 다른 파일)을 이어 준다.
//
// app.js 는 일반 <script> 라서 import 를 못 쓴다. 그래서 여기서
//   1) 부품들을 import 해서 window.OnDevice 하나로 묶어 걸어 두고
//   2) 모델 로딩 오버레이·준비 표시 같은 화면 일을 맡는다.
// 부품 파일들은 DOM 을 안 만진다. DOM 은 여기서만 만진다.

import { MODEL_SIZE_LABEL, READY_FLAG_KEY } from './config.js';
import { getEngine, unloadEngine, isEngineLoaded } from './engine.js';
import { deleteModelCache } from './modelLoader.js';
import { getPageCount, extractTextFromFile } from './ocr.js';
import { extractWordsFromFile } from './extractWords.js';
import { generateQuiz } from './generateQuiz.js';
import { gradeExam } from './gradeExam.js';
import { checkSentence } from './checkSentence.js';
import { chatOnDevice, chatStreamOnDevice } from './tutor.js';
import { translateNoticeAll } from './translateNotice.js';
import { sha256OfBlob, verifyModelBlob } from './hashCheck.js';

// ===== 로딩 오버레이 (index.html 의 #llm-loading) =====
const $ = (id) => document.getElementById(id);
// 화면 언어 (static/i18n/i18n.js 의 전역 _t). 문구는 한국어 원문 그대로 두고 그릴 때 바꾼다
const tr = (s) => (globalThis._t ? globalThis._t(s) : s);

function overlayShow() {
  $('llm-loading-progress')?.classList.remove('hidden');
  $('llm-loading-error')?.classList.add('hidden');
  $('llm-loading')?.classList.remove('hidden');
  overlayUpdate('시작하는 중…', 0);
}
function overlayUpdate(text, ratio) {
  const pct = Math.round((ratio || 0) * 100);
  const bar = $('llm-loading-bar');
  if (bar) bar.style.width = pct + '%';
  const pctEl = $('llm-loading-pct');
  if (pctEl) pctEl.textContent = pct + '%';
  const msg = $('llm-loading-msg');
  if (msg && text) msg.textContent = tr(text);
}
function overlayHide() {
  $('llm-loading')?.classList.add('hidden');
}
function overlayError(message) {
  const el = $('llm-error-msg');
  if (el) el.textContent = tr(message);
  $('llm-loading-progress')?.classList.add('hidden');
  $('llm-loading-error')?.classList.remove('hidden');
  $('llm-loading')?.classList.remove('hidden');
}

// 에러 종류를 보고 사람이 읽을 안내 문구로 바꾼다
function friendlyError(err) {
  const m = (err && (err.message || String(err))) || '';
  if (/아직 구현되지 않았습니다/.test(m)) return m; // 개발 중: 어떤 함수가 비었는지 그대로 보여 줌
  if (/준비하는 중/.test(m)) return m; // 서버 모델 파일이 아직 덜 올라옴 (app.py 의 /api/model/manifest 503)
  if (/sha256|손상/i.test(m)) return '받은 모델 파일이 손상됐어요. 캐시를 지우고 다시 받아 주세요.';
  if (/device lost|webgpu|adapter|gpu/i.test(m)) return 'GPU 상태 문제로 로딩에 실패했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.';
  if (/quota|storage|space/i.test(m)) return '브라우저 저장 공간이 부족해요. 공간을 비운 뒤 다시 시도해 주세요.';
  if (/network|fetch|404|failed/i.test(m)) return '모델 서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.';
  return '온디바이스 AI 로딩에 실패했어요. 잠시 후 다시 시도해 주세요.';
}

// 파일럿 계측: 모델 로딩 성공/실패·시간을 서버에 기록
function reportDevice(data) {
  fetch('/api/pilot/device', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }).catch(() => {});
}

const mb = (n) => (n / 1024 / 1024).toFixed(0);

// 화면에 적힌 모델 크기 문구를 config.js 의 값(MODEL_SIZE_LABEL)으로 맞춘다 (HTML 에 숫자를 따로 적지 않기 위해)
document.querySelectorAll('[data-model-size]').forEach((el) => { el.textContent = tr(MODEL_SIZE_LABEL); });

// ===== 모델 준비 상태 =====
let cancelCtl = null;

function isReady() {
  try { return localStorage.getItem(READY_FLAG_KEY) === '1'; } catch (_) { return false; }
}
function setReady(v) {
  try { v ? localStorage.setItem(READY_FLAG_KEY, '1') : localStorage.removeItem(READY_FLAG_KEY); } catch (_) {}
}

/** 모델을 내려받아 엔진까지 올린다. 오버레이로 진행률 표시. 성공 여부 반환. */
async function prepare() {
  overlayShow();
  cancelCtl = new AbortController();
  const t0 = performance.now();
  try {
    let downloadDone = false;
    await getEngine((loaded, total) => {
      const ratio = total ? loaded / total : 0;
      if (total && loaded >= total) {
        // 다 받았다. 이 뒤로는 지문 검사와 엔진 준비가 이어지므로 한 번만 안내한다.
        if (!downloadDone) { downloadDone = true; window.toast?.(tr('모델 다운로드가 완료되었습니다.'), 'success'); }
        overlayUpdate('다운로드가 완료되었습니다. AI를 준비하는 중…', 1);
        return;
      }
      overlayUpdate(total ? `${mb(loaded)}MB / ${mb(total)}MB` : `${mb(loaded)}MB 받는 중…`, ratio);
    }, cancelCtl.signal);
    overlayHide();
    setReady(true);
    reportDevice({ model_loaded: true, load_ms: Math.round(performance.now() - t0) });
    return true;
  } catch (err) {
    if (cancelCtl?.signal.aborted) { overlayHide(); return false; } // 사용자가 취소
    console.error('[온디바이스] 로딩 실패:', err);
    overlayError(friendlyError(err));
    reportDevice({ model_loaded: false });
    return false;
  } finally {
    cancelCtl = null;
  }
}

/** 저장된 모델과 메모리의 엔진을 모두 지운다. */
async function clearModel() {
  try { unloadEngine(); } catch (_) {}
  await deleteModelCache();
  setReady(false);
}

window.OnDevice = {
  sizeLabel: MODEL_SIZE_LABEL,
  hasWebGPU: () => !!navigator.gpu,
  isReady,
  prepare,
  clearModel,
  cancelLoad: () => cancelCtl && cancelCtl.abort(),
  // 이번 접속에서 엔진이 올라와 있는지 · 미리 올려 두기 (백그라운드 작업이 시작할 때 부른다. 실패는 실제 질문 때 다시 드러남)
  isEngineLoaded,
  warmUp: () => getEngine().catch((e) => { console.warn('[온디바이스] 미리 올리기 실패:', e); }),
  friendlyError,
  // ---- 핵심 로직 함수들 (★ 직접 구현한 파일) ----
  getPageCount,
  extractWordsFromFile,
  generateQuiz,
  gradeExam,
  checkSentence,
  chat: chatOnDevice,
  chatStream: chatStreamOnDevice,
  translateNotice: translateNoticeAll, // 공지 번역 (관리자 저장 때)
};

// 개발용: 콘솔에서 부품을 바로 불러 보기 (예: await VoDev.ocr(파일))
window.VoDev = {
  ...(window.VoDev || {}),
  ocr: (file, startPage = 1, endPage = 1) => extractTextFromFile(file, { startPage, endPage }, (p, m, l) => l && console.log(l)),
  sha256OfBlob,
  verifyModelBlob,
};

// app.js 가 쓰는 전역 함수 (오버레이 취소 버튼 등)
window.cancelLLMLoad = () => window.OnDevice.cancelLoad();
