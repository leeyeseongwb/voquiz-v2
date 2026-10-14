// 채점 실험 페이지. benchmark 40문항을 주관식 시험지로 바꿔서 내 gradeExam 에 넣고, 사람 정답과 비교한다.
// 실험 "도구"만 여기 있다. 채점 로직은 전부 ondevice/gradeExam.js (직접 구현) 를 그대로 쓴다.

import { getEngine } from './ondevice/engine.js';
import { gradeExam } from './ondevice/gradeExam.js';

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

function summarize(rows) {
  const n = rows.length;
  const agree = rows.filter((r) => r.model === r.human).length;
  const fp = rows.filter((r) => r.model && !r.human).length;  // 틀렸는데 맞다고 함 (과잉 관대)
  const fn = rows.filter((r) => !r.model && r.human).length;  // 맞았는데 틀리다고 함 (과잉 엄격)
  const byCat = {};
  for (const r of rows) {
    byCat[r.category] ||= { total: 0, agree: 0 };
    byCat[r.category].total++;
    byCat[r.category].agree += r.model === r.human ? 1 : 0;
  }
  const gradedBy = {};
  for (const r of rows) gradedBy[r.graded_by] = (gradedBy[r.graded_by] || 0) + 1;
  return { n, agree, fp, fn, byCat, gradedBy };
}

function render(rows, runs) {
  const s = summarize(rows);
  const msPer = rows.reduce((a, r) => a + r.ms_per_item, 0) / Math.max(rows.length, 1);
  $('stats').innerHTML = `
    <div><b>${s.agree} / ${s.n}</b>사람과 일치 (${Math.round((s.agree / s.n) * 100)}%)</div>
    <div><b>${s.fp}</b>과잉 관대 (오답→정답)</div>
    <div><b>${s.fn}</b>과잉 엄격 (정답→오답)</div>
    <div><b>${Math.round(msPer)}ms</b>1문항 평균 채점 시간</div>
    <div><b>${esc(Object.entries(s.gradedBy).map(([k, v]) => `${k} ${v}`).join(' · '))}</b>graded_by</div>
    <div><b>${runs}</b>반복 횟수</div>`;
  const cats = Object.entries(s.byCat).map(([c, v]) => `${c} ${v.agree}/${v.total}`).join(' · ');
  $('table').innerHTML = `<p class="muted">카테고리별 일치: ${esc(cats)}</p>
    <table><thead><tr><th>#</th><th>반복</th><th>종류</th><th>단어</th><th>정답</th><th>학생 답</th><th>사람</th><th>Gemma 4</th><th>일치</th><th>한마디</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td class="n">${r.id}</td><td class="n">${r.run}</td><td>${esc(r.category)}</td><td>${esc(r.word)}</td><td>${esc(r.correct_ans)}</td>
      <td>${esc(r.student_ans)}</td><td>${r.human ? 'O' : 'X'}</td><td>${r.model ? 'O' : 'X'}</td>
      <td class="${r.model === r.human ? 'ok' : 'bad'}">${r.model === r.human ? '✓' : '✗'}</td><td>${esc(r.feedback)}</td></tr>`).join('')}
    </tbody></table>`;
}

async function run() {
  $('run').disabled = true;
  $('download').disabled = true;
  $('log').textContent = '';
  const batch = parseInt($('batch').value, 10);
  const runs = Math.max(1, Math.min(5, parseInt($('repeat').value, 10) || 1));
  try {
    const bench = await (await fetch('eval/benchmark.json')).json();
    log(`📋 ${bench.length}문항 · 묶음 ${batch}개 · 반복 ${runs}번`);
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
        const { quiz, answers } = toExam(items);
        const t = performance.now();
        const out = await gradeExam(quiz, answers, () => {}, { useModel: true });
        const ms = performance.now() - t;
        items.forEach((b, k) => {
          const r = out.results[k] || {};
          rows.push({ ...b, run, model: !!r.correct, feedback: r.feedback || '', graded_by: out.graded_by, ms_per_item: ms / items.length });
        });
        step++;
        setBar(step / steps);
        log(`  ${run}회차 #${items[0].id}~#${items.at(-1).id}: ${out.graded_by}, ${Math.round(ms)}ms`);
      }
    }
    lastResult = {
      created_at: new Date().toISOString(), model: 'gemma-4-E4B-it-web', batch, runs,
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
  a.download = `results_gemma4_batch${lastResult.batch}_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

$('run').addEventListener('click', run);
$('download').addEventListener('click', download);
