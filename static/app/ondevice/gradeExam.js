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

// ---- v1(VoQuiz/static/app/ai_grade.js)에서 그대로 가져온 코드 ----
// payload: [{ word, correct_ans, user_ans }, ...]  → 주관식 채점용 프롬프트
export function buildPrompt(payload) {
    /* 주관식 답안을 Gemini 로 채점. 실패 시 단순 문자열 비교로 폴백 */
    const prompt = `You are a STRICT but fair English teacher grading a Korean student's vocabulary answers.
Grade ONLY on whether 'user_ans' actually means the same as 'correct_ans'. Do not be lenient just to be kind.
[Data] ${JSON.stringify(payload)}

[Rules]
1. Compare 'user_ans' with 'correct_ans' by MEANING.
2. correct=true ONLY if 'user_ans' expresses essentially the same meaning as 'correct_ans' (synonyms or different wording are fine).
3. correct=false if the answer is wrong, unrelated, empty, or random/nonsense characters (e.g. "asdf", "ㄴㅇㄹ", "..."). Never mark gibberish as correct.
4. When unsure, mark correct=false.
5. 'feedback' must be short and in Korean.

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
    let usedFallback = false;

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
        else if (q.type === 'written') { // 주관식 채점
            if (!opts.useModel) { // AI 없이 글자 비교로만 채점
                const isCorrect = normalizeAnswer(userAns) === normalizeAnswer(q.answer);
                usedFallback = true;
                results.push({
                    idx: i + 1,
                    question : q.question,
                    user_ans: userAns,
                    correct_ans: q.answer,
                    correct: isCorrect,
                    feedback:  `정답은 ${q.answer}`,
                    fallback: true
                });
            } else {
                usedFallback = true;  // D12 에서 AI 채점을 붙이기 전까지는 여기서도 글자 비교
                const isCorrect = normalizeAnswer(userAns) === normalizeAnswer(q.answer);
                results.push({
                    idx: i + 1,
                    question: q.question,
                    user_ans: userAns,
                    correct_ans: q.answer,
                    correct: isCorrect,
                    feedback: q.explanation || (isCorrect ? "정답입니다!" : "틀렸습니다."),
                    fallback: true
                });
            }
        }
    }

    const correct = results.filter((result) => result.correct).length;
    const total = quiz.length;
    const score = total === 0 ? 0 : Math.round((correct / total) * 100);
    const gradedBy = usedFallback ? 'fallback' : 'local';

    report(100, '채점 완료', null);
    return { score, correct, total, graded_by: gradedBy, results };
}
