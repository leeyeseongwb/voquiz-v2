// ★ 직접 구현 — 응시 답안 채점. 채점은 전부 브라우저에서 끝내고 서버는 결과만 저장한다 (POST /api/attempts).
//
// 규칙
//   객관식(mc)    : 내 답 === q.answer (앞뒤 공백 빼고 글자 비교). AI 안 씀.
//   주관식(written): 뜻이 같으면 정답. AI 에게 묻되 아래 안전장치는 코드로 건다
//       · 빈 답은 AI 와 상관없이 오답 "(미응답)"      ← v1 에서 작은 AI 가 빈 답을 정답 처리했었음
//       · AI 가 실패하거나 JSON 이 깨지면 글자 비교로 대신 (graded_by='fallback')
//   채점은 같은 답에 같은 결과가 나와야 하니까 temperature 0
//
// 돌려줄 모양 (결과 화면 renderReport 와 DB 가 이 이름 그대로 씀)
//   { score(0~100 정수), correct, total, graded_by: 'local'|'ondevice'|'fallback',
//     results: [{ idx(1부터), question, user_ans, correct_ans, correct, feedback, fallback? }] }
//   fallback: true 는 AI 대신 글자 비교로 채점한 주관식 문항 → 결과 화면에 표시하고 AI 로 재채점할 수 있게 함

import { runPromptExpectingJson } from './jsonUtil.js';

// 피드백 언어 (화면 언어 ko | en | zh). 없는 값이면 한국어
const FEEDBACK_LANGS = { ko: 'Korean', en: 'English', zh: 'Chinese (Simplified)' };

// ---- v1(VoQuiz/static/app/ai_grade.js)에서 그대로 가져온 코드 ----
// payload: [{ word, correct_ans, user_ans }, ...]  → 주관식 채점용 프롬프트
// (v2: feedbackLang 추가 — 한국어면 v1 글과 같다)
export function buildPrompt(payload, feedbackLang = 'ko') {
    /* 주관식 답안을 Gemini 로 채점. 실패 시 단순 문자열 비교로 폴백 */
    const fl = FEEDBACK_LANGS[feedbackLang] || 'Korean';
    const prompt = `You are a STRICT but fair English teacher grading a ${fl === 'Korean' ? 'Korean ' : ''}student's vocabulary answers.
Grade ONLY on whether 'user_ans' actually means the same as 'correct_ans'. Do not be lenient just to be kind.
[Data] ${JSON.stringify(payload)}

[Rules]
1. Compare 'user_ans' with 'correct_ans' by MEANING.
2. correct=true ONLY if 'user_ans' expresses essentially the same meaning as 'correct_ans' (synonyms or different wording are fine).
3. correct=false if the answer is wrong, unrelated, empty, or random/nonsense characters (e.g. "asdf", "ㄴㅇㄹ", "..."). Never mark gibberish as correct.
4. When unsure, mark correct=false.
5. 'feedback' must be short and in ${fl}.

[Examples]
correct_ans "현실주의자", user_ans "현실적인 사람" -> correct=true
correct_ans "현실주의자", user_ans "ㄴㅇㄹㅇ" -> correct=false
correct_ans "현실주의자", user_ans "" -> correct=false

[Output] JSON array, same length and order as input:
[{"correct": true, "feedback": "정확해요!"}]
`;
    return prompt;
}
// ---- v1 코드 끝 ----

// 글자 비교용 정규화. 봐주는 건 한글 조합(NFC) · 대소문자 · 앞뒤 공백 · 여러 칸 공백까지만 (엄격하게)
export function normalizeAnswer(s) {
    return String(s ?? '').normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
}

// 주관식 AI 채점의 규칙글(system). 자세한 규칙 · 예시는 buildPrompt 글(user)에 있으니 짧게 (길면 작은 AI 가 JSON 대신 설명을 씀)
const GRADE_SYSTEM = 'You grade vocabulary answers by meaning. Reply with only a JSON array, no explanation.';

// 한 번에 AI 에게 보낼 주관식 수. 크면 빠르지만 JSON 이 깨지거나 순서가 섞이기 쉬움 (v1 에서 5개가 가장 나았음)
const BATCH_SIZE = 5;

// AI 대신 글자 비교로 채점한 주관식 문항 하나
function gradeByText(item) {
    const isCorrect = normalizeAnswer(item.user_ans) === normalizeAnswer(item.correct_ans);
    return {
        idx: item.idx,
        question: item.question,
        user_ans: item.user_ans,
        correct_ans: item.correct_ans,
        correct: isCorrect,
        feedback: isCorrect ? "정확해요!" : "정답과 일치하지 않습니다.",
        fallback: true
    };
}

/**
 * ★ 채점
 * @param {object[]} quiz     문제 배열 (generateQuiz 결과)
 * @param {Object<string,string>} answers  { "0": "답", "1": "답", ... } (문항 번호는 0부터, 키는 글자)
 * @param {(percent:number|null, message:string|null, logLine:string|null) => void} [report]
 * @param {{useModel?:boolean, ask?:Function}} [opts]
 *        useModel=false 면 AI 를 안 켜고 글자 비교로만 채점 (모델 안 받은 사람이 몰래 3GB 받으면 안 됨)
 *        ask 는 테스트용 가짜 AI (runPromptExpectingJson 에 그대로 넘김)
 * @returns {Promise<{score:number, correct:number, total:number, graded_by:string, results:object[]}>}
 */
