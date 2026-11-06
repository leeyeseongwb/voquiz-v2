// 채점 실험 페이지. benchmark 40문항을 주관식 시험지로 바꿔서 내 gradeExam 에 넣고, 사람 정답과 비교한다.
// 실험 "도구"만 여기 있다. 채점 로직은 전부 ondevice/gradeExam.js (직접 구현) 를 그대로 쓴다.

import { getEngine, runPrompt } from './ondevice/engine.js';
import { gradeExam, buildPrompt } from './ondevice/gradeExam.js';
import { extractJson } from './ondevice/jsonUtil.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const log = (line) => { $('log').textContent += line + '\n'; $('log').scrollTop = 1e9; };
const setBar = (r) => { $('bar').style.width = Math.round(r * 100) + '%'; };

let lastResult = null;

// benchmark 항목 → gradeExam 이 받는 (문제, 답안) 모양
function toExam(items) {
  const quiz = items.map((b) => ({
    type: 'written', question: b.word, answer: b.correct_ans, explanation: '', word: b.word, meaning: b.correct_ans,
  }));
  const answers = Object.fromEntries(items.map((b, i) => [String(i), b.student_ans]));
  return { quiz, answers };
}

// v1 Gemma 2B 실험(VoQuiz/static/app/ai_grade.js gradeWrittenOnDevice + eval/gemma_snippet.js)과 같은 조건으로 한 묶음 채점.
// 바뀐 건 모델뿐: 같은 buildPrompt · 같은 payload 순서(question, user_ans, correct_ans) · 규칙글 없음 · 빈 답도 AI 에게 ·
// temperature 0 · 재시도 없음 · v1 extractJson + JSON.parse. 깨지거나 개수가 다르면 그 묶음은 "파싱 실패"(null) 로 남긴다.
async function gradeLikeV1(items) {
  const payload = items.map((b) => ({ question: b.word, user_ans: b.student_ans, correct_ans: b.correct_ans }));
  let text = '';
  try {
    text = await runPrompt('', buildPrompt(payload), { temperature: 0 });
    const r = JSON.parse(extractJson(text));
    if (Array.isArray(r) && r.length === items.length) return r;
  } catch (e) {
    console.warn('[v1 조건] 파싱 실패', e);
  }
  console.warn('[v1 조건] 모델 원본 응답:', text);
  return null;
}

// v1 Gemma 2B 가 5개 묶음(문맥 있음)에서 결과를 낸 25문항 (eval/analyze.py 의 gemma_incontext)
const V1_GEMMA_IDS = new Set([1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 36, 37, 38, 39, 40]);

function summarize(allRows) {
  const parseFail = allRows.filter((r) => r.model === null).length; // v1 조건에서 결과를 못 받은 문항
  const rows = allRows.filter((r) => r.model !== null);
  const n = rows.length;
  const agree = rows.filter((r) => r.model === r.human).length;
  const fp = rows.filter((r) => r.model && !r.human).length;  // 틀렸는데 맞다고 함 (과잉 관대)
  const fn = rows.filter((r) => !r.model && r.human).length;  // 맞았는데 틀리다고 함 (과잉 엄격)
  const sub = rows.filter((r) => V1_GEMMA_IDS.has(r.id));      // v1 Gemma 2B 와 같은 25문항
  const v1Subset = { n: sub.length, agree: sub.filter((r) => r.model === r.human).length };
  const byCat = {};
  for (const r of rows) {
    byCat[r.category] ||= { total: 0, agree: 0 };
    byCat[r.category].total++;
    byCat[r.category].agree += r.model === r.human ? 1 : 0;
  }
  const gradedBy = {};
  for (const r of rows) gradedBy[r.graded_by] = (gradedBy[r.graded_by] || 0) + 1;
  return { n, agree, fp, fn, parseFail, v1Subset, byCat, gradedBy };
}

