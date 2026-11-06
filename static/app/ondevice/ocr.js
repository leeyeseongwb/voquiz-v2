// PDF → 쪽별 글자. 전부 브라우저 안에서 하고 파일은 서버로 안 보낸다. (PDF 만 지원)
//
// 쪽마다 두 길 중 하나로 읽는다
//   1) 글자 층(text layer)이 있는 PDF (워드·한글에서 만든 PDF) → PDF.js 로 글자를 바로 꺼낸다. 빠르고 정확.
//   2) 글자 층이 거의 없는 쪽 (스캔·사진 PDF) → 그 쪽을 그림으로 그려서 Tesseract 로 OCR.
// 결과: [{ page, text, method: 'text' | 'ocr' }]  → extractWords.js 가 쪽마다 AI 에게 넘긴다.

import {
  PDFJS_URL, PDFJS_WORKER_URL, PDFJS_CMAP_URL, PDFJS_FONT_URL,
  TESSERACT_URL, TESSERACT_WORKER_URL, TESSERACT_CORE_DIR, TESSDATA_DIR,
  MIN_TEXT_LAYER_CHARS, OCR_RENDER_SCALE,
} from './config.js';

const noop = () => {};

// ---- 라이브러리 불러오기 (처음 한 번만) ----
let pdfjsPromise = null;
function loadPdfJs() {
  pdfjsPromise ||= import(PDFJS_URL).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    return lib;
  }).catch((e) => { pdfjsPromise = null; throw e; });
  return pdfjsPromise;
}

let tessPromise = null;
function loadTesseract() {
  // tesseract.min.js 는 모듈이 아니라 전역(window.Tesseract)을 만드는 옛날식 스크립트라 태그로 붙인다
  tessPromise ||= new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve(window.Tesseract);
    const s = document.createElement('script');
    s.src = TESSERACT_URL;
    s.onload = () => resolve(window.Tesseract);
    s.onerror = () => { tessPromise = null; reject(new Error('OCR 라이브러리를 불러오지 못했어요')); };
    document.head.appendChild(s);
  });
  return tessPromise;
}

function isPdf(file) {
  return file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''));
}

async function openPdf(file) {
  if (!isPdf(file)) throw new Error('PDF 파일만 올릴 수 있어요.');
  const lib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  return lib.getDocument({
    data, cMapUrl: PDFJS_CMAP_URL, cMapPacked: true, standardFontDataUrl: PDFJS_FONT_URL,
  }).promise;
}

// 글자 조각들을 y(줄) → x(칸) 순서로 정리해서 사람이 읽는 순서의 줄로 만든다.
// 단어장 PDF 는 "단어   뜻" 이 같은 줄에 있으니 같은 줄끼리 공백으로 이어 붙인다.
function textItemsToLines(items) {
  const rows = [];
  for (const it of items) {
    const str = (it.str || '').trim();
    if (!str) continue;
    const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || 10;
    let row = rows.find((r) => Math.abs(r.y - y) < h * 0.5);
    if (!row) { row = { y, h, parts: [] }; rows.push(row); }
    row.parts.push({ x, str });
  }
  rows.sort((a, b) => b.y - a.y); // PDF 좌표는 아래가 0 이라 y 가 큰 게 위쪽
  return rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.str).join('  ')).join('\n');
}

async function renderPageToCanvas(page) {
  const viewport = page.getViewport({ scale: OCR_RENDER_SCALE });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; // 투명 배경이면 OCR 이 못 읽으니 흰색을 깐다
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

/**
 * PDF 의 쪽 수.
 * @param {File} file
 * @returns {Promise<number>}
 */
export async function getPageCount(file) {
  const pdf = await openPdf(file);
  const n = pdf.numPages;
  await pdf.destroy();
  return n;
}

/**
 * 쪽 범위의 글자를 꺼낸다.
 * @param {File} file
 * @param {{startPage:number, endPage:number, lang?:string, signal?:AbortSignal}} range  lang: Tesseract 언어 ('eng+kor' 기본)
 *   signal: abort 되면 다음 쪽으로 넘어가기 전에 AbortError 를 던진다
 * @param {(percent:number|null, message:string|null, logLine:string|null) => void} [report]
 * @returns {Promise<{page:number, text:string, method:'text'|'ocr'}[]>}
 */
export async function extractTextFromFile(file, range, report = noop) {
  const pdf = await openPdf(file);
  const start = Math.max(1, range.startPage || 1);
  const end = Math.min(pdf.numPages, range.endPage || pdf.numPages);
  const lang = range.lang || 'eng+kor';
  const total = end - start + 1;
  const out = [];
  let worker = null; // OCR 이 필요한 쪽이 처음 나올 때만 만든다

  try {
    for (let p = start; p <= end; p++) {
      range.signal?.throwIfAborted();
      const i = p - start;
      report(Math.round((i / total) * 100), `${p}쪽 읽는 중… (${i + 1}/${total})`, null);
      const page = await pdf.getPage(p);

      const text = textItemsToLines((await page.getTextContent()).items);
      if (text.replace(/\s/g, '').length >= MIN_TEXT_LAYER_CHARS) {
        out.push({ page: p, text, method: 'text' });
        report(null, null, `📄 ${p}쪽: 글자 층에서 ${text.length}자`);
      } else {
        if (!worker) {
          report(null, 'OCR 준비 중…', '🔎 스캔본 쪽이 있어서 OCR 을 켜요 (처음 한 번 언어 데이터를 받아요)');
          const T = await loadTesseract();
          worker = await T.createWorker(lang, 1, {
            workerPath: TESSERACT_WORKER_URL,
            corePath: TESSERACT_CORE_DIR,
            langPath: TESSDATA_DIR,
            workerBlobURL: false,
          });
          // 한국어는 이 옵션이 없으면 "대 조 적 으로" 처럼 글자 사이에 빈칸이 생긴다
          await worker.setParameters({ preserve_interword_spaces: '1' });
        }
        const canvas = await renderPageToCanvas(page);
        const { data } = await worker.recognize(canvas);
        canvas.width = canvas.height = 0; // 큰 그림 메모리 바로 놓아주기
        const ocrText = (data.text || '').replace(/[ \t]{3,}/g, '  ').replace(/\n{2,}/g, '\n').trim(); // 긴 빈칸·빈 줄 줄이기 (AI 에게 보낼 글 짧게)
        out.push({ page: p, text: ocrText, method: 'ocr' });
        report(null, null, `🔎 ${p}쪽: OCR 로 ${ocrText.length}자 (신뢰도 ${Math.round(data.confidence || 0)})`);
      }
      page.cleanup();
    }
    report(100, '글자 읽기 끝', null);
    return out;
  } finally {
    if (worker) await worker.terminate().catch(noop);
    await pdf.destroy().catch(noop);
  }
}