export async function gradeExam(quiz, answers, report = () => {}, opts = { useModel: true }) {
    let results = [];
    let usedFallback = false; // 글자 비교로 대신 채점한 주관식이 있었나
    let usedModel = false;    // AI 가 채점한 주관식이 있었나
    let writtenQuestions = []; // 빈 답이 아닌 주관식들만 따로 모아두기

    for (let i = 0; i < quiz.length; i++) {
        const q = quiz[i];
        const userAns = String(answers[String(i)] ?? '');
        
        if (userAns.trim() === '') { // 유저의 입력이 비어있을 경우.
            results.push({
                idx: i + 1,
                question : q.question,
                user_ans: "(미응답)",
                correct_ans: q.answer,
                correct: false,
                feedback: "답안을 작성하지 않았습니다."
            });
            continue;
        }
        else if (q.type === 'mc') { // 객관식 채점
            const isCorrect = userAns.trim() === q.answer.trim();
            results.push({
                idx: i + 1,
                question : q.question,
                user_ans: userAns,
                correct_ans: q.answer,
                correct: isCorrect,
                feedback:  q.explanation
            });
        }
        else if (q.type === 'written' && q.grading === 'exact') { // 철자 채점 (TOEFL 빈칸). 뜻이 아니라 글자라서 AI 안 씀
            const isCorrect = normalizeAnswer(userAns) === normalizeAnswer(q.answer);
            results.push({
                idx: i + 1,
                question : q.question,
                user_ans: userAns,
                correct_ans: q.answer,
                correct: isCorrect,
                feedback: isCorrect ? "정확해요!" : `정답은 ${q.answer} (${q.meaning})`
            });
        }
        else if (q.type === 'written') { // 주관식 채점
            writtenQuestions.push({ idx: i + 1, question: q.question, user_ans: userAns, correct_ans: q.answer });
        }
    }

    // 주관식 채점: 묶음(BATCH_SIZE)씩 차례로 AI 에게. 엔진이 하나뿐이라 동시에 보내지 않고 하나씩 await
    for (let i = 0; i < writtenQuestions.length; i += BATCH_SIZE) {
        const batch = writtenQuestions.slice(i, i + BATCH_SIZE);
        report(Math.round((i / writtenQuestions.length) * 100), `주관식 채점 중 (${i}/${writtenQuestions.length})`, null);

        let aiResults = null;
        if (opts.useModel !== false) {
            // AI 에게는 비교에 필요한 것만 (idx 는 결과를 제자리에 넣을 때 내가 씀)
            const payload = batch.map(({ question, correct_ans, user_ans }) => ({ question, correct_ans, user_ans }));
            try {
                aiResults = await runPromptExpectingJson(GRADE_SYSTEM, buildPrompt(payload, opts.feedbackLang), { temperature: 0, ask: opts.ask });
            } catch (error) { // 엔진 에러 (모델 못 올림 등) → 이 묶음은 글자 비교
                console.error('[채점] AI 요청 중 에러, 글자 비교로 대신함', error);
            }
        }

        // 보낸 개수와 같은 배열일 때만 AI 결과를 씀. 개수가 다르면 어느 문항 결과인지 알 수 없으니 묶음 전체를 버림
        if (Array.isArray(aiResults) && aiResults.length === batch.length) {
            usedModel = true;
            batch.forEach((item, j) => {
                results.push({
                    idx: item.idx,
                    question: item.question,
                    user_ans: item.user_ans,
                    correct_ans: item.correct_ans,
                    correct: aiResults[j]?.correct === true, // "true" 같은 글자나 빈 값은 오답 (확실할 때만 정답)
                    feedback: String(aiResults[j]?.feedback ?? '')
                });
            });
        } else {
            if (opts.useModel !== false) {
                console.error('[채점] AI 결과가 배열이 아니거나 개수가 다름, 글자 비교로 대신함', aiResults);
                report(null, 'AI 채점 실패, 글자 비교로 대신함', `보낸 ${batch.length}개 · 받은 결과 ${JSON.stringify(aiResults)}`);
            }
            usedFallback = true;
            batch.forEach((item) => results.push(gradeByText(item)));
        }
    }

    // 주관식은 맨 뒤에 붙었으니 문항 순서대로 (결과 화면 · eval.js 가 순서로 짝을 맞춤)
    results.sort((a, b) => a.idx - b.idx);

    const correct = results.filter((result) => result.correct).length;
    const total = quiz.length;
    const score = total === 0 ? 0 : Math.round((correct / total) * 100);
    const gradedBy = usedFallback ? 'fallback' : usedModel ? 'ondevice' : 'local';

    report(100, '채점 완료', null);
    return { score, correct, total, graded_by: gradedBy, results };
}