function render(rows, runs) {
  const s = summarize(rows);
  const msPer = rows.reduce((a, r) => a + r.ms_per_item, 0) / Math.max(rows.length, 1);
  const pct = (a, n) => (n ? Math.round((a / n) * 100) : 0);
  $('stats').innerHTML = `
    <div><b>${s.agree} / ${s.n}</b>사람과 일치 (${pct(s.agree, s.n)}%)</div>
    <div><b>${s.v1Subset.agree} / ${s.v1Subset.n}</b>v1 Gemma 2B 와 같은 25문항 기준 (${pct(s.v1Subset.agree, s.v1Subset.n)}%)</div>
    <div><b>${s.parseFail}</b>파싱 실패 (결과 없음)</div>
    <div><b>${s.fp}</b>과잉 관대 (오답→정답)</div>
    <div><b>${s.fn}</b>과잉 엄격 (정답→오답)</div>
    <div><b>${Math.round(msPer)}ms</b>1문항 평균 채점 시간</div>
    <div><b>${esc(Object.entries(s.gradedBy).map(([k, v]) => `${k} ${v}`).join(' · '))}</b>graded_by</div>
    <div><b>${runs}</b>반복 횟수</div>`;
  const cats = Object.entries(s.byCat).map(([c, v]) => `${c} ${v.agree}/${v.total}`).join(' · ');
  $('table').innerHTML = `<p class="muted">카테고리별 일치: ${esc(cats)}</p>
    <table><thead><tr><th>#</th><th>반복</th><th>종류</th><th>단어</th><th>정답</th><th>학생 답</th><th>사람</th><th>Gemma 4</th><th>일치</th><th>한마디</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td class="n">${r.id}</td><td class="n">${r.run}</td><td>${esc(r.category)}</td><td>${esc(r.word)}</td><td>${esc(r.correct_ans)}</td>
      <td>${esc(r.student_ans)}</td><td>${r.human ? 'O' : 'X'}</td><td>${r.model === null ? '—' : r.model ? 'O' : 'X'}</td>
      <td class="${r.model === r.human ? 'ok' : 'bad'}">${r.model === null ? '—' : r.model === r.human ? '✓' : '✗'}</td><td>${esc(r.feedback)}</td></tr>`).join('')}
    </tbody></table>`;
}

async function run() {
  $('run').disabled = true;
  $('download').disabled = true;
  $('log').textContent = '';
  const batch = parseInt($('batch').value, 10);
  const runs = Math.max(1, Math.min(5, parseInt($('repeat').value, 10) || 1));
  const mode = $('mode').value; // 'v2' = 앱 그대로(gradeExam) · 'v1' = v1 Gemma 2B 실험과 같은 조건
  try {
    const bench = await (await fetch('eval/benchmark.json')).json();
    log(`📋 ${bench.length}문항 · ${mode === 'v1' ? 'v1 조건' : 'v2 앱 그대로'} · 묶음 ${batch}개 · 반복 ${runs}번`);
    log('🔌 엔진 준비 중… (처음이면 모델 받기)');
    const t0 = performance.now();
    await getEngine((loaded, total) => setBar(total ? loaded / total : 0));
    log(`✅ 엔진 준비 ${Math.round(performance.now() - t0)}ms`);

    const rows = [];
    const steps = runs * Math.ceil(bench.length / batch);
    let step = 0;
    for (let run = 1; run <= runs; run++) {
      for (let i = 0; i < bench.length; i += batch) {
        const items = bench.slice(i, i + batch);
        const t = performance.now();
        if (mode === 'v1') {
          const r = await gradeLikeV1(items);
          const ms = performance.now() - t;
          items.forEach((b, k) => {
            rows.push({ ...b, run, model: r ? !!r[k]?.correct : null, feedback: r ? String(r[k]?.feedback ?? '') : '',
              graded_by: r ? 'ondevice' : 'parse_fail', ms_per_item: ms / items.length });
          });
          step++;
          setBar(step / steps);
          log(`  ${run}회차 #${items[0].id}~#${items.at(-1).id}: ${r ? 'ondevice' : '파싱 실패'}, ${Math.round(ms)}ms`);
          continue;
        }
        const { quiz, answers } = toExam(items);
        const out = await gradeExam(quiz, answers, () => {}, { useModel: true });
        const ms = performance.now() - t;
        items.forEach((b, k) => {
          const r = out.results[k] || {};
          // graded_by 는 문항마다: 빈 답 = 코드 규칙(local) · 글자 비교로 대신함(fallback) · AI(ondevice)
          const by = !String(b.student_ans ?? '').trim() ? 'local' : r.fallback ? 'fallback' : 'ondevice';
          rows.push({ ...b, run, model: !!r.correct, feedback: r.feedback || '', graded_by: by, ms_per_item: ms / items.length });
        });
        step++;
        setBar(step / steps);
        log(`  ${run}회차 #${items[0].id}~#${items.at(-1).id}: ${out.graded_by}, ${Math.round(ms)}ms`);
      }
    }
    lastResult = {
      created_at: new Date().toISOString(), model: 'gemma-4-E4B-it-web', mode, batch, runs,
      user_agent: navigator.userAgent, summary: summarize(rows), rows,
    };
    render(rows, runs);
    $('download').disabled = false;
    log('🏁 끝. "결과 JSON 받기" 로 저장해 두기');
  } catch (e) {
    log('🚨 ' + (e.message || e));
    console.error(e);
  } finally {
    $('run').disabled = false;
  }
}

function download() {
  if (!lastResult) return;
  const blob = new Blob([JSON.stringify(lastResult, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `results_gemma4_${lastResult.mode}_batch${lastResult.batch}_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

$('run').addEventListener('click', run);
$('download').addEventListener('click', download);
