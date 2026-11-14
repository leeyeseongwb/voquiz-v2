/* ============================================================
VoQuiz 프론트엔드 로직 (vanilla JS)
- 같은 서버에서 정적 파일이 서빙되므로 API 는 상대경로 사용.
- 세션은 httponly 쿠키로 유지 → fetch 에 credentials: 'include'.
   ============================================================ */

// ---------- 전역 상태 ----------
let CURRENT_USER = null;
let uploadState = { filename: "", file: null, pages: 0, words: [] };      // 업로드/추출 임시 데이터
let genState = { questions: [], format: "word_to_meaning" };            // 시험지 생성 임시 데이터
let currentWordbook = null;                                   // 열려있는 단어장 상세
let takeState = { exam: null, answers: {}, timer: null, elapsed: 0, limit: 0 };
let reportState = { examId: null, attemptId: null };
let bgJobs = {};                                              // 백그라운드 작업 { extract?, gen? } (아래 '백그라운드 작업' 참고)

// ============================================================
// API 헬퍼
// ============================================================
async function api(path, { method = "GET", body = null, isForm = false } = {}) {
    const opts = { method, credentials: "include", headers: {} };
    if (body && isForm) {
        opts.body = body;                          // FormData
    } else if (body) {
        opts.headers["Content-Type"] = "application/json";
        opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
        // 서버 문구는 한국어 → 화면 언어로 바꿔서 보여 주고, 원문은 raw 에 남긴다 (원문으로 분기하는 곳이 있다)
        const raw = typeof data.detail === "string" ? data.detail : "요청 실패";   // i18n-ok: 아래에서 _t(raw)
        const err = new Error(_t(raw));
        err.raw = raw;
        throw err;
    }
    return data;
}

// ============================================================
// 뷰 전환
// ============================================================
function showView(id) {
    ["view-dashboard", "view-upload", "view-wordbook", "view-exam-create", "view-take", "view-report",
     "view-flashcards", "view-game", "view-cover", "view-dictation", "view-speed", "view-admin", "view-tutor"]
        .forEach(v => document.getElementById(v).classList.add("hidden"));
    document.getElementById(id).classList.remove("hidden");
    document.body.classList.toggle("tutor-full", id === "view-tutor"); // 튜터는 화면 전체를 쓴다 (chat.js)
    // 게임 화면을 벗어나면 타이머 정지
    if (id !== "view-game" && typeof gameState !== "undefined" && gameState.timer) {
        clearInterval(gameState.timer);
    }
    if (id !== "view-take") exitTakeFullscreen();   // 시험 화면을 벗어나면 전체화면 해제
    bgRender();                                       // 지금 보는 화면의 작업은 아래 막대에서 숨긴다
    window.scrollTo(0, 0);
}

function goDashboard() {
    navTo("dashboard");
}

// 시험 응시 중이면 이탈 확인 (제출 후에는 take-questions가 숨겨져 확인 안 뜸)
async function _confirmLeaveExam() {
    const view = document.getElementById("view-take");
    const q = document.getElementById("take-questions");
    const taking = view && !view.classList.contains("hidden") && q && !q.classList.contains("hidden");
    if (!taking) return true;
    return appConfirm(_t("지금까지 입력한 답은 저장되지 않습니다."), { title: _t("시험을 중단하고 나갈까요?"), okText: _t("나가기") });
}

// 사이드바 내비게이션: dashboard(개요) | wordbooks | exams | tutor
async function navTo(section) {
    if (!(await _confirmLeaveExam())) return;   // 시험 중 이탈 확인
    stopTimer();
    document.querySelectorAll(".side-link").forEach(l => l.classList.remove("active"));
    document.querySelector(`.side-link[data-nav="${section}"]`)?.classList.add("active");
    if (section === "tutor") { openTutorView(); return; }   // AI 튜터 전체 화면 (chat.js)
    showView("view-dashboard");
    const isDash = section === "dashboard";
    document.querySelector(".dash-stats").classList.toggle("hidden", !isDash);
    ["wordbooks", "exams"].forEach(t =>
        document.getElementById("tab-" + t).classList.toggle("hidden", isDash || t !== section));
    if (isDash) loadStats();
    else switchTab(section);
    maybeShowLLMBanner();
    window.scrollTo(0, 0);
}

// ===== 온디바이스 AI 상태: 배너 / 배지 / 설정 =====
// 모델 내려받기·삭제 같은 실제 일은 ondevice/index.js 의 window.OnDevice 가 하고, 여기서는 화면만 갱신한다.
// 온디바이스가 '실제로 준비(다운로드)됐는지' — 배지·생성·채점·설정이 이걸 기준으로 함
function isOnDeviceReady() {
    return !!navigator.gpu && !!window.OnDevice && window.OnDevice.isReady();
}

let _llmBannerDismissed = false;
function maybeShowLLMBanner() {
    const banner = document.getElementById("llm-banner");
    if (!banner) return;
    const supported = !!navigator.gpu;     // WebGPU 되는 기기만
    const show = supported && !isOnDeviceReady() && !_llmBannerDismissed && !window.OnDevice?.isDownloading?.();
    banner.classList.toggle("hidden", !show);
}
// 모델을 뒤에서 받는다. 진행률은 오른쪽 아래 카드 · 상단 배지 · 설정에 보이고, 받는 동안 앱을 계속 쓸 수 있다.
async function downloadLLM() {
    if (window.OnDevice.isDownloading()) {
        toast(_t("이미 받는 중이에요. 오른쪽 아래에서 진행률을 볼 수 있어요."));
        return false;
    }
    document.getElementById("llm-banner")?.classList.add("hidden");
    toast(_t("온디바이스 AI를 뒤에서 받기 시작했어요. 그동안 앱을 계속 써도 돼요."));
    const done = window.OnDevice.prepare();
    updateModeStatus();
    renderOnDeviceSettings();
    const ok = await done;
    if (ok) toast(_t("온디바이스 AI 준비 완료! 🎉"), "success");
    // 취소 · 실패 안내는 진행 카드가 보여 준다. 실패하거나 취소하면 배너를 다시 띄운다
    maybeShowLLMBanner();
    updateModeStatus();       // 배지 갱신
    renderOnDeviceSettings(); // 설정 버튼 갱신 (다운로드 → 삭제)
    return ok;
}
// 진행률이 바뀔 때마다 배지 · 설정을 다시 그린다 (ondevice/index.js 가 0.2초에 한 번까지만 알린다)
window.addEventListener("ondevice-download", () => {
    updateModeStatus();
    if (!document.getElementById("profile-modal")?.classList.contains("hidden")) renderOnDeviceSettings();
});
function dismissLLMBanner() {
    _llmBannerDismissed = true; // 이번 세션 동안만 숨김
    document.getElementById("llm-banner")?.classList.add("hidden");
}

// AI 기능(단어 추출·문제 생성·첨삭·튜터)을 쓰기 전에 호출: 준비 안 됐으면 안내 후 다운로드.
// 반환: AI를 쓸 수 있으면 true
async function ensureOnDeviceAI(featureName) {
    if (!navigator.gpu) {
        await appAlert(_t("{feature}은(는) 기기 안의 AI(WebGPU)로 작동해요.\n이 브라우저는 WebGPU를 지원하지 않아요. 최신 Chrome/Edge에서 사용해 주세요.", { feature: featureName }),
            { title: _t("지원하지 않는 기기예요") });
        return false;
    }
    if (isOnDeviceReady()) return true;
    if (window.OnDevice?.isDownloading()) {
        // 뒤에서 받는 중: 기다리게 막지 않고 안내만 한다
        toast(_t("온디바이스 AI를 받는 중이에요 ({pct}%). 다 받은 뒤 {feature}을(를) 다시 눌러 주세요.",
            { pct: window.OnDevice.downloadState().percent, feature: _t(featureName) }));
        return false;
    }
    const ok = await appConfirm(_t("{feature}에는 온디바이스 AI({size})가 필요해요.\n지금 내려받을까요? 처음 한 번만 받으면 돼요.", { feature: _t(featureName), size: _t(window.OnDevice.sizeLabel) }),
        { title: _t("온디바이스 AI 다운로드"), okText: _t("다운로드") });
    if (!ok) return false;
    // 받는 동안 기다리게 하지 않는다: 뒤에서 받기 시작하고, 다 받으면 다시 누르라고 안내
    downloadLLM();
    toast(_t("다 받으면 {feature}을(를) 다시 눌러 주세요.", { feature: _t(featureName) }));
    return false;
}

// ===== AI 상태 배지 — 우측 상단 (읽기 전용) =====
function updateModeStatus() {
    const el = document.getElementById("mode-status");
    if (!el) return;
    el.removeAttribute("title"); // 네이티브 툴팁 대신 커스텀 인앱 팝업 사용
    if (window.OnDevice?.isDownloading?.()) {
        const st = window.OnDevice.downloadState();
        el.className = "mode-status downloading";
        el.innerHTML = `<span class="ms-label"><span class="ico">${ICONS.download}</span> ${st.state === "preparing" ? _t("AI 준비 중") : _t("AI 받는 중 {pct}%", { pct: st.percent })}</span>
            <div class="mode-tip">
                <b><span class="ico">${ICONS.download}</span> ${_t("온디바이스 AI 받는 중")}</b>
                <ul><li>${_t("받는 동안 앱을 계속 써도 돼요. 이 탭은 닫지 마세요.")}</li></ul>
            </div>`;
    } else if (isOnDeviceReady()) {
        el.className = "mode-status ondevice";
        el.innerHTML = `<span class="ms-label"><span class="ico">${ICONS.chip}</span> ${_t("온디바이스 AI")}</span>
            <div class="mode-tip">
                <b><span class="ico">${ICONS.chip}</span> ${_t("온디바이스 AI")}</b>
                <ul><li>${_t("문제 생성·채점이 이 기기 안에서 이뤄져요 (비공개)")}</li>
                    <li>${_t("무료이고 사용 제한이 없어요")}</li></ul>
            </div>`;
    } else {
        el.className = "mode-status gemini";
        const rec = navigator.gpu
            ? _t("온디바이스 AI를 <b>다운로드</b>하면 AI 기능을 쓸 수 있어요 (설정 또는 상단 배너)")
            : _t("이 기기는 온디바이스 AI(WebGPU)를 지원하지 않아요");
        el.innerHTML = `<span class="ms-label"><span class="ico">${ICONS.cloud}</span> ${_t("AI 준비 안 됨")}</span>
            <div class="mode-tip">
                <b><span class="ico">${ICONS.cloud}</span> ${_t("AI 기능 꺼짐")}</b>
                <ul><li>${_t("단어 추출·문제 생성·주관식 채점에 온디바이스 AI가 필요해요")}</li>
                    <li>${rec}</li></ul>
            </div>`;
    }
}
// 설정의 온디바이스 AI 섹션: 상태에 따라 다운로드/삭제/미지원 안내
function renderOnDeviceSettings() {
    const box = document.getElementById("ondevice-settings-body");
    if (!box) return;
    const size = _t(window.OnDevice?.sizeLabel || "");
    if (window.OnDevice?.isDownloading?.()) {
        const st = window.OnDevice.downloadState();
        const pct = st.state === "preparing" ? 100 : st.percent;
        box.innerHTML = `<div class="set-dl">
                <div class="set-dl-top"><b>${st.state === "preparing" ? _t("AI 준비 중") : _t("온디바이스 AI 받는 중")}</b><span>${st.state === "preparing" ? "" : pct + "%"}</span></div>
                <div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div>
            </div>
            ${st.state === "downloading" ? `<button class="btn-ghost" style="width:100%;margin-top:10px" onclick="cancelLLMLoad()">${_t("다운로드 취소")}</button>` : ""}
            <p class="muted set-note">${_t("받는 동안 앱을 계속 써도 돼요. 이 탭은 닫지 마세요.")}</p>`;
    } else if (isOnDeviceReady()) {
        box.innerHTML = `<button class="btn-ghost danger" style="width:100%" onclick="clearOnDeviceAI()"><span class="ico">${ICONS.trash}</span> ${_t("온디바이스 AI 모델 캐시 삭제 ({size})", { size })}</button>
            <p class="muted set-note">${_t("브라우저에 저장된 모델을 삭제해 저장 공간을 비워요. 삭제하면 AI 기능을 다시 쓰려면 모델을 새로 받아야 해요.")}</p>`;
    } else if (navigator.gpu) {
        box.innerHTML = `<button class="btn-primary" style="width:100%" onclick="downloadLLM()"><span class="ico">${ICONS.download}</span> ${_t("온디바이스 AI 다운로드 ({size})", { size })}</button>
            <p class="muted set-note">${_t("받아 두면 단어 추출·문제 생성·채점을 이 기기 안에서 처리해요 (무료·무제한·비공개). 처음 한 번만 내려받으면 돼요.")}</p>`;
    } else {
        box.innerHTML = `<p class="muted">${_t("이 기기는 온디바이스 AI(WebGPU)를 지원하지 않아 AI 기능을 쓸 수 없어요. 최신 Chrome/Edge 등 지원 브라우저에서 사용해 주세요.")}</p>`;
    }
}
// 설정: 온디바이스 AI 모델 캐시 삭제 (저장공간 비우기)
async function clearOnDeviceAI() {
    if (!await showConfirm(_t("온디바이스 AI 캐시 삭제"),
        _t("온디바이스 AI 모델 캐시({size})를 삭제할까요?\n이후 AI 기능을 쓰려면 모델을 다시 내려받아야 해요.", { size: _t(window.OnDevice.sizeLabel) }),
        { okText: _t("삭제"), danger: true })) return;
    try {
        await window.OnDevice.clearModel();   // 캐시 + 메모리 엔진 해제 + 준비 표시 해제
        _llmBannerDismissed = false;          // 배너 다시 뜰 수 있게
        toast(_t("온디바이스 AI 모델 캐시를 삭제했어요."), "success");
        updateModeStatus();       // 배지 갱신
        renderOnDeviceSettings(); // 설정 버튼 갱신 (삭제 → 다운로드)
        maybeShowLLMBanner();     // 다운로드 배너 다시 표시
    } catch (e) { toastErr(_t("삭제 실패: ") + _t(e.message)); }
}

// ============================================================
// 인증
// ============================================================
function showAuthPane(name) {
    ["login", "signup", "verify"].forEach(p =>
        document.getElementById(`pane-${p}`).classList.toggle("hidden", p !== name));
    hideAuthError();
}

function showAuthError(msg) {
    const el = document.getElementById("auth-error");
    el.textContent = msg; el.classList.remove("hidden");
}
function hideAuthError() { document.getElementById("auth-error").classList.add("hidden"); }

async function doSignup() {
    const email = document.getElementById("signup-email").value.trim();
    const password = document.getElementById("signup-password").value;
    const password2 = document.getElementById("signup-password2").value;
    if (!email || !password) return showAuthError(_t("이메일과 비밀번호를 입력하세요."));
    if (!checkPwRules()) return showAuthError(_t("비밀번호 요구사항을 모두 충족해야 합니다. (6~15자, 영문+숫자+특수문자)"));
    if (password !== password2) return showAuthError(_t("비밀번호가 일치하지 않습니다."));
    try {
        const r = await api("/api/signup", { method: "POST", body: { email, password } });
        document.getElementById("verify-target").textContent = email;
        window._pendingEmail = email;
        showAuthPane("verify");
        showDevCode(r.dev_code);
    } catch (e) { showAuthError(e.message); }
}

async function resendCode() {
    const email = window._pendingEmail;
    const password = document.getElementById("signup-password").value || "x";
    try {
        const r = await api("/api/resend-code", { method: "POST", body: { email, password } });
        showDevCode(r.dev_code);
    } catch (e) { showAuthError(e.message); }
}

function showDevCode(code) {
    const box = document.getElementById("dev-code-box");
    if (code) {
        box.innerHTML = _t("🧪 개발 모드 인증 코드: <b>{code}</b> (실제 서비스에선 이메일로 발송)", { code });
        box.classList.remove("hidden");
    } else box.classList.add("hidden");
}

async function doVerify() {
    const email = window._pendingEmail;
    const code = document.getElementById("verify-code").value.trim();
    if (!code) return showAuthError(_t("인증 코드를 입력하세요."));
    try {
        await api("/api/verify", { method: "POST", body: { email, code } });
        await enterApp();
    } catch (e) { showAuthError(e.message); }
}

async function doLogin() {
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    if (!email || !password) return showAuthError(_t("이메일과 비밀번호를 입력하세요."));
    try {
        await api("/api/login", { method: "POST", body: { email, password } });
        await enterApp();
    } catch (e) {
        // 미인증 계정이면 인증 화면으로 유도
        if ((e.raw || e.message).includes("인증")) {   // i18n-ok: 서버 원문(한국어)으로 분기 — 화면 문구가 아님
            window._pendingEmail = email;
            document.getElementById("verify-target").textContent = email;
            try {
                const r = await api("/api/resend-code", { method: "POST", body: { email, password } });
                showDevCode(r.dev_code);
            } catch (_) {}
            showAuthPane("verify");
        }
        showAuthError(e.message);
    }
}

async function doLogout() {
    await api("/api/logout", { method: "POST" });
    CURRENT_USER = null;
    document.getElementById("profile-modal").classList.add("hidden");   // 다시 로그인했을 때 설정 창이 열려 있지 않게
    document.getElementById("view-app").classList.add("hidden");
    document.getElementById("view-auth").classList.remove("hidden");
}

async function enterApp() {
    const me = await api("/api/me");
    CURRENT_USER = me;
    renderUserChip();
    // 파일럿 계측: WebGPU 지원 여부 기록 (접근 격차 데이터)
    fetch("/api/pilot/device", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webgpu: !!navigator.gpu }) }).catch(() => {});
    document.getElementById("nav-admin")?.classList.toggle("hidden", !me.is_admin); // 관리자 메뉴는 관리자만
    document.getElementById("view-auth").classList.add("hidden");
    document.getElementById("view-app").classList.remove("hidden");
    // 관리자 계정: 일반 기능 없이 '통계(파일럿 데이터)'만 보여준다
    document.body.classList.toggle("admin-only", !!me.is_admin);
    if (me.is_admin) openAdminView();
    else goDashboard();
}

// 상단바 프로필 칩 렌더링 (닉네임 / 아바타)
function renderUserChip() {
    const u = CURRENT_USER;
    document.getElementById("topbar-nick").textContent = u.nickname || u.email;
    const av = document.getElementById("topbar-avatar");
    av.innerHTML = u.avatar ? `<img src="${u.avatar}" alt="">` : "🙂";
}

// 페이지 로드 시 세션 확인
async function init() {
    try { await enterApp(); }
    catch (e) {
        document.getElementById("view-auth").classList.remove("hidden");
        showAuthPane("login");
    }
}

// ============================================================
// 대시보드
// 시나리오별 인사말 (시간대 / 오랜만 / 무작위 응원)
function pickGreeting() {
    const name = esc(CURRENT_USER.nickname || CURRENT_USER.email);
    const b = s => `${s.replace("{name}", `<b>${name}</b>`)}`;
    const now = Date.now();
    const last = parseInt(localStorage.getItem("lastVisit") || "0");
    localStorage.setItem("lastVisit", String(now));
    const days = last ? (now - last) / 86400000 : 0;
    const hour = new Date().getHours();

    // 선생님용 인사말 (반·학생 관리 맥락)
    if (CURRENT_USER?.limits?.can_create_class) {
        let tg;
        if (hour < 11) tg = [_t("좋은 아침이에요, {name} 선생님 ☀️ 오늘도 학생들과 함께!"),
            _t("{name} 선생님, 상쾌한 아침이에요 📚 오늘 수업도 힘내세요!")];
        else if (hour < 18) tg = [_t("{name} 선생님, 오늘도 수고 많으세요 🍎"),
            _t("우리 반 학생들이 기다려요, {name} 선생님 👩‍🏫")];
        else tg = [_t("오늘 하루도 고생하셨어요, {name} 선생님 🌆"),
            _t("{name} 선생님, 학생들 성적을 확인해볼까요? 📊")];
        return b(pick(tg));
    }

    if (last && days >= 3) {
        return b(pick([_t("오랜만이에요, {name}님! 다시 만나 반가워요 🙌"),
            _t("{name}님, 그동안 잘 지냈나요? 다시 시작해봐요 💪"),
            _t("돌아오신 걸 환영해요, {name}님 🎉 오늘부터 다시 차근차근!")]));
    }
    if (last && days >= 1) {
        return b(pick([_t("다시 오셨네요, {name}님 👋 오늘도 화이팅!"),
            _t("{name}님, 꾸준함이 실력이에요. 오늘도 시작해볼까요? ✨")]));
    }
    let timeGreet;
    if (hour < 6) timeGreet = [_t("늦은 밤이네요, {name}님 🌙 무리하지 말아요"), _t("밤에도 열공, {name}님 대단해요 🌜")];
    else if (hour < 11) timeGreet = [_t("좋은 아침이에요, {name}님 ☀️"), _t("상쾌한 아침, {name}님 오늘도 파이팅! 🌤")];
    else if (hour < 14) timeGreet = [_t("점심 잘 챙기셨나요, {name}님? 🍚"), _t("활기찬 오후예요, {name}님 💫")];
    else if (hour < 18) timeGreet = [_t("나른한 오후, {name}님 잠깐 단어 어때요? ☕"), _t("오후도 알차게, {name}님 👍")];
    else if (hour < 22) timeGreet = [_t("좋은 저녁이에요, {name}님 🌆"), _t("하루 마무리 학습, {name}님 멋져요 🌟")];
    else timeGreet = [_t("편안한 밤이에요, {name}님 🌙"), _t("잠들기 전 복습 한 번, {name}님? 😴")];
    return b(pick(timeGreet));
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// ============================================================
async function loadStats() {
    // 인사말 (시간대·방문 간격 등 시나리오별)
    document.getElementById("dash-greeting").innerHTML = pickGreeting();

    try {
        const s = await api("/api/stats");
        document.getElementById("kpi-wordbooks").textContent = s.totals.wordbooks;
        document.getElementById("kpi-words").textContent = s.totals.words;
        document.getElementById("kpi-exams").textContent = s.totals.exams;
        document.getElementById("kpi-attempts").textContent = s.totals.attempts;
        document.getElementById("kpi-avg").innerHTML = `${s.avg_score}<span class="unit">%</span>`;
        document.getElementById("kpi-best").innerHTML = `${s.best_score}<span class="unit">%</span>`;
        renderExamScores(s.exam_scores || []);
        renderRecent(s.recent);
    } catch (e) {}
    loadShare();       // 공유 카드 상태
    loadNotices();     // 공지 (작게)
}


// 시험지별 성적 (막대) — 점수 추이 대체 위젯
function renderExamScores(list) {
    const box = document.getElementById("exam-scores");
    if (!box) return;
    if (!list.length) {
        box.innerHTML = `<div class="trend-empty">${_t("아직 응시한 시험지가 없어요.<br>시험을 풀면 시험지별 성적이 표시됩니다.")}</div>`;
        return;
    }
    box.innerHTML = list.map(e => {
        const cls = e.avg >= 80 ? "hi" : (e.avg >= 50 ? "mid" : "lo");   // 평균 기준 색상
        return `<div class="es-row" onclick="openExamResults(${e.exam_id})" title="${_t("응시 리포트 보기")}">
            <div class="es-top"><span class="es-name">${esc(e.name)}</span>
                <span class="es-best ${cls}">${e.avg}%</span></div>
            <div class="es-track"><div class="es-bar ${cls}" style="width:${e.avg}%"></div></div>
            <div class="es-sub">${_t("최고 {best}% · {n}회 응시", { best: e.best, n: e.attempts })}</div>
        </div>`;
    }).join("");
}


// ============================================================
// 학습 기능 — 플래시카드 & 단어 맞추기 게임
// ============================================================
function backToWordbook() {
    if (currentWordbook) openWordbook(currentWordbook.id);
    else goDashboard();
}

// 학습용 단어 (뜻 있는 것만) — 학습 설정 모달 범위. 커스텀 풀(취약단어 등) 지원.
function learnWords() {
    const custom = studyState.pool && studyState.pool.length;
    const all = (custom ? studyState.pool : (currentWordbook?.words || [])).filter(w => w.word && w.meaning);
    const s = parseInt(document.getElementById("study-start")?.value) || 1;
    const e = parseInt(document.getElementById("study-end")?.value) || all.length;
    return custom ? all.slice(s - 1, e) : all.filter(w => w.seq >= s && w.seq <= e);
}

// ---- 대시보드 '단어 학습하기': 단어장 고르기 → 학습 설정 모달 ----
async function startStudyPick() {
    try {
        const { wordbooks } = await api("/api/wordbooks");
        const usable = wordbooks.filter(wb => wb.word_count > 0);
        if (!usable.length) return toast(_t("학습할 단어장이 없어요. 먼저 단어장을 만들어 주세요."), "info");
        if (usable.length === 1) return pickStudyWordbook(usable[0].id);   // 하나뿐이면 바로
        document.getElementById("study-pick-list").innerHTML = usable.map(wb => `
            <button class="pick-item" onclick="pickStudyWordbook(${wb.id})">
                <span class="pick-name">${esc(wb.name)}</span>
                <span class="pick-meta"><span class="lang-badge">${langLabel(wb.language)}</span> ${_t("{n} 단어", { n: wb.word_count })}</span>
            </button>`).join("");
        document.getElementById("study-pick-modal").classList.remove("hidden");
    } catch (e) { toastErr(_t("불러오기 실패: ") + _t(e.message)); }
}
function closeStudyPick(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById("study-pick-modal").classList.add("hidden");
}
async function pickStudyWordbook(id) {
    closeStudyPick();
    try {
        const { wordbook, words } = await api(`/api/wordbooks/${id}`);
        currentWordbook = { ...wordbook, words };   // 학습이 끝나면 '← 단어장' 으로 이 단어장에 돌아감
        openStudySetup();
    } catch (e) { toastErr(_t("불러오기 실패: ") + _t(e.message)); }
}

// ---- 학습 설정 모달 ----
let studyState = { method: "flashcard", game: "match" };

function openStudySetup(pool) {
    const custom = Array.isArray(pool) && pool.length;
    if (!custom && !currentWordbook) return;
    studyState = { method: "flashcard", game: "match", pool: custom ? pool : null };
    const words = custom ? pool : currentWordbook.words;
    document.getElementById("study-start").value = 1;
    document.getElementById("study-end").value = words.length;
    document.querySelectorAll("#study-modal .method-card[data-method]").forEach((c, i) => c.classList.toggle("selected", i === 0));
    document.querySelectorAll("#study-modal .method-card[data-game]").forEach((c, i) => c.classList.toggle("selected", i === 0));
    document.getElementById("study-game-types").classList.add("hidden");
    // 영영풀이/예문 없으면 해당 게임 유형 숨김
    const hasDef = words.some(w => w.definition && w.definition.trim());
    const hasEx = words.some(w => w.example && w.example.trim());
    document.getElementById("gt-def").classList.toggle("hidden", !hasDef);
    document.getElementById("gt-sentence").classList.toggle("hidden", !hasEx);
    updateStudyCount();
    document.getElementById("study-modal").classList.remove("hidden");
}

function closeStudySetup(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById("study-modal").classList.add("hidden");
}
function updateStudyCount() {
    document.getElementById("study-count").textContent = learnWords().length;
}
function studySelectAll() {
    const total = (studyState.pool && studyState.pool.length) ? studyState.pool.length : (currentWordbook?.words.length || 0);
    document.getElementById("study-start").value = 1;
    document.getElementById("study-end").value = total;
    updateStudyCount();
}

function selectMethod(el) {
    el.parentElement.querySelectorAll(".method-card").forEach(c => c.classList.remove("selected"));
    el.classList.add("selected");
    studyState.method = el.dataset.method;
    document.getElementById("study-game-types").classList.toggle("hidden", studyState.method !== "game");
}
function selectGameType(el) {
    el.parentElement.querySelectorAll(".method-card").forEach(c => c.classList.remove("selected"));
    el.classList.add("selected");
    studyState.game = el.dataset.game;
}
async function startStudy() {
    const words = learnWords();
    if (!words.length) return toastErr(_t("학습할 단어가 없어요."));
    const m = studyState.method;
    closeStudySetup();
    if (m === "flashcard") startFlashcardsWith(words);
    else if (m === "cover") startCover(words);
    else if (m === "dictation") startDictation(words);
    else if (m === "game") startGame(studyState.game, words);
}

// ---- 플래시카드 ----
let fcState = { cards: [], idx: 0, flipped: false, returnTo: null };

// 임의의 단어 목록으로 플래시카드 시작 (플래너/캘린더에서도 재사용)
function startFlashcardsWith(cards, returnTo) {
    if (!cards || cards.length < 1) return toastErr(_t("학습할 단어가 없어요."));
    fcState = { cards: [...cards], idx: 0, flipped: false, returnTo: returnTo || null };
    renderFlashcard();
    showView("view-flashcards");
}

function renderFlashcard() {
    const c = fcState.cards[fcState.idx];
    document.getElementById("fc-word").textContent = c.word;
    document.getElementById("fc-mean").textContent = c.meaning;
    document.getElementById("fc-ex").textContent = c.reading ? `${c.reading}  ·  ${c.example || ""}` : (c.example || "");
    document.getElementById("fc-progress").textContent = `${fcState.idx + 1} / ${fcState.cards.length}`;
    fcState.flipped = false;
    document.getElementById("fc-inner").classList.remove("flipped");
    // 예문 연습 영역 초기화
    document.getElementById("fc-practice").classList.add("hidden");
    document.getElementById("fc-sentence").value = "";
    const fb = document.getElementById("fc-feedback");
    fb.classList.add("hidden"); fb.innerHTML = "";
}
function flipCard() {
    fcState.flipped = !fcState.flipped;
    document.getElementById("fc-inner").classList.toggle("flipped", fcState.flipped);
    // 카드를 뒤집으면 예문 쓰기 영역 표시
    document.getElementById("fc-practice").classList.toggle("hidden", !fcState.flipped);
    if (fcState.flipped) {
        document.getElementById("fc-practice-actions").classList.remove("hidden");
    }
}

async function checkSentence() {
    const sentence = document.getElementById("fc-sentence").value.trim();
    if (!sentence) return toast(_t("예문을 입력해주세요."), "error");
    if (!await ensureOnDeviceAI(_t("예문 첨삭"))) return;
    const c = fcState.cards[fcState.idx];
    const btn = document.querySelector("#fc-practice-actions button");
    const old = btn.textContent; btn.textContent = _t("🤖 첨삭 중..."); btn.disabled = true;
    try {
        const r = await window.OnDevice.checkSentence({
            word: c.word, meaning: c.meaning, sentence,
            language: currentWordbook?.language || "en", explainLang: I18N.lang });   // 첨삭 피드백은 화면 언어로
        const fb = document.getElementById("fc-feedback");
        fb.className = "fc-feedback " + (r.correct ? "ok" : "no");
        fb.innerHTML = `<div class="fb-verdict">${r.correct ? _t("✅ 잘 썼어요!") : _t("✏️ 이렇게 다듬어봐요")}</div>
            <div class="fb-text">${esc(_t(r.feedback))}</div>
            ${r.correction ? `<div class="fb-correction">👉 ${esc(r.correction)}</div>` : ""}`;
        fb.classList.remove("hidden");
    } catch (e) {
        toast(_t(e.message), "error");
    } finally { btn.textContent = old; btn.disabled = false; }
}
function fcMove(dir) {
    const n = fcState.cards.length;
    fcState.idx = (fcState.idx + dir + n) % n;
    renderFlashcard();
}
function fcShuffle() {
    fcState.cards = shuffle([...fcState.cards]);
    fcState.idx = 0;
    renderFlashcard();
}

// ---- 단어 게임 (짝맞추기 / 스피드 / 스펠링) ----
let gameState = { tiles: [], first: null, matched: 0, total: 0, seconds: 0, timer: null, lock: false, pool: [], type: "match" };

// 게임 진입점: type(match/match_def/speed/spelling), words(선택된 단어)
function startGame(type = "match", words = null) {
    const pool = (words || learnWords());
    gameState.type = type;
    gameState.pool = pool;
    if (type === "speed") return startSpeedQuiz(pool);
    if (type === "spelling") return startSpelling(pool);
    if (type === "sentence_fill") return startSentenceFill(pool);
    // 짝 맞추기 (match / match_def)
    const def = type === "match_def";
    let p = def ? pool.filter(w => w.definition && w.definition.trim()) : pool;
    if (p.length < 3) {
        return toastErr(def ? _t("영영풀이가 있는 단어가 3개 이상 필요해요.") : _t("게임을 하려면 단어가 3개 이상 필요해요."));
    }
    const picked = shuffle([...p]).slice(0, Math.min(8, p.length));
    const tiles = [];
    picked.forEach((w, i) => {
        tiles.push({ pair: i, kind: "word", text: w.word, matched: false });
        tiles.push({ pair: i, kind: "mean", text: def ? w.definition : w.meaning, matched: false });
    });
    gameState = { ...gameState, tiles: shuffle(tiles), first: null, matched: 0, total: picked.length,
                  seconds: 0, timer: null, lock: false };
    document.getElementById("game-title").innerHTML = `<span class="ico">${ICONS.link}</span> ${_t("짝 맞추기")}`;
    document.getElementById("game-sub").textContent = def ? _t("단어와 영영풀이를 짝지어 보세요") : _t("단어와 뜻을 짝지어 보세요");
    document.getElementById("game-done").classList.add("hidden");
    renderGame();
    updateGameStats();
    clearInterval(gameState.timer);
    gameState.timer = setInterval(() => { gameState.seconds++; updateGameStats(); }, 1000);
    showView("view-game");
}
// "다시 하기" — 같은 유형으로 재시작
function restartGame() { startGame(gameState.type, gameState.pool); }

function renderGame() {
    const board = document.getElementById("game-board");
    board.classList.remove("hidden");
    board.innerHTML = gameState.tiles.map((t, i) =>
        `<button class="game-tile ${t.kind}" data-i="${i}" onclick="pickTile(${i})">${esc(t.text)}</button>`
    ).join("");
}

function pickTile(i) {
    if (gameState.lock) return;
    const t = gameState.tiles[i];
    if (t.matched) return;
    const el = document.querySelector(`.game-tile[data-i="${i}"]`);
    if (gameState.first === i) { // 같은 타일 재클릭 → 선택 해제
        el.classList.remove("sel"); gameState.first = null; return;
    }
    el.classList.add("sel");
    if (gameState.first === null) { gameState.first = i; return; }

    // 두 번째 선택 → 매칭 판정
    const a = gameState.tiles[gameState.first], b = t;
    const elA = document.querySelector(`.game-tile[data-i="${gameState.first}"]`);
    if (a.pair === b.pair && a.kind !== b.kind) {
        a.matched = b.matched = true;
        gameState.first = null;
        gameState.matched++;
        updateGameStats();
        // 먼저 초록색으로 표시(correct) → 잠깐 뒤 사라짐(matched)
        elA.classList.remove("sel"); el.classList.remove("sel");
        elA.classList.add("correct"); el.classList.add("correct");
        setTimeout(() => {
            elA.classList.add("matched"); el.classList.add("matched");
        }, 450);
        if (gameState.matched === gameState.total) setTimeout(finishGame, 500);
    } else {
        gameState.lock = true;
        elA.classList.add("wrong"); el.classList.add("wrong");
        setTimeout(() => {
            elA.classList.remove("sel", "wrong"); el.classList.remove("sel", "wrong");
            gameState.first = null; gameState.lock = false;
        }, 700);
    }
}

function updateGameStats() {
    document.getElementById("game-time").textContent = `${gameState.seconds}s`;
    document.getElementById("game-pairs").textContent = `${gameState.matched}/${gameState.total}`;
}

function finishGame() {
    clearInterval(gameState.timer);
    // 비어버린 보드를 숨기고 결과만 깔끔하게 표시
    document.getElementById("game-board").classList.add("hidden");
    document.getElementById("game-result").textContent =
        _t("완료! 🎉 {n}쌍을 {s}초에 맞혔어요", { n: gameState.total, s: gameState.seconds });
    document.getElementById("game-done").classList.remove("hidden");
}

function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

// ============================================================
// 가리고 외우기 (능동 회상 · Roediger & Karpicke 2006 testing effect)
// ============================================================
let coverState = { words: [], hide: "meaning" };

function startCover(words) {
    coverState = { words, hide: "meaning" };
    renderCover();
    showView("view-cover");
}
function renderCover() {
    const box = document.getElementById("cover-list");
    box.innerHTML = coverState.words.map((w, i) => `
        <div class="cover-row" id="cover-${i}">
            <span class="cover-num">${w.seq}</span>
            <span class="cover-word ${coverState.hide === "word" ? "hidden-cell" : ""}" onclick="coverReveal(${i}, 'word')">${esc(w.word)}</span>
            <span class="cover-mean ${coverState.hide === "meaning" ? "hidden-cell" : ""}" onclick="coverReveal(${i}, 'mean')">${esc(w.meaning || "")}</span>
        </div>`).join("");
    document.getElementById("cover-hide-btn").textContent = coverState.hide === "meaning" ? _t("단어 가리기") : _t("뜻 가리기");
}
function coverToggle(what) {
    coverState.hide = what === "word" ? "word" : "meaning";
    renderCover();
}
function coverRevealAll() {
    document.querySelectorAll("#cover-list .hidden-cell").forEach(el => el.classList.remove("hidden-cell"));
}
function coverReveal(i, which) {
    const row = document.getElementById(`cover-${i}`);
    const cell = row.querySelector(which === "word" ? ".cover-word" : ".cover-mean");
    cell.classList.toggle("hidden-cell");
}

// ============================================================
// 받아쓰기 (생성 연습 · production practice) — SRS 반영
// ============================================================
let dictState = { words: [], idx: 0, correct: 0, revealed: false };

function startDictation(words) {
    dictState = { words: shuffle([...words]), idx: 0, correct: 0, revealed: false };
    document.getElementById("dict-done").classList.add("hidden");
    document.querySelector("#view-dictation .fc-controls").classList.remove("hidden");
    document.getElementById("dict-input").parentElement && renderDictation();
    showView("view-dictation");
}
function renderDictation() {
    const w = dictState.words[dictState.idx];
    document.getElementById("dict-progress").textContent = `${dictState.idx + 1} / ${dictState.words.length}`;
    document.getElementById("dict-meaning").textContent = w.meaning || w.definition || "";
    document.getElementById("dict-hint").textContent = w.word ? _t("힌트: {n}글자 · {first}…", { n: w.word.length, first: w.word[0] }) : "";
    const inp = document.getElementById("dict-input");
    inp.value = ""; inp.disabled = false; inp.focus();
    const fb = document.getElementById("dict-feedback");
    fb.classList.add("hidden"); fb.innerHTML = "";
    dictState.revealed = false;
    if (dictState.spelling) _renderSpellingHint();
}
function dictSubmit() {
    const w = dictState.words[dictState.idx];
    const ans = document.getElementById("dict-input").value.trim();
    if (!ans) return;
    const ok = ans.toLowerCase() === (w.word || "").toLowerCase();
    if (ok) dictState.correct++;
    const fb = document.getElementById("dict-feedback");
    fb.className = "dict-feedback " + (ok ? "ok" : "no");
    fb.innerHTML = ok ? _t("✅ 정답!") : `❌ ${_t("정답:")} <b>${esc(w.word)}</b>`;
    fb.classList.remove("hidden");
    document.getElementById("dict-input").disabled = true;
    setTimeout(dictNext, 900);
}
function dictReveal() {
    const w = dictState.words[dictState.idx];
    const fb = document.getElementById("dict-feedback");
    fb.className = "dict-feedback no";
    fb.innerHTML = `${_t("정답:")} <b>${esc(w.word)}</b>`;
    fb.classList.remove("hidden");
}
function dictNext() {
    if (dictState.idx >= dictState.words.length - 1) {
        document.querySelector("#view-dictation .fc-controls").classList.add("hidden");
        document.getElementById("dict-result").textContent =
            _t("완료! 🎉 {n}개 중 {c}개 정답", { n: dictState.words.length, c: dictState.correct });
        document.getElementById("dict-done").classList.remove("hidden");
        return;
    }
    dictState.idx++;
    renderDictation();
}

// ============================================================
// 스피드 퀴즈 (4지선다 · 재인 속도)
// ============================================================
let speedState = { qs: [], idx: 0, correct: 0, seconds: 0, timer: null };

function startSpeedQuiz(words) {
    if (words.length < 4) return toastErr(_t("스피드 퀴즈는 단어가 4개 이상 필요해요."));
    const pool = shuffle([...words]);
    const qs = pool.slice(0, Math.min(15, pool.length)).map(w => {
        const distractors = shuffle(words.filter(x => x.word !== w.word)).slice(0, 3).map(x => x.meaning);
        return { word: w.word, answer: w.meaning, meaning: w.meaning, wordbook_id: w.wordbook_id, options: shuffle([w.meaning, ...distractors]) };
    });
    speedState = { qs, idx: 0, correct: 0, seconds: 0, timer: null };
    document.getElementById("speed-done").classList.add("hidden");
    document.getElementById("speed-options").classList.remove("hidden");
    renderSpeed();
    clearInterval(speedState.timer);
    speedState.timer = setInterval(() => { speedState.seconds++; document.getElementById("speed-time").textContent = speedState.seconds; }, 1000);
    showView("view-speed");
}
function renderSpeed() {
    const q = speedState.qs[speedState.idx];
    document.getElementById("speed-progress").textContent = `${speedState.idx + 1} / ${speedState.qs.length}`;
    const qEl = document.getElementById("speed-q");
    qEl.textContent = q.prompt || q.word;
    qEl.classList.toggle("speed-sentence", !!q.prompt);
    document.getElementById("speed-options").innerHTML = q.options.map(o =>
        `<button class="speed-opt" onclick="speedPick(this, ${jsAttr(o)})">${esc(o)}</button>`).join("");
}

// 예문 채우기 게임 — 예문의 빈칸에 알맞은 단어 고르기
function startSentenceFill(words) {
    const withEx = words.filter(w => w.example && w.example.trim() && w.word);
    if (withEx.length < 4) return toastErr(_t("예문이 있는 단어가 4개 이상 필요해요."));
    const pool = shuffle([...withEx]);
    const qs = pool.slice(0, Math.min(15, pool.length)).map(w => {
        // 예문에서 단어를 빈칸으로 (대소문자 무시)
        const re = new RegExp(w.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig");
        const blanked = w.example.replace(re, "______");
        const distractors = shuffle(words.filter(x => x.word !== w.word)).slice(0, 3).map(x => x.word);
        return { prompt: blanked, word: w.word, answer: w.word, meaning: w.meaning, wordbook_id: w.wordbook_id,
                 options: shuffle([w.word, ...distractors]) };
    });
    speedState = { qs, idx: 0, correct: 0, seconds: 0, timer: null };
    document.getElementById("speed-done").classList.add("hidden");
    document.getElementById("speed-options").classList.remove("hidden");
    renderSpeed();
    clearInterval(speedState.timer);
    speedState.timer = setInterval(() => { speedState.seconds++; document.getElementById("speed-time").textContent = speedState.seconds; }, 1000);
    showView("view-speed");
}
function speedPick(btn, choice) {
    const q = speedState.qs[speedState.idx];
    const ok = choice === q.answer;
    if (ok) speedState.correct++;
    document.querySelectorAll("#speed-options .speed-opt").forEach(b => {
        b.disabled = true;
        if (b.textContent === q.answer) b.classList.add("correct");
        else if (b === btn) b.classList.add("wrong");
    });
    setTimeout(() => {
        if (speedState.idx >= speedState.qs.length - 1) {
            clearInterval(speedState.timer);
            document.getElementById("speed-options").classList.add("hidden");
            document.getElementById("speed-result").textContent =
                _t("완료! 🎉 {n}문제 중 {c}개 정답 · {s}초", { n: speedState.qs.length, c: speedState.correct, s: speedState.seconds });
            document.getElementById("speed-done").classList.remove("hidden");
        } else { speedState.idx++; renderSpeed(); }
    }, 700);
}

// ============================================================
// 스펠링 (빈칸 채우기) — 받아쓰기 뷰 재사용, 힌트로 일부 글자 노출
// ============================================================
function startSpelling(words) {
    // 받아쓰기와 동일 뷰 사용하되, 힌트에 빈칸 스펠링 표시
    dictState = { words: shuffle([...words]), idx: 0, correct: 0, revealed: false, spelling: true };
    document.getElementById("dict-done").classList.add("hidden");
    document.querySelector("#view-dictation .fc-controls").classList.remove("hidden");
    renderDictation();
    // 힌트를 스펠링 빈칸으로 교체
    _renderSpellingHint();
    showView("view-dictation");
}
function _renderSpellingHint() {
    if (!dictState.spelling) return;
    const w = dictState.words[dictState.idx];
    const word = w.word || "";
    // 첫 글자와 마지막 글자만 노출, 나머지는 _
    const masked = word.split("").map((ch, i) => (i === 0 || i === word.length - 1 || ch === " ") ? ch : "_").join(" ");
    document.getElementById("dict-hint").textContent = _t("빈칸을 채우세요: {m}", { m: masked });
}

function renderRecent(recent) {
    const box = document.getElementById("recent-list");
    if (!recent || recent.length === 0) {
        box.innerHTML = `<div class="recent-empty">${_t("최근 응시한 시험이 없어요.")}</div>`;
        return;
    }
    box.innerHTML = recent.map(r => {
        const cls = r.score >= 80 ? "hi" : (r.score >= 50 ? "mid" : "lo");
        return `<div class="recent-item recent-clickable" onclick="viewAttempt(${r.id})" title="${_t("리포트 보기")}">
            <div style="min-width:0">
                <div class="ri-name">${esc(r.exam_name)}</div>
                <div class="ri-date">${fmtDate(r.created_at)} · ${r.correct}/${r.total}</div>
            </div>
            <span class="ri-score ${cls}">${r.score}%</span>
        </div>`;
    }).join("");
}

function switchTab(name) {
    // 사이드바 링크 하이라이트 + 개요 숨김 (탭으로 직접 진입하는 경우 대비)
    document.querySelectorAll(".side-link[data-nav]").forEach(l =>
        l.classList.toggle("active", l.dataset.nav === name));
    document.querySelector(".dash-stats")?.classList.add("hidden");
    ["wordbooks", "exams"].forEach(t =>
        document.getElementById("tab-" + t).classList.toggle("hidden", t !== name));
    if (name === "wordbooks") loadWordbooks();
    if (name === "exams") loadExams();
}


async function loadWordbooks() {
    const el = document.getElementById("wordbook-list");
    try {
        const { wordbooks } = await api("/api/wordbooks");
        if (!wordbooks.length) {
            el.innerHTML = `<div class="empty-state">${_t("아직 단어장이 없어요.<br>“＋ 새 단어장 만들기”로 시작해보세요!")}</div>`;
            return;
        }
        el.innerHTML = wordbooks.map(wb => `
            <div class="item-card" onclick="openWordbook(${wb.id})">
                <button class="card-del" title="${_t("삭제")}" onclick="event.stopPropagation(); deleteWordbookById(${wb.id}, ${esc(jsStr(wb.name))})"><span class="ico">${ICONS.trash}</span></button>
                <div class="ic-title">${esc(wb.name)}</div>
                <div class="ic-desc">${esc(wb.description || _t("설명 없음"))}</div>
                <div class="ic-meta">
                    <span class="lang-badge">${langLabel(wb.language)}</span>
                    <span class="badge">${_t("{n} 단어", { n: wb.word_count })}</span>
                    <span class="badge gray">${_t("시험지 {n}개", { n: wb.exam_count })}</span>
                </div>
            </div>`).join("");
    } catch (e) { el.innerHTML = `<div class="empty-state">${_t("불러오기 실패: ")}${esc(_t(e.message))}</div>`; }
}

async function loadExams() {
    const el = document.getElementById("exam-list");
    try {
        const { exams } = await api("/api/exams");
        if (!exams.length) {
            el.innerHTML = `<div class="empty-state">${_t("아직 시험지가 없어요.<br>단어장을 열고 시험지를 만들어보세요!")}</div>`;
            return;
        }
        el.innerHTML = exams.map(ex => `
            <div class="item-card" onclick="openExam(${ex.id})">
                <button class="card-del" title="${_t("삭제")}" onclick="event.stopPropagation(); deleteExamById(${ex.id}, ${esc(jsStr(ex.name))})"><span class="ico">${ICONS.trash}</span></button>
                <div class="ic-title">${esc(ex.name)}</div>
                <div class="ic-desc">${esc(ex.wordbook_name || _t("단어장 삭제됨"))}</div>
                <div class="ic-meta">
                    <span class="badge">${esc(_t(ex.format_label))}</span>
                    <span class="badge gray">${_t("{n}문항", { n: ex.question_count })}</span>
                    ${ex.attempt_count ? `<span class="badge green">${_t("최고 {n}%", { n: ex.best_score })}</span>` : ``}
                </div>
                <div class="ic-actions">
                    <button class="btn-mini" onclick="event.stopPropagation(); quickExamPdf(${ex.id})"><span class="ico">${ICONS.file}</span> PDF</button>
                    ${ex.attempt_count ? `<button class="btn-mini" onclick="event.stopPropagation(); openExamResults(${ex.id})"><span class="ico">${ICONS.chart}</span> ${_t("결과 ({n})", { n: ex.attempt_count })}</button>` : ``}
                </div>
            </div>`).join("");
    } catch (e) { el.innerHTML = `<div class="empty-state">${_t("불러오기 실패: ")}${esc(_t(e.message))}</div>`; }
}

// 시험지 카드에서 PDF 커스텀 모달 열기 (풀지 않아도)
async function quickExamPdf(id) {
    await openPdfModal(id);
}

// 시험지 이름 수정
async function editExamName(id, name) {
    const newName = await appPrompt(_t("새 이름을 입력하세요."), name, { title: _t("시험지 이름 수정"), placeholder: _t("시험지 이름") });
    if (newName === null) return;
    if (!newName) return toast(_t("이름을 입력해주세요."), "error");
    try {
        await api(`/api/exams/${id}`, { method: "PATCH", body: { name: newName } });
        if (takeState.exam && takeState.exam.id === id) {   // 시작 화면 제목도 즉시 갱신
            takeState.exam.name = newName;
            const tn = document.getElementById("take-name"); if (tn) tn.textContent = newName;
        }
        toast(_t("시험지 이름을 수정했습니다."), "success");
        loadExams();
    } catch (e) { toast(_t(e.message), "error"); }
}

// 단어장 상세 화면에서 수정
function editCurrentWordbook() {
    if (!currentWordbook) return;
    editWordbook(currentWordbook.id, currentWordbook.name, currentWordbook.description);
}

// 단어장 이름·설명 수정
async function editWordbook(id, name, desc) {
    const newName = await appPrompt(_t("단어장 이름"), name, { title: _t("단어장 수정"), placeholder: _t("단어장 이름") });
    if (newName === null) return;
    if (!newName) return toast(_t("이름을 입력해주세요."), "error");
    const newDesc = await appPrompt(_t("단어장 설명 (비워둬도 됩니다)"), desc || "", { title: _t("단어장 수정"), placeholder: _t("설명") });
    if (newDesc === null) return;
    try {
        await api(`/api/wordbooks/${id}`, { method: "PATCH", body: { name: newName, description: newDesc } });
        toast(_t("단어장을 수정했습니다."), "success");
        loadWordbooks();
        // 상세 화면이 열려 있으면 즉시 갱신
        if (!document.getElementById("view-wordbook").classList.contains("hidden") && currentWordbook && currentWordbook.id === id) {
            openWordbook(id);
        }
    } catch (e) { toast(_t(e.message), "error"); }
}

// 시험지 카드에서 지난 결과 바로 보기 (가장 최근 응시 리포트)
async function openExamResults(id) {
    try {
        const { exam } = await api(`/api/exams/${id}`);
        takeState = { exam, answers: {}, timer: null, elapsed: 0, limit: 0 };
        const { attempts } = await api(`/api/exams/${id}/attempts`);
        if (!attempts.length) return toastErr(_t("아직 응시 기록이 없어요."));
        await viewAttempt(attempts[0].id);
    } catch (e) { toastErr(_t(e.message)); }
}

// ============================================================
// 반 · 교사 모드
// ============================================================


// ============================================================
// 알림
// ============================================================

// ============================================================
// 업로드 & 추출
// ============================================================
function startUpload() {
    if (bgJobs.extract && bgJobs.extract.status !== "error") {   // 만드는 중이거나 아직 저장 안 한 결과가 있으면 지우지 않고 그 화면을 보여 준다
        toast(bgJobs.extract.status === "running" ? _t("만들고 있는 단어장이 있어요. 끝나면 이어서 저장하세요.") : _t("아직 저장하지 않은 단어장이 있어요."), "info");
        showView("view-upload");
        return;
    }
    bgClear("extract");   // 실패한 작업이 남아 있으면 지우고 새로 시작
    uploadState = { filename: "", file: null, pages: 0, words: [], language: "en" };
    resetUpload();
    const en = document.querySelector('input[name="wbLang"][value="en"]');
    if (en) en.checked = true;
    // 뜻 언어 기본값 = 화면 언어 (한국어 → ko, English → en(영영풀이), 中文 → zh)
    const ml = document.querySelector(`input[name="wbMeaningLang"][value="${defaultMeaningLang()}"]`);
    if (ml) ml.checked = true;
    showView("view-upload");
}

// ---- 단어장 만들기 위저드: 1 파일 → 2 단어 언어 → 3 뜻 언어(누르면 추출 시작) ----
function upStep(n) {
    document.querySelectorAll("#up-steps li").forEach(li => {
        const s = +li.dataset.s;
        li.classList.toggle("on", s === n);
        li.classList.toggle("done", s < n);
    });
    document.getElementById("up-s2")?.classList.toggle("hidden", n !== 2);
    document.getElementById("up-s3")?.classList.toggle("hidden", n !== 3);
}
function upPickLang() { upStep(3); }
function upPickMeaning() { startExtract(); }

function resetUpload() {
    if (bgJobs.extract?.status === "running") return toastErr(_t("단어장을 만드는 중이에요. 끝난 뒤에 다른 파일을 고를 수 있어요."));
    bgClear("extract");   // 저장 안 한 결과를 버리고 새로 시작
    document.getElementById("file-input").value = "";
    document.getElementById("upload-drop").classList.remove("hidden");
    document.getElementById("upload-info").classList.add("hidden");
    document.getElementById("extract-progress").classList.add("hidden");
    document.getElementById("extract-result").classList.add("hidden");
    upStep(1);
    uploadState.filename = "";
    uploadState.file = null;
}

function setupUploadArea() {
    const drop = document.getElementById("upload-drop");
    const input = document.getElementById("file-input");
    drop.addEventListener("click", () => input.click());
    input.addEventListener("change", () => handleFile(input.files[0]));
    ["dragover", "dragenter"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("drag"); }));
    ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("drag"); }));
    drop.addEventListener("drop", e => { if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });
}

async function handleFile(file) {
    if (!file) return;
    const isPdf = file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) return toastErr(_t("PDF 파일만 올릴 수 있어요."));
    try {
        // 파일은 서버로 안 보내고 브라우저 안에서만 읽는다 (쪽 수 확인 → 글자 읽기 → AI 단어 정리)
        const pages = await window.OnDevice.getPageCount(file);
        uploadState.file = file;
        uploadState.filename = file.name;
        uploadState.pages = pages;
        document.getElementById("up-filename").textContent = file.name;
        document.getElementById("up-pages").textContent = _t("({n}페이지)", { n: pages });
        document.getElementById("page-range-row").classList.remove("hidden");
        document.getElementById("end-page").value = pages || 1;
        document.getElementById("end-page").max = pages || 1;
        document.getElementById("upload-drop").classList.add("hidden");
        document.getElementById("upload-info").classList.remove("hidden");
        upStep(2);
    } catch (e) { toastErr(_t("파일을 읽지 못했어요: ") + _t(e.message)); }
}

function selectAllPages() {
    document.getElementById("start-page").value = 1;
    document.getElementById("end-page").value = uploadState.pages || 1;
}

let extractCtl = null; // 단어장 만들기 취소용. 도는 동안만 있다

// 진행 화면 · 아래 막대의 '취소' 버튼
async function cancelExtract() {
    if (!extractCtl) return;
    if (!(await appConfirm(_t("지금까지 정리한 단어도 사라져요."), { title: _t("단어장 만들기를 취소할까요?"), okText: _t("취소하기"), cancelText: _t("계속 만들기") }))) return;
    extractCtl?.abort();
}

async function startExtract() {
    const start = parseInt(document.getElementById("start-page").value) || 1;
    const end = parseInt(document.getElementById("end-page").value) || 1;
    uploadState.language = document.querySelector('input[name="wbLang"]:checked')?.value || "en";
    uploadState.meaning_lang = document.querySelector('input[name="wbMeaningLang"]:checked')?.value || "ko";
    if (!await ensureOnDeviceAI(_t("단어 추출"))) return; // 글자 읽기는 AI 없이 되지만 단어 정리는 AI 가 필요
    document.getElementById("upload-info").classList.add("hidden");
    const prog = showProgress("extract");
    bgStart("extract", uploadState.filename);
    window.OnDevice.warmUp(); // 글자를 읽는 동안 AI 모델도 미리 올려 둔다 (기다리지 않음)
    extractCtl = new AbortController();
    try {
        // 진행바/로그는 핵심 로직이 report(퍼센트, 메시지, 로그줄) 로 알려준다. 아래 막대에도 같은 값을 보낸다
        const words = await window.OnDevice.extractWordsFromFile(uploadState.file,
            { startPage: start, endPage: end, language: uploadState.language, meaningLang: uploadState.meaning_lang, signal: extractCtl.signal },
            (pct, msg, line) => { if (pct != null) prog.set(pct, msg); if (line) prog.log(line); bgUpdate("extract", pct, msg); });
        if (!words || !words.length) throw new Error(_t("추출된 단어가 없습니다."));
        uploadState.words = words;
        renderExtractResult(words);
        bgFinish("extract", "done", _t("단어 {n}개", { n: words.length }));
    } catch (e) {
        if (e.name === "AbortError") {   // 사용자가 취소: 실패가 아니니 막대에서 바로 지우고 3단계로 돌아간다
            delete bgJobs.extract;
            bgRender();
            toast(_t("단어장 만들기를 취소했어요."), "info");
            document.getElementById("extract-progress").classList.add("hidden");
            document.getElementById("upload-info").classList.remove("hidden");
            upStep(3);
            return;
        }
        prog.log("🚨 " + _t(e.message));
        bgFinish("extract", "error", e.message);
        if (bgOnView("extract")) { toastErr(_t("추출 실패: ") + _t(e.message)); bgClear("extract"); } // 다른 화면에 있으면 bgFinish 가 알리고 막대에 남긴다
        document.getElementById("extract-progress").classList.add("hidden");
        document.getElementById("upload-info").classList.remove("hidden");
        upStep(3);
    } finally {
        extractCtl = null;
    }
}

function renderExtractResult(words) {
    document.getElementById("extract-progress").classList.add("hidden");
    document.getElementById("extract-result").classList.remove("hidden");
    document.getElementById("er-count").textContent = words.length;
    const nameEl = document.getElementById("wb-name");
    if (nameEl && !nameEl.value.trim()) nameEl.value = (uploadState.filename || "").replace(/\.pdf$/i, "");
    document.getElementById("er-total").textContent = words.length;
    // 각 단어를 체크박스 카드로 표시 (기본 전체 선택). 체크 해제 시 저장에서 제외.
    document.getElementById("er-preview").innerHTML = words.map((w, i) => {
        const reading = w.reading ? `<span class="w-reading">${esc(w.reading)}</span>` : "";
        return `<label class="wc-item">
            <input type="checkbox" class="wc-check" checked data-i="${i}" onchange="updateErSelected()">
            <span class="wc-body">
                <span class="wc-word"><b>${esc(w.word)}</b>${reading}<span class="w-page">P.${w.page || "?"}</span></span>
                <span class="wc-mean">${esc(w.meaning || "")}</span>
            </span>
        </label>`;
    }).join("");
    updateErSelected();
}

function updateErSelected() {
    const checks = document.querySelectorAll("#er-preview .wc-check");
    let n = 0;
    checks.forEach(c => { if (c.checked) n++; c.closest(".wc-item").classList.toggle("excluded", !c.checked); });
    document.getElementById("er-selected").textContent = n;
}

function erSelectAll(state) {
    document.querySelectorAll("#er-preview .wc-check").forEach(c => c.checked = state);
    updateErSelected();
}

async function saveWordbook() {
    const name = document.getElementById("wb-name").value.trim();
    const desc = document.getElementById("wb-desc").value.trim();
    if (!name) return toastErr(_t("단어장 이름을 입력하세요."));
    // 체크된 단어만 저장 (해제한 단어 제외)
    const keepIdx = new Set();
    document.querySelectorAll("#er-preview .wc-check").forEach(c => { if (c.checked) keepIdx.add(+c.dataset.i); });
    const words = uploadState.words.filter((_, i) => keepIdx.has(i));
    if (!words.length) return toastErr(_t("저장할 단어를 1개 이상 선택하세요."));
    try {
        await api("/api/wordbooks", { method: "POST", body: {
            name, description: desc, source_name: uploadState.filename,
            words, language: uploadState.language, meaning_lang: uploadState.meaning_lang || "ko" } });
        document.getElementById("wb-name").value = "";
        document.getElementById("wb-desc").value = "";
        bgClear("extract");
        toast(_t("단어장이 저장되었어요!"), "success");
        navTo("wordbooks");
    } catch (e) { toastErr(_t("저장 실패: ") + _t(e.message)); }
}

// ============================================================
// 단어장 상세 & 시험지 생성
// ============================================================
async function openWordbook(id) {
    try {
        const { wordbook, words } = await api(`/api/wordbooks/${id}`);
        currentWordbook = { ...wordbook, words };
        document.getElementById("wbd-name").innerHTML =
            `${esc(wordbook.name)} <span class="lang-badge">${langLabel(wordbook.language)}</span>`;
        document.getElementById("wbd-desc").textContent = wordbook.description || "";
        document.getElementById("wbd-words").innerHTML = wordTable(words);
        document.getElementById("wbd-source-btn").classList.toggle("hidden", !wordbook.has_source);
        showView("view-wordbook");
    } catch (e) { toastErr(_t("불러오기 실패: ") + _t(e.message)); }
}

// 단어 목록 → 깔끔한 표
function wordTable(words) {
    const hasReading = words.some(w => w.reading && w.reading.trim());
    const rows = words.map(w => `
        <tr>
            <td class="wt-num">${w.seq}</td>
            <td class="wt-word">${esc(w.word)}</td>
            ${hasReading ? `<td class="wt-reading">${esc(w.reading || "")}</td>` : ""}
            <td class="wt-mean">${esc(w.meaning || "")}</td>
            <td class="wt-page">P.${w.page || "?"}</td>
        </tr>`).join("");
    return `<table class="word-table-el">
        <thead><tr><th>#</th><th>${_t("단어")}</th>${hasReading ? `<th>${_t("발음")}</th>` : ""}<th>${_t("뜻")}</th><th>${_t("페이지")}</th></tr></thead>
        <tbody>${rows}</tbody></table>`;
}

async function downloadWbSource() {
    if (!currentWordbook) return;
    await downloadPdf(`/api/wordbooks/${currentWordbook.id}/source`, `${currentWordbook.name}_${_t("원본")}`);
}

// 단어장 삭제 확인 문구 (함께 삭제될 시험지 개수 안내)
async function confirmDeleteWordbook(id, name) {
    let examMsg = _t("이 단어장으로 만든 시험지도 함께 삭제됩니다.");
    try {
        const { exam_count } = await api(`/api/wordbooks/${id}/exam-count`);
        examMsg = exam_count > 0
            ? _t("⚠️ 이 단어장으로 만든 시험지 {n}개와 그 응시 기록도 함께 삭제됩니다.", { n: exam_count })
            : _t("이 단어장으로 만든 시험지는 없습니다.");
    } catch (e) {}
    return showConfirm(_t("단어장 삭제"), _t("'{name}' 단어장을 삭제할까요?", { name }) + `\n\n${examMsg}`, { okText: _t("삭제"), danger: true });
}

async function deleteWordbook() {
    if (!currentWordbook) return;
    if (!await confirmDeleteWordbook(currentWordbook.id, currentWordbook.name)) return;
    try {
        const r = await api(`/api/wordbooks/${currentWordbook.id}`, { method: "DELETE" });
        toast(r.deleted_exams ? _t("단어장과 시험지 {n}개를 삭제했어요.", { n: r.deleted_exams }) : _t("단어장을 삭제했어요."), "success");
        navTo("wordbooks");
    } catch (e) { toastErr(_t("삭제 실패: ") + _t(e.message)); }
}

// 대시보드 카드에서 바로 삭제
async function deleteWordbookById(id, name) {
    if (!await confirmDeleteWordbook(id, name)) return;
    try {
        const r = await api(`/api/wordbooks/${id}`, { method: "DELETE" });
        toast(r.deleted_exams ? _t("단어장과 시험지 {n}개를 삭제했어요.", { n: r.deleted_exams }) : _t("단어장을 삭제했어요."), "success");
        loadStats(); loadWordbooks(); loadExams();
    } catch (e) { toastErr(_t("삭제 실패: ") + _t(e.message)); }
}

async function deleteExamById(id, name) {
    if (!await showConfirm(_t("시험지 삭제"), _t("'{name}' 시험지를 삭제할까요?\n응시 기록도 함께 삭제됩니다.", { name }), { okText: _t("삭제"), danger: true })) return;
    try {
        await api(`/api/exams/${id}`, { method: "DELETE" });
        loadStats(); loadExams();
    } catch (e) { toastErr(_t("삭제 실패: ") + _t(e.message)); }
}

// ============================================================
// 시험지 만들기 (단어장 여러 개 선택)
// ============================================================
let ecState = { wordbooks: [], selected: new Set() };

async function startExamCreate() {
    if (bgJobs.gen && bgJobs.gen.status !== "error") {   // 만드는 중이거나 아직 저장 안 한 시험지가 있으면 지우지 않고 그 화면을 보여 준다
        toast(bgJobs.gen.status === "running" ? _t("만들고 있는 시험지가 있어요. 끝나면 이어서 저장하세요.") : _t("아직 저장하지 않은 시험지가 있어요."), "info");
        showView("view-exam-create");
        return;
    }
    bgClear("gen");   // 실패한 작업이 남아 있으면 지우고 새로 시작
    try {
        const { wordbooks } = await api("/api/wordbooks");
        if (!wordbooks.length) return toastErr(_t("먼저 단어장을 만들어주세요."));
        ecState = { wordbooks, selected: new Set(), multi: false };
        genState = { questions: [], format: "word_to_meaning" };
        ecSyncMulti();
        document.getElementById("ec-wizard").classList.remove("hidden");
        document.getElementById("ec-range-note").textContent = _t("범위: 전체 단어");
        ecStep(1);
        renderEcWordbooks();
        // 형식/문항수/뜻언어 초기화
        document.querySelectorAll("#view-exam-create .format-card").forEach((c, i) => c.classList.toggle("selected", i === 0));
        document.getElementById("q-count").value = 10;
        // '뜻 표기'는 단어장 뜻(ko) / 영영풀이(en) 중 고르기. 영어 화면이면 영영풀이부터
        document.querySelector(`input[name="meaningLang"][value="${I18N.lang === "en" ? "en" : "ko"}"]`).checked = true;
        document.getElementById("gen-progress").classList.add("hidden");
        document.getElementById("gen-result").classList.add("hidden");
        document.getElementById("exam-name").value = "";
        updateEcCount();
        showView("view-exam-create");
    } catch (e) { toastErr(_t(e.message)); }
}

function renderEcWordbooks() {
    document.getElementById("ec-wordbooks").innerHTML = ecState.wordbooks.map(wb => `
        <div class="ec-wb ${ecState.selected.has(wb.id) ? "sel" : ""}" data-id="${wb.id}" onclick="ecPickWb(${wb.id})"
             data-tip="${esc(wb.description || _t("설명 없음"))} · ${_t("시험지 {n}개", { n: wb.exam_count || 0 })}">
            <span class="ec-wb-check"></span>
            <span class="ec-wb-body">
                <b>${esc(wb.name)}</b>
                <span class="ec-wb-meta">${langLabel(wb.language)} · ${_t("{n}단어", { n: wb.word_count })}</span>
            </span>
        </div>`).join("");
}

// 한 개 누르면 바로 다음 단계, '여러 개 합치기'를 켰을 때만 체크 방식
function ecPickWb(id) {
    if (ecState.multi) {
        toggleEcWb(id, !ecState.selected.has(id));
        return;
    }
    ecState.selected = new Set([id]);
    ecState.selectedWords = null;
    document.getElementById("ec-range-note").textContent = _t("범위: 전체 단어");
    updateEcCount();
    ecStep(2);
}
function ecToggleMulti() {
    ecState.multi = !ecState.multi;
    if (!ecState.multi) { ecState.selected = new Set(); ecState.selectedWords = null; }
    renderEcWordbooks();
    ecSyncMulti();
    updateEcCount();
}
function ecSyncMulti() {
    const m = !!ecState.multi;
    document.getElementById("ec-wordbooks").classList.toggle("multi", m);
    document.getElementById("ec-multi-btn").textContent = m ? _t("× 한 개만 고르기") : _t("＋ 여러 개 합치기");
    document.getElementById("ec-sel-info").classList.toggle("hidden", !m);
    document.getElementById("ec-next").classList.toggle("hidden", !m);
}
function ecStep(n) {
    if (n > 1 && !ecState.selected.size) return toastErr(_t("단어장을 먼저 골라주세요."));
    document.querySelectorAll("#ec-steps li").forEach(li => {
        const s = +li.dataset.s;
        li.classList.toggle("on", s === n);
        li.classList.toggle("done", s < n);
    });
    [1, 2, 3].forEach(i => document.getElementById("ec-p" + i).classList.toggle("hidden", i !== n));
    // 난이도 카드 · '빈칸 1개 = 1문항' 안내는 TOEFL 만, 문제 형식(빈칸 · 밑줄) 카드는 SAT 만
    ["ec-difficulty", "ec-count-note"].forEach(id => document.getElementById(id).classList.toggle("hidden", genState.format !== "toefl"));
    document.getElementById("ec-sat-mode").classList.toggle("hidden", genState.format !== "sat");
    if (n === 2) ecShowFmt();
    if (n === 3) ecSyncCountChips();
}
function ecPickFormat(el) {
    selectFormat(el);
    ecStep(3);
}
// 형식 카드에 마우스를 올리면 아래 설명칸에 예시를 보여준다 (겹치지 않게 카드 밖에 표시)
function ecShowFmt(el) {
    el = el || document.querySelector("#view-exam-create .format-card.selected");
    const box = document.getElementById("fmt-detail");
    if (!el || !box) return;
    box.innerHTML = `<b>${el.querySelector("b").textContent}</b>` + (el.querySelector(".fc-tip")?.innerHTML || "");
}
// 문항 수: 고르면 표시만 하고, '만들기' 버튼을 눌러야 생성 시작
function ecPickCount(btn, n) {
    if (btn?.classList.contains("off")) return toastErr(btn.dataset.tip);   // 터치 기기는 호버 안내가 안 보여서
    const max = ecWordCount();
    document.querySelectorAll("#ec-p3 .count-chip").forEach(c => c.classList.toggle("selected", c === btn));
    if (n) document.getElementById("q-count").value = n;
    const v = parseInt(document.getElementById("q-count").value) || 0;
    document.getElementById("ec-go-label").textContent =
        v > max ? _t("최대 {n}문제까지 만들 수 있어요", { n: max }) : v > 0 ? _t("{n}문제로 시험지 만들기", { n: v }) : _t("시험지 만들기");
}
// 문항 수는 고른 단어 수까지만 (같은 단어를 두 번 내지 않는다). 넘는 칩은 흐리게 · 못 고르게 · 호버하면 이유
function ecSyncCountChips() {
    const max = ecWordCount();
    const input = document.getElementById("q-count");
    input.max = Math.max(1, max);
    document.querySelectorAll("#ec-p3 .count-chip").forEach(chip => {
        const n = +chip.dataset.n, off = n > max;
        if (chip.dataset.tipBase == null) chip.dataset.tipBase = chip.dataset.tip || "";   // 이미 translateDom 이 번역한 글
        chip.classList.toggle("off", off);
        chip.setAttribute("aria-disabled", String(off));
        chip.dataset.tip = off ? _t("고른 단어가 {max}개라 {n}문제는 만들 수 없어요. 단어 수({max}개)까지만 낼 수 있어요.", { max, n }) : chip.dataset.tipBase;
    });
    if ((parseInt(input.value) || 0) > max && max > 0) input.value = max;   // 지금 값이 넘치면 단어 수로 맞춘다
    ecPickCount(document.querySelector(`#ec-p3 .count-chip[data-n="${parseInt(input.value)}"]:not(.off)`));
}
function ecWordCount() {
    // 범위가 설정돼 있으면 그 선택 개수, 아니면 고른 단어장의 전체 단어 수
    if (ecState.selectedWords && ecState.selectedWords.length) return ecState.selectedWords.length;
    return ecState.wordbooks.filter(w => ecState.selected.has(w.id)).reduce((s, w) => s + (w.word_count || 0), 0);
}
// 문항 수를 누르면 곧바로 생성 시작. 실패/취소되면 마법사로 되돌아온다.
async function ecGo() {
    const want = parseInt(document.getElementById("q-count").value);
    if (!(want > 0)) return toastErr(_t("문항 수를 입력하세요."));
    if (want > ecWordCount()) return toastErr(_t("고른 단어가 {max}개라 {n}문제는 만들 수 없어요. 단어 수까지만 입력해 주세요.", { max: ecWordCount(), n: want }));
    const wizard = document.getElementById("ec-wizard");
    wizard.classList.add("hidden");
    await startGenerate();
    const ok = !document.getElementById("gen-result").classList.contains("hidden");
    const busy = !document.getElementById("gen-progress").classList.contains("hidden");
    if (ok) {
        const nameEl = document.getElementById("exam-name");
        if (!nameEl.value.trim()) {
            const wbNames = ecState.wordbooks.filter(w => ecState.selected.has(w.id)).map(w => w.name);
            const fmt = document.querySelector("#view-exam-create .format-card.selected b")?.textContent || "";
            nameEl.value = `${wbNames[0] || _t("시험지")}${wbNames.length > 1 ? _t(" 외 {n}", { n: wbNames.length - 1 }) : ""} · ${fmt}`;
        }
    } else if (!busy) {
        wizard.classList.remove("hidden");
    }
}

function toggleEcWb(id, checked) {
    if (checked) ecState.selected.add(id); else ecState.selected.delete(id);
    document.querySelector(`.ec-wb[data-id="${id}"]`)?.classList.toggle("sel", checked);
    // 단어장 구성이 바뀌면 이전 범위 설정은 무효 → 전체로 리셋
    ecState.selectedWords = null;
    const note = document.getElementById("ec-range-note");
    if (note) note.textContent = _t("범위: 전체 단어");
    updateEcCount();
}

// ============================================================
// 시험 범위 설정 (선택 단어장의 단어를 미리보고 범위/제외 지정)
// ============================================================
async function openRangeModal() {
    const chosen = ecState.wordbooks.filter(w => ecState.selected.has(w.id));
    if (!chosen.length) return toastErr(_t("먼저 단어장을 선택하세요."));
    let words = [];
    try {
        for (const wb of chosen) {
            const { words: ws } = await api(`/api/wordbooks/${wb.id}`);
            words = words.concat(ws);
        }
    } catch (e) { return toastErr(_t("단어를 불러오지 못했어요: ") + _t(e.message)); }
    if (!words.length) return toastErr(_t("선택한 단어장에 단어가 없습니다."));
    ecState.rangeWords = words;
    // 이전 선택이 있으면 복원(단어 기준), 없으면 전체 선택
    if (ecState.selectedWords && ecState.selectedWords.length) {
        const keys = new Set(ecState.selectedWords.map(w => w.word + "|" + (w.meaning || "")));
        ecState.rangeSel = new Set();
        words.forEach((w, i) => { if (keys.has(w.word + "|" + (w.meaning || ""))) ecState.rangeSel.add(i); });
    } else {
        ecState.rangeSel = new Set(words.map((_, i) => i));
    }
    document.getElementById("range-from").value = "";
    document.getElementById("range-to").value = "";
    document.getElementById("range-exclude-input").value = "";
    document.getElementById("range-total").textContent = words.length;
    renderRangeWords();
    document.getElementById("range-modal").classList.remove("hidden");
}

function renderRangeWords() {
    const box = document.getElementById("range-words");
    box.innerHTML = ecState.rangeWords.map((w, i) => {
        const sel = ecState.rangeSel.has(i);
        return `<label class="range-word ${sel ? "sel" : ""}" data-i="${i}">
            <input type="checkbox" ${sel ? "checked" : ""} onchange="toggleRangeWord(${i}, this.checked)">
            <span class="rw-num">${i + 1}</span>
            <span class="rw-word">${esc(w.word || "")}</span>
            <span class="rw-meaning muted">${esc(w.meaning || w.definition || "")}</span>
        </label>`;
    }).join("");
    updateRangeCount();
}

function toggleRangeWord(i, checked) {
    if (checked) ecState.rangeSel.add(i); else ecState.rangeSel.delete(i);
    document.querySelector(`.range-word[data-i="${i}"]`)?.classList.toggle("sel", checked);
    updateRangeCount();
}

// 범위 입력 → 그 범위만 정확히 선택 (나머지는 해제)
function applyRange() {
    const total = ecState.rangeWords.length;
    let from = parseInt(document.getElementById("range-from").value);
    let to = parseInt(document.getElementById("range-to").value);
    if (isNaN(from)) from = 1;
    if (isNaN(to)) to = total;
    from = Math.max(1, Math.min(from, total));
    to = Math.max(1, Math.min(to, total));
    if (from > to) { const t = from; from = to; to = t; }
    ecState.rangeSel = new Set();
    for (let i = from - 1; i <= to - 1; i++) ecState.rangeSel.add(i);
    renderRangeWords();
}

function selectAllRange(on) {
    ecState.rangeSel = on ? new Set(ecState.rangeWords.map((_, i) => i)) : new Set();
    renderRangeWords();
}

// "5, 12, 20-22" 같은 입력을 파싱해 해당 번호를 선택 해제
function applyExclude() {
    const raw = document.getElementById("range-exclude-input").value.trim();
    if (!raw) return;
    const total = ecState.rangeWords.length;
    raw.split(",").forEach(part => {
        part = part.trim();
        const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
        if (m) {
            let a = parseInt(m[1]), b = parseInt(m[2]);
            if (a > b) { const t = a; a = b; b = t; }
            for (let n = a; n <= b; n++) if (n >= 1 && n <= total) ecState.rangeSel.delete(n - 1);
        } else {
            const n = parseInt(part);
            if (!isNaN(n) && n >= 1 && n <= total) ecState.rangeSel.delete(n - 1);
        }
    });
    renderRangeWords();
}

function updateRangeCount() {
    document.getElementById("range-sel-count").textContent = ecState.rangeSel.size;
}

function closeRangeModal(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById("range-modal").classList.add("hidden");
}

function confirmRange() {
    if (!ecState.rangeSel.size) return toastErr(_t("최소 한 단어는 선택해야 해요."));
    ecState.selectedWords = [...ecState.rangeSel].sort((a, b) => a - b).map(i => ecState.rangeWords[i]);
    const total = ecState.rangeWords.length;
    const n = ecState.selectedWords.length;
    document.getElementById("ec-range-note").textContent =
        n === total ? _t("범위: 전체 단어") : _t("범위: {n}개 선택됨", { n });
    document.getElementById("ec-word-count").textContent = n; // 바깥 '선택된 단어' 수도 갱신
    ecSyncCountChips();                                         // 단어 수가 바뀌면 고를 수 있는 문항 수도 바뀐다
    document.getElementById("range-modal").classList.add("hidden");
    toast(_t("{n}개 단어로 범위를 설정했어요.", { n }), "success");
}

function updateEcCount() {
    const chosen = ecState.wordbooks.filter(w => ecState.selected.has(w.id));
    document.getElementById("ec-word-count").textContent = ecWordCount();
    ecSyncCountChips();
    const langs = new Set(chosen.map(w => w.language));
    document.getElementById("ec-wb-note").textContent =
        chosen.length ? _t("· 단어장 {n}개", { n: chosen.length }) + (langs.size > 1 ? _t(" (언어 혼합)") : "") : "";
}

function selectFormat(el) {
    el.closest(".format-grid").querySelectorAll(".format-card").forEach(c => c.classList.remove("selected"));
    el.classList.add("selected");
    genState.format = el.dataset.fmt;
}

async function startGenerate() {
    const chosen = ecState.wordbooks.filter(w => ecState.selected.has(w.id));
    if (!chosen.length) return toastErr(_t("단어장을 하나 이상 선택하세요."));
    // 범위 설정이 있으면 그 단어만, 없으면 선택 단어장의 전체 단어
    let allWords = [];
    let language = chosen[0].language || "en";
    if (ecState.selectedWords && ecState.selectedWords.length) {
        allWords = ecState.selectedWords;
    } else {
        try {
            for (const wb of chosen) {
                const { words } = await api(`/api/wordbooks/${wb.id}`);
                allWords = allWords.concat(words);
            }
        } catch (e) { return toastErr(_t("단어를 불러오지 못했어요: ") + _t(e.message)); }
    }
    if (!allWords.length) return toastErr(_t("선택한 단어장에 단어가 없습니다."));

    const meaningLang = document.querySelector('input[name="meaningLang"]:checked')?.value || "ko";
    const explainLang = document.getElementById("ec-explain-lang")?.value || null;
    const difficulty = document.querySelector('input[name="difficulty"]:checked')?.value || "normal";
    const satMode = document.querySelector('input[name="satMode"]:checked')?.value || "mix";
    const count =Math.min(parseInt(document.getElementById("q-count").value) || 10, allWords.length);
    const payloadWords = allWords.map(w => ({
        word: w.word, reading: w.reading, meaning: w.meaning, definition: w.definition, example: w.example, page: w.page }));
    // 저장 시 연결할 단어장(첫 번째 선택)
    ecState.primaryWb = chosen[0].id;
    if (bgJobs.gen?.status === "running") return toastErr(_t("시험지를 만드는 중이에요. 끝난 뒤에 다시 만들 수 있어요."));
    if (!await ensureOnDeviceAI(_t("문제 생성"))) return;
    document.getElementById("gen-result").classList.add("hidden");
    const prog = showProgress("gen");
    const fmtName = document.querySelector(`#view-exam-create .format-card[data-fmt="${genState.format}"] b`)?.textContent || genState.format;
    bgStart("gen", `${fmtName} · ${_t("{n}문항", { n: count })}`);
    const report = (pct, msg, line) => { if (pct != null) prog.set(pct, msg); if (line) prog.log(line); bgUpdate("gen", pct, msg); };
    try {
        // TOEFL · SAT 는 AI 가 문제를 쓴다. 이번 접속에서 처음이면 모델부터 올린다 (수십 초)
        if (["toefl", "sat"].includes(genState.format) && !window.OnDevice.isEngineLoaded()) {
            report(0, _t("AI 모델을 메모리에 올리는 중… (이번 접속에서 처음 한 번, 수십 초)"), _t("🧠 AI 모델을 그래픽 메모리에 올려요 (이번 접속에서 처음 한 번만)"));
            await window.OnDevice.warmUp();
        }
        const questions = await window.OnDevice.generateQuiz(payloadWords, genState.format, count,
            { language, meaningLang, explainLang: explainLang || I18N.lang, difficulty, satMode }, report);   // 해설은 화면 언어로
        if (!questions || !questions.length) throw new Error(_t("문제 생성에 실패했습니다."));
        genState.questions = questions;
        document.getElementById("gen-progress").classList.add("hidden");
        document.getElementById("gen-result").classList.remove("hidden");
        document.getElementById("gr-count").textContent = questions.length;
        bgFinish("gen", "done", _t("{n}문항", { n: questions.length }));
    } catch (e) {
        prog.log("🚨 " + _t(e.message));
        document.getElementById("gen-progress").classList.add("hidden");
        bgFinish("gen", "error", e.message);
        if (bgOnView("gen")) { toastErr(_t("생성 실패: ") + _t(e.message)); bgClear("gen"); } // 다른 화면에 있으면 bgFinish 가 알리고 막대에 남긴다
    }
}

async function saveExam() {
    const name = document.getElementById("exam-name").value.trim();
    if (!name) return toastErr(_t("시험지 이름을 입력하세요."));
    if (!genState.questions.length) return toastErr(_t("먼저 시험지를 생성하세요."));
    try {
        await api("/api/exams", { method: "POST", body: {
            name, format: genState.format, questions: genState.questions, wordbook_id: ecState.primaryWb || null } });
        document.getElementById("exam-name").value = "";
        bgClear("gen");
        toast(_t("시험지가 저장되었어요!"), "success");
        navTo("exams");
    } catch (e) { toastErr(_t("저장 실패: ") + _t(e.message)); }
}

// ============================================================
// 시험 응시
// ============================================================
async function openExam(id) {
    try {
        const { exam } = await api(`/api/exams/${id}`);
        takeState = { exam, answers: {}, timer: null, elapsed: 0, limit: 0 };
        document.getElementById("take-name").textContent = exam.name;
        document.getElementById("take-format").textContent = `${_t(exam.format_label)} · ${_t("{n}문항", { n: exam.question_count })}`;
        document.getElementById("take-setup").classList.remove("hidden");
        document.getElementById("take-questions").classList.add("hidden");
        document.getElementById("grade-progress").classList.add("hidden");
        document.getElementById("timer").classList.add("hidden");
        loadTakeHistory(id);
        showView("view-take");
    } catch (e) { toastErr(_t("불러오기 실패: ") + _t(e.message)); }
}

// 시험 시작 화면의 지난 응시 기록 (클릭 시 결과 바로 보기)
async function loadTakeHistory(examId) {
    const el = document.getElementById("take-history");
    el.innerHTML = "";
    try {
        const { attempts } = await api(`/api/exams/${examId}/attempts`);
        if (!attempts.length) return;
        el.innerHTML = `<h3><span class="ico">${ICONS.clock}</span> ${_t("지난 응시 기록")} <span class="hint-text">${_t("(클릭하면 틀린 문제까지 바로 확인)")}</span></h3>` +
            attempts.map(a => {
                const cls = a.score >= 80 ? "hi" : (a.score >= 50 ? "mid" : "lo");
                return `<div class="hist-row" onclick="viewAttempt(${a.id})" style="cursor:pointer">
                    <span>${fmtDate(a.created_at)}</span>
                    <span><span class="ri-score ${cls}">${a.score}%</span> · ${a.correct}/${a.total} · ${fmtTime(a.time_taken)}</span>
                </div>`;
            }).join("");
    } catch (e) {}
}

// 시험 시작 화면에서 시험지 PDF 다운로드 (풀지 않아도)
async function downloadSetupPdf() {
    if (!takeState.exam) return;
    await openPdfModal(takeState.exam.id);
}

function beginExam() {
    const mode = document.querySelector('input[name="timeMode"]:checked').value;
    takeState.limit = mode === "limit" ? (parseInt(document.getElementById("time-min").value) || 10) * 60 : 0;
    takeState.answers = {};
    takeState.elapsed = 0;
    renderQuestions();
    document.getElementById("take-qtotal").textContent = takeState.exam.questions.length;
    updateTakeProgress();
    document.getElementById("take-setup").classList.add("hidden");
    document.getElementById("take-questions").classList.remove("hidden");
    document.getElementById("timer").classList.remove("hidden");
    document.getElementById("timer-lbl").textContent = takeState.limit ? _t("⏱ 남은 시간") : _t("⏱ 경과 시간");
    applyTakeZoom();
    startTimer();
}

function renderQuestions() {
    // 좌측 답안지: 문제 번호 그리드
    const grid = document.getElementById("take-grid");
    grid.innerHTML = takeState.exam.questions.map((q, i) =>
        `<button type="button" class="tg-cell" id="tg-${i}" onclick="gotoQuestion(${i})">${i + 1}</button>`).join("");
    takeState.current = 0;
    renderCurrent();
}

// 중앙: 현재 문제 하나만 렌더 (저장된 답 복원 + 그리드 하이라이트)
function renderCurrent() {
    const i = takeState.current;
    const q = takeState.exam.questions[i];
    const saved = takeState.answers[i];
    const box = document.getElementById("questions-box");
    if (q.passage) {
        box.innerHTML = renderPassage(i, q);
        // 지금 문항의 빈칸에서 아직 안 채운 첫 칸으로 (다 채웠으면 첫 칸)
        const boxes = [...box.querySelectorAll(".cw-word.current .cw-box")];
        (boxes.find(b => !b.value) || boxes[0])?.focus({ preventScroll: true });
    } else if (q.type === "written") {
        box.innerHTML = `<div class="q-item q-written">
            <div class="q-text"><span class="q-num">${i + 1}.</span> ${esc(q.question)}</div>
            <input type="text" placeholder="${_t("뜻을 입력하세요")}" value="${esc(saved || "")}" oninput="setAnswer(${i}, this.value)">
        </div>`;
    } else {
        const labels = ["A", "B", "C", "D", "E"];
        const opts = q.options.map((o, idx) => {
            const chosen = saved === o;
            return `<label class="q-opt${chosen ? " chosen" : ""}" onclick="chooseOpt(this)">
                <input type="radio" name="q${i}" value="${esc(o)}"${chosen ? " checked" : ""} onchange="setAnswer(${i}, this.value)">
                <span class="opt-label">${labels[idx]}.</span> ${esc(o)}
            </label>`;
        }).join("");
        box.innerHTML = `<div class="q-item">
            <div class="q-text"><span class="q-num">${i + 1}.</span> ${esc(q.question)}</div>
            <div class="q-options">${opts}</div>
        </div>`;
    }
    updateTakeNav();
}

// 답안지 그리드 하이라이트(답함/현재) · 이동 버튼 · 헤더
function updateTakeNav() {
    const i = takeState.current;
    takeState.exam.questions.forEach((_, k) => {
        const cell = document.getElementById("tg-" + k);
        if (!cell) return;
        const a = takeState.answers[k];
        cell.classList.toggle("answered", !!(a && String(a).trim()));
        cell.classList.toggle("current", k === i);
    });
    // 이동 버튼 · 헤더
    const last = takeState.exam.questions.length - 1;
    document.getElementById("tm-prev").disabled = i === 0;
    document.getElementById("tm-next").disabled = i === last;
    const qn = document.getElementById("take-qname");
    if (qn) qn.textContent = _t("문제 {i} / {n}", { i: i + 1, n: last + 1 });
}

// TOEFL Complete the Words: 문단을 통째로 그리고, 빈칸마다 글자 칸(한 칸 = 가린 글자 하나)을 넣는다.
// 같은 문단의 빈칸들은 연속된 문항이라 k 번째 빈칸 = (지금 문항 - passage.blank + k) 번 문항
function renderPassage(i, q) {
    const first = i - q.passage.blank;
    let k = 0;
    const html = q.passage.text.split(/([A-Za-z]*_+)/).map(part => {
        const m = part.match(/^([A-Za-z]*)(_+)$/);
        if (!m) return esc(part);
        const qi = first + k++;
        const typed = String(takeState.answers[qi] || "").slice(m[1].length); // 저장된 답 = 보이는 앞글자 + 친 글자
        const boxes = [...m[2]].map((_, j) => {
            const ch = typed[j] && typed[j] !== " " ? typed[j] : "";
            return `<input class="cw-box" value="${esc(ch)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${_t("{q}번 빈칸 {k}번째 글자", { q: qi + 1, k: j + 1 })}">`;
        }).join("");
        return `<span class="cw-word${qi === i ? " current" : ""}" data-q="${qi}" data-shown="${esc(m[1])}"><span class="cw-num">${qi + 1}</span>${esc(m[1])}${boxes}</span>`;
    }).join("");
    return `<div class="q-item q-passage">
        <div class="q-text">${_t("빈칸에 알맞은 글자를 채워 문단을 완성하세요.")}</div>
        <p class="cw-passage">${html}</p>
    </div>`;
}

// 빈칸 하나의 글자 칸들 → 답. 하나도 안 쳤으면 빈 답, 아니면 보이는 앞글자 + 친 글자 (빈 칸은 공백이라 오답)
function cwSave(word) {
    const letters = [...word.querySelectorAll(".cw-box")].map(b => b.value || " ").join("");
    setAnswer(+word.dataset.q, letters.trim() ? word.dataset.shown + letters : "");
}
function cwBoxes() { return [...document.querySelectorAll("#questions-box .cw-box")]; }

// 글자 칸: 치면 다음 칸으로 · 빈 칸에서 Backspace 면 앞 칸을 지우고 그리로 · ←/→ 로 이동
document.addEventListener("input", e => {
    const box = e.target.closest?.(".cw-box");
    if (!box) return;
    box.value = box.value.replace(/[^A-Za-z]/g, "").slice(-1); // 영어 한 글자만 (이미 있으면 새로 친 글자로)
    cwSave(box.closest(".cw-word"));
    if (box.value) { const all = cwBoxes(); all[all.indexOf(box) + 1]?.focus(); }
});
document.addEventListener("keydown", e => {
    const box = e.target.closest?.(".cw-box");
    if (!box) return;
    const all = cwBoxes(), at = all.indexOf(box);
    if (e.key === "Backspace" && !box.value && at > 0) {
        e.preventDefault();
        all[at - 1].value = "";
        all[at - 1].focus();
        cwSave(all[at - 1].closest(".cw-word"));
    } else if (e.key === "ArrowLeft" && at > 0) { e.preventDefault(); all[at - 1].focus(); }
    else if (e.key === "ArrowRight" && at < all.length - 1) { e.preventDefault(); all[at + 1].focus(); }
});
// 다른 빈칸의 칸을 누르면 그 빈칸이 지금 문항 (다시 그리지 않고 표시만 바꿔서 커서를 지킨다)
document.addEventListener("focusin", e => {
    const word = e.target.closest?.(".cw-word");
    if (!word) return;
    e.target.select?.();
    const qi = +word.dataset.q;
    if (qi === takeState.current) return;
    takeState.current = qi;
    document.querySelectorAll("#questions-box .cw-word").forEach(w => w.classList.toggle("current", w === word));
    updateTakeNav();
});

// 시험 글자 크기 (문제 · 보기 · 답 칸). 다음 시험에도 같은 크기로 (브라우저에만 저장)
const TAKE_ZOOMS = [0.9, 1, 1.15, 1.3, 1.5, 1.75];
let takeZoomIdx = 1;
try { const z = TAKE_ZOOMS.indexOf(Number(localStorage.getItem("takeZoom"))); if (z >= 0) takeZoomIdx = z; } catch (_) {}
function applyTakeZoom() {
    const z = TAKE_ZOOMS[takeZoomIdx];
    document.querySelector(".take-center")?.style.setProperty("--take-zoom", z);
    const v = document.getElementById("take-zoom-val");
    if (v) v.textContent = Math.round(z * 100) + "%";
}
function takeZoom(step) {
    takeZoomIdx = Math.min(TAKE_ZOOMS.length - 1, Math.max(0, takeZoomIdx + step));
    try { localStorage.setItem("takeZoom", TAKE_ZOOMS[takeZoomIdx]); } catch (_) {}
    applyTakeZoom();
}

// 시험 전체화면: 페이지 전체를 전체화면으로 하고 사이드바 등을 숨김 (확인 팝업이 그대로 보이게)
function toggleTakeFullscreen() {
    if (document.fullscreenElement) exitTakeFullscreen();
    else document.documentElement.requestFullscreen?.().catch(e => toastErr(_t("전체화면을 열 수 없어요: ") + e.message));
}
function exitTakeFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.addEventListener("fullscreenchange", () => {
    const on = !!document.fullscreenElement;
    document.body.classList.toggle("exam-full", on);   // Esc 로 나가도 같이 풀림
    const btn = document.getElementById("take-full-btn");
    if (btn) btn.innerHTML = `<span class="ico">${ICONS.expand}</span> ${on ? _t("전체화면 끄기") : _t("전체화면")}`;
});

function gotoQuestion(i) { takeState.current = i; renderCurrent(); }
function nextQuestion() { if (takeState.current < takeState.exam.questions.length - 1) { takeState.current++; renderCurrent(); } }
function prevQuestion() { if (takeState.current > 0) { takeState.current--; renderCurrent(); } }

function chooseOpt(label) {
    const group = label.closest(".q-options");
    group.querySelectorAll(".q-opt").forEach(o => o.classList.remove("chosen"));
    label.classList.add("chosen");
}

function setAnswer(idx, val) {
    takeState.answers[idx] = val;
    const cell = document.getElementById("tg-" + idx);
    if (cell) cell.classList.toggle("answered", !!(val && String(val).trim()));
    updateTakeProgress();
}

function updateTakeProgress() {
    const total = takeState.exam?.questions?.length || 0;
    const answered = Object.values(takeState.answers).filter(v => v && String(v).trim()).length;
    document.getElementById("take-answered").textContent = answered;
    document.getElementById("take-progress-bar").style.width = total ? (answered / total * 100) + "%" : "0%";
}

// 타이머
function startTimer() {
    stopTimer();
    takeState.timer = setInterval(() => {
        takeState.elapsed++;
        let display, remaining;
        const t = document.getElementById("timer");
        if (takeState.limit) {
            remaining = takeState.limit - takeState.elapsed;
            if (remaining <= 0) { submitExam(); return; }
            display = fmtTime(remaining);
            t.classList.toggle("warning", remaining <= 30);
        } else {
            display = fmtTime(takeState.elapsed);
        }
        document.getElementById("timer-val").textContent = display;
    }, 1000);
}
function stopTimer() { if (takeState.timer) { clearInterval(takeState.timer); takeState.timer = null; } }
function fmtTime(sec) {
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

async function askSubmitExam() {   // 버튼 클릭 시 한 번 더 확인 (타이머 자동제출은 확인 없이 submitExam 직접 호출)
    const total = takeState?.exam?.questions?.length || 0;
    const answered = Object.values(takeState?.answers || {}).filter(a => a !== undefined && String(a).trim() !== "").length;
    if (await appConfirm(_t("답한 문항은 {a} / {n}개입니다.\n제출하면 답을 수정할 수 없습니다.", { a: answered, n: total }),
        { title: _t("시험을 제출할까요?"), okText: _t("제출하기") })) submitExam();
}

async function submitExam() { // 자동으로 전역이 됨.
    stopTimer();
    exitTakeFullscreen();
    document.getElementById("take-questions").classList.add("hidden");
    document.getElementById("timer").classList.add("hidden");
    const prog = showProgress("grade");
    try {
        const hasWritten = takeState.exam.questions.some(q => q.type === "written" && q.grading !== "exact"); // 철자 채점(TOEFL)은 AI 안 씀
        // 주관식이 있는데 모델이 준비 안 됐으면: 받을지 묻고, 거절하면 문자열 비교로만 채점
        let useModel = true;
        if (hasWritten && !isOnDeviceReady()) useModel = await ensureOnDeviceAI(_t("주관식 채점"));
        // 채점은 전부 브라우저에서 — 서버에는 결과만 저장한다
        const outcome = await window.OnDevice.gradeExam(takeState.exam.questions, takeState.answers,
            (pct, msg, line) => { if (pct != null) prog.set(pct, msg); if (line) prog.log(line); },
            { useModel, feedbackLang: I18N.lang });
        const saved = await api("/api/attempts", { method: "POST", body: {
            exam_id: takeState.exam.id, score: outcome.score, correct: outcome.correct, total: outcome.total,
            time_taken: takeState.elapsed, results: outcome.results, graded_by: outcome.graded_by } });
        const result = { ...outcome, attempt_id: saved.attempt_id, created_at: saved.created_at };
        reportState = { examId: takeState.exam.id, attemptId: result.attempt_id };
        renderReport(result, takeState.exam);
    } catch (e) {
        prog.log("🚨 " + _t(e.message));
        toastErr(_t("채점 실패: ") + _t(e.message));
    }
}

// ============================================================
// 결과 리포트
// ============================================================
async function renderReport(result, exam) {
    document.getElementById("rep-title").innerHTML = `<span class="ico">${ICONS.chart}</span> ${_t("{name} 결과", { name: esc(exam.name) })}`;
    // 언제 본 시험인지 (헤더 위, 작게) — 지난 응시는 그 날짜, 방금 푼 건 지금
    const when = fmtDate(result.created_at || new Date().toISOString());
    document.getElementById("rep-date").textContent = _t("{when} 응시", { when });
    const circle = document.getElementById("score-circle");
    circle.style.setProperty("--pct", result.score + "%");
    circle.setAttribute("data-score", result.score + "%");
    circle.textContent = "";
    document.getElementById("rep-correct").textContent = result.correct;
    document.getElementById("rep-total").textContent = result.total;

    reportState.result = result;           // 재채점에서 사용
    reportState.exam = exam;
    // 주관식을 AI 대신 글자 비교로 채점한 문항 → 위에 안내 + (WebGPU 되는 기기면) AI 재채점 버튼
    const fallbackCount = result.results.filter(r => r.fallback).length;
    const fallbackNote = fallbackCount === 0 ? "" : `
        <div class="rep-fallback">
            <p>${_t("주관식 <b>{n}문항</b>은 AI 없이 <b>글자 비교</b>로 채점했어요. 뜻이 맞아도 글자가 다르면 오답이 될 수 있어요.", { n: fallbackCount })}</p>
            ${navigator.gpu ? `<button id="regrade-btn" class="btn-ghost" onclick="regradeAttempt()"><span class="ico">${ICONS.chip}</span> ${_t("AI로 다시 채점")}</button>` : ""}
        </div>`;
    document.getElementById("rep-detail").innerHTML = fallbackNote + result.results.map(r => `
        <div class="rep-q ${r.correct ? "" : "wrong"}">
            <div class="rq-title">Q${r.idx}. ${esc(r.question)}</div>
            <div class="rq-you ${r.correct ? "ok" : "no"}">${_t("내 답:")} ${esc(_t(r.user_ans))} ${r.correct ? "✅" : "❌"}</div>
            ${r.correct ? "" : `<div class="rq-ans">${_t("정답:")} ${esc(r.correct_ans)}</div>`}
            ${r.feedback ? `<div class="rq-fb"><span class="ico">${ICONS.bulb}</span> ${esc(_t(r.feedback))}</div>` : ""}
            ${r.fallback ? `<div class="rq-mark">${_t("글자 비교로 채점")}</div>` : ""}
        </div>`).join("");

    await loadHistory(exam.id);
    showView("view-report");
}

// 글자 비교로 채점된 응시를 온디바이스 AI 로 다시 채점 → 서버 기록을 덮어쓰고 결과 화면 다시 그리기
async function regradeAttempt() {
    const { result, exam, attemptId } = reportState;
    if (!result || !attemptId) return;
    if (!await ensureOnDeviceAI(_t("주관식 재채점"))) return;
    const btn = document.getElementById("regrade-btn");
    if (btn) btn.disabled = true;
    try {
        // 지난 응시를 열었을 땐 문제가 없을 수 있음 → 서버에서 시험지 받기
        const questions = exam?.questions || (await api(`/api/exams/${exam.id}`)).exam.questions;
        // 결과에 남은 내 답으로 answers 되살리기 ("(미응답)" 은 빈 답)
        const answers = {};
        result.results.forEach(r => { answers[String(r.idx - 1)] = r.user_ans === "(미응답)" ? "" : r.user_ans; });   // i18n-ok: gradeExam 이 쓰는 원문
        const outcome = await window.OnDevice.gradeExam(questions, answers,
            (pct) => { if (btn && pct != null) btn.textContent = _t("다시 채점 중… {pct}%", { pct }); },
            { useModel: true, feedbackLang: I18N.lang });
        await api(`/api/attempts/${attemptId}/regrade`, { method: "POST", body: {
            score: outcome.score, correct: outcome.correct, total: outcome.total,
            results: outcome.results, graded_by: outcome.graded_by } });
        const still = outcome.results.filter(r => r.fallback).length;
        toast(still ? _t("다시 채점했지만 {n}문항은 여전히 글자 비교로 채점됐어요.", { n: still }) : _t("AI로 다시 채점했어요."), still ? "info" : "success");
        renderReport({ ...outcome, created_at: result.created_at }, exam);
    } catch (e) {
        toastErr(_t("재채점 실패: ") + _t(e.message));
        if (btn) { btn.disabled = false; btn.innerHTML = `<span class="ico">${ICONS.chip}</span> ${_t("AI로 다시 채점")}`; }
    }
}

async function loadHistory(examId) {
    try {
        const { attempts } = await api(`/api/exams/${examId}/attempts`);
        const el = document.getElementById("rep-history");
        if (attempts.length <= 1) { el.innerHTML = ""; return; }
        el.innerHTML = `<h3><span class="ico">${ICONS.clock}</span> ${_t("응시 기록 ({n}회)", { n: attempts.length })}</h3>` + attempts.map(a => `
            <div class="hist-row" onclick="viewAttempt(${a.id})" style="cursor:pointer">
                <span>${fmtDate(a.created_at)}</span>
                <span><span class="h-score">${a.score}%</span> · ${a.correct}/${a.total} · ${fmtTime(a.time_taken)}</span>
            </div>`).join("");
    } catch (e) {}
}

async function viewAttempt(attemptId) {
    try {
        const { attempt } = await api(`/api/attempts/${attemptId}`);
        reportState.attemptId = attemptId;
        renderReport({ score: attempt.score, correct: attempt.correct, total: attempt.total, results: attempt.results, created_at: attempt.created_at }, takeState.exam || { id: attempt.exam_id, name: _t("시험") });
    } catch (e) { toastErr(_t(e.message)); }
}

function retakeExam() {
    if (takeState.exam) openExam(takeState.exam.id);
}

async function downloadReportPdf() {
    await downloadPdf(`/api/attempts/${reportState.attemptId}/pdf`, `${reportState.exam?.name || _t("시험")}_${_t("결과")}.pdf`, { lang: I18N.lang });
}

async function downloadPdf(path, fallbackName, body = null, method = "POST") {
    try {
        const opts = { method, credentials: "include" };
        if (body) { opts.headers = { "Content-Type": "application/json" }; opts.body = JSON.stringify(body); }
        const res = await fetch(path, opts);
        if (!res.ok) {
            let msg = _t("다운로드 실패");
            try { msg = _t((await res.json()).detail) || msg; } catch (_) {}
            throw new Error(msg);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = fallbackName;
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
    } catch (e) { toastErr(_t(e.message)); }
}

// ============================================================
// 시험지 PDF 커스텀 (미리보기 + 옵션)
// ============================================================
let pdfState = { examId: null, exam: null, opts: {} };

async function openPdfModal(id) {
    try {
        const { exam } = await api(`/api/exams/${id}`);
        pdfState = {
            examId: id, exam,
            opts: { title: exam.name, font: "round", font_size: 10, columns: 1, layout: "list", numbers: true, fill: false, lang: I18N.lang,   // PDF 문구 기본 언어 = 화면 언어
                    spacing: 8, answer_key: true, show_title: true, show_meta: true, header_fields: true, show_school: true },
        };
        document.getElementById("pdf-title").value = exam.name;
        // 세그먼트/슬라이더/체크박스 초기화
        ["pdf-font", "pdf-cols", "pdf-layout", "pdf-lang"].forEach(gid => {
            document.querySelectorAll(`#${gid} button`).forEach(b => b.classList.remove("on"));
        });
        document.querySelector('#pdf-font button[data-v="round"]').classList.add("on");
        document.querySelector('#pdf-cols button[data-v="1"]').classList.add("on");
        document.querySelector('#pdf-layout button[data-v="list"]').classList.add("on");
        document.querySelector(`#pdf-lang button[data-v="${I18N.lang}"]`).classList.add("on");
        document.getElementById("pdf-layout-wrap").classList.toggle("hidden", !pdfTableOk(exam.questions || []));
        document.getElementById("pdf-size").value = 10;
        document.getElementById("pdf-spacing").value = 8;
        ["pdf-answerkey", "pdf-titleline", "pdf-meta", "pdf-header", "pdf-school", "pdf-numbers"].forEach(cid => document.getElementById(cid).checked = true);
        document.getElementById("pdf-fill").checked = false;
        document.getElementById("pdf-modal").classList.remove("hidden");
        renderPdfPreview();
    } catch (e) { toastErr(_t(e.message)); }
}
function closePdfModal(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById("pdf-modal").classList.add("hidden");
}
function pdfSet(key, val, btn) {
    pdfState.opts[key] = val;
    if (btn) { btn.parentElement.querySelectorAll("button").forEach(b => b.classList.remove("on")); btn.classList.add("on"); }
    renderPdfPreview();
}
// 표일 때만 보이는 것들 (3 · 4단 · 번호 칸 · 꽉 채우기). 문항형으로 돌아가면 3 · 4단은 2단으로
function pdfSyncControls(table) {
    const o = pdfState.opts;
    document.querySelectorAll("#pdf-cols .pdf-table-only").forEach(b => b.classList.toggle("hidden", !table));
    document.getElementById("pdf-table-opts").classList.toggle("hidden", !table);
    if (!table && o.columns > 2) {
        o.columns = 2;
        document.querySelectorAll("#pdf-cols button").forEach(b => b.classList.toggle("on", b.dataset.v === "2"));
    }
    document.getElementById("pdf-size-val").textContent = `${o.font_size}pt`;
    document.getElementById("pdf-spacing-label").textContent = table ? _t("행 높이") : _t("문항 간격");
}

// PDF 에 찍히는 안내 문구 (pdf_export.py QUIZ_TEXT 와 같은 내용 — 미리보기용)
const PDF_TEXT = {
    // i18n-skip-start — PDF 언어(o.lang)별 문구라 화면 언어와 무관
    ko: { doc: "단어 시험지", count: "{n}문항", fields: ["이름", "날짜", "점수"], range: "{a}–{b}번", one: "{a}번",
          fill: "빈칸에 알맞은 글자를 채워 단어를 완성하세요.", heads: ["번호", "단어", "뜻"],
          fmt: { word_to_meaning: "단어 보고 뜻 선택", meaning_to_word: "뜻 보고 단어 선택", fill_meaning: "단어 보고 뜻 쓰기" } },
    // i18n-skip-end
    en: { doc: "Vocabulary Test", count: "{n} questions", fields: ["Name", "Date", "Score"], range: "Q{a}–{b}", one: "Q{a}",
          fill: "Fill in the missing letters to complete each word.", heads: ["No.", "Word", "Meaning"],
          fmt: { word_to_meaning: "Word → Meaning", meaning_to_word: "Meaning → Word", fill_meaning: "Write the Meaning" } },
    zh: { doc: "单词测验", count: "共{n}题", fields: ["姓名", "日期", "分数"], range: "第{a}–{b}题", one: "第{a}题",
          fill: "请补全空格中的字母，完成单词。", heads: ["序号", "单词", "词义"],
          fmt: { word_to_meaning: "看单词选词义", meaning_to_word: "看词义选单词", fill_meaning: "看单词写词义" } },
    ja: { doc: "単語テスト", count: "全{n}問", fields: ["名前", "日付", "点数"], range: "問{a}–{b}", one: "問{a}",
          fill: "空欄に文字を補って単語を完成させましょう。", heads: ["番号", "単語", "意味"],
          fmt: { word_to_meaning: "単語から意味を選ぶ", meaning_to_word: "意味から単語を選ぶ", fill_meaning: "単語の意味を書く" } },
};
function pdfFill(str, vars) { return str.replace(/\{(\w)\}/g, (_, k) => vars[k]); }

// 표(촘촘한 칸) 레이아웃이 되는 시험지: 문단 없는 주관식(뜻 쓰기)만 — pdf_export.table_ok 와 같은 규칙
function pdfTableOk(qs) { return qs.length > 0 && qs.every(q => q.type === "written" && !q.passage); }

// 미리보기는 pdf_export.py 가 그리는 모양을 HTML 로 흉내 낸다 (색 · 번호 알약 · 보기 칸 · 문단 카드 · 표)
function renderPdfPreview() {
    const o = pdfState.opts;
    o.title = document.getElementById("pdf-title").value || pdfState.exam.name;
    const qs = pdfState.exam.questions || [];
    const table = o.layout === "table" && pdfTableOk(qs);
    pdfSyncControls(table);
    const fontFam = { round: "'Gowun Dodum', sans-serif", gothic: "'Nanum Gothic', sans-serif", myeongjo: "'Nanum Myeongjo', serif" }[o.font] || "sans-serif";
    const labels = ["A", "B", "C", "D", "E"];
    const T = PDF_TEXT[o.lang] || PDF_TEXT.ko;
    const fmt = T.fmt[pdfState.exam.format] || pdfState.exam.format_label || "";
    const [fName, fDate, fScore] = T.fields;
    const header = `
        ${o.show_school ? `<div class="pv-chrome"><img src="VoQuiz_Logo_Light.png?v=4" alt="VoQuiz" class="pv-logo"><span>${T.doc}</span></div>` : ""}
        ${o.show_title ? `<div class="pv-title">${esc(o.title)}</div>` : ""}
        ${o.show_meta ? `<div class="pv-meta">${fmt ? `<span class="pv-pill">${esc(fmt)}</span>` : ""}${pdfFill(T.count, { n: qs.length })}</div>` : ""}
        ${o.header_fields ? `<div class="pv-fields"><span>${fName}</span><span>${fDate}</span><span>${fScore}<em>/ ${qs.length}</em></span></div>` : ""}`;

    let body;
    if (table) {
        // 단마다 고르게 나눈 표 (PDF 와 같은 행 높이 공식). 꽉 채우기는 그린 뒤 pdfFillPreview 가 행을 늘린다
        const rh = o.font_size + 2 + o.spacing * 0.6;
        const per = Math.ceil(qs.length / o.columns);
        const chunks = Array.from({ length: o.columns }, (_, k) => qs.slice(k * per, (k + 1) * per)).filter(ch => ch.length);
        body = `<div class="pv-tables${o.numbers ? "" : " no-num"}" style="grid-template-columns:repeat(${o.columns}, minmax(0, 1fr)); gap:${o.columns > 2 ? 8 : 14}px">${chunks.map((ch, k) => `
            <table class="pv-table"><thead><tr>${o.numbers ? `<th>${T.heads[0]}</th>` : ""}<th>${T.heads[1]}</th><th>${T.heads[2]}</th></tr></thead><tbody>${ch.map((q, i) =>
                `<tr style="height:${rh}px">${o.numbers ? `<td>${k * per + i + 1}</td>` : ""}<td>${esc(q.question)}</td><td></td></tr>`).join("")}</tbody></table>`).join("")}</div>`;
    } else {
        const parts = [];
        for (let i = 0; i < qs.length; i++) {
            const q = qs[i];
            if (q.passage) {   // TOEFL: 같은 문단의 빈칸들을 문단 하나로, 빈칸 앞에 번호
                let j = i;
                while (j < qs.length && qs[j].passage?.id === q.passage.id) j++;
                let k = 0;
                const text = (q.passage.text || "").split(/\s+/).map(wd =>
                    wd.includes("_") && i + k < j ? `<span class="pv-bn">${i + 1 + k++}</span>${esc(wd)}` : esc(wd)).join(" ");
                parts.push(`<div class="pv-card" style="margin-bottom:${o.spacing + 4}px">
                    <div class="pv-card-head"><b>${pdfFill(j - i > 1 ? T.range : T.one, { a: i + 1, b: j })}</b>${T.fill}</div>${text}</div>`);
                i = j - 1;
                continue;
            }
            const num = `<div class="pv-num">${i + 1}</div>`;
            if (q.type === "written") {
                const short = !q.question.includes("\n") && q.question.length <= 30;
                parts.push(short
                    ? `<div class="pv-q" style="margin-bottom:${o.spacing}px">${num}<div class="pv-inline"><div class="pv-qtext">${esc(q.question)}</div><div class="pv-line"></div></div></div>`
                    : `<div class="pv-q" style="margin-bottom:${o.spacing}px">${num}<div class="pv-qtext">${esc(q.question)}</div><div class="pv-line"></div></div>`);
                continue;
            }
            // SAT: 문단 + 질문 → 문단은 카드로
            const cut = q.question.lastIndexOf("\n\n");
            const passage = cut > 0 ? q.question.slice(0, cut) : "";
            const prompt = cut > 0 ? q.question.slice(cut + 2) : q.question;
            const opts = q.options || [];
            const longest = Math.max(0, ...opts.map(op => String(op).length));
            const perRow = longest <= (o.columns === 2 ? 6 : 14) ? 4 : longest <= (o.columns === 2 ? 14 : 30) ? 2 : 1;
            parts.push(`<div class="pv-q" style="margin-bottom:${o.spacing}px">${num}<div>
                ${passage ? `<div class="pv-card">${esc(passage)}</div>` : ""}
                <div class="pv-qtext${passage ? " strong" : ""}">${esc(prompt)}</div>
                <div class="pv-opts" style="grid-template-columns:repeat(${perRow}, 1fr)">${opts.map((op, idx) =>
                    `<div class="pv-opt"><i>${labels[idx]}</i>${esc(op)}</div>`).join("")}</div></div></div>`);
        }
        body = parts.join("");
    }
    const note = o.answer_key ? `<div class="pv-note">${_t("＊ 정답·해설은 별도 PDF 파일로 함께 저장됩니다.")}</div>` : "";
    document.getElementById("pdf-preview").innerHTML = `
        <div class="pv-page ${o.columns === 2 ? "pv-2col" : ""}" style="font-family:${fontFam}; font-size:${o.font_size}px">
            <div class="pv-head">${header}</div>
            <div class="pv-body${table ? " pv-nocols" : ""}">${body}</div>
            ${note}
        </div>`;
    if (table && o.fill) pdfFillPreview();
}
// 꽉 채우기 미리보기: 종이를 A4 비율로 세우고, 표 행을 늘려 종이 아래 끝까지 닿게 한다 (한 쪽에 다 들어갈 때만)
function pdfFillPreview() {
    const page = document.querySelector("#pdf-preview .pv-page");
    const tbodies = [...page.querySelectorAll(".pv-table tbody")];
    if (!tbodies.length) return;
    const pageH = page.offsetWidth * 297 / 210;
    page.style.minHeight = pageH + "px";
    const note = page.querySelector(".pv-note");
    const bottom = page.getBoundingClientRect().top + pageH - 26 - (note ? note.offsetHeight + 16 : 0);
    const rows = Math.max(...tbodies.map(tb => tb.rows.length));
    const rowH = (bottom - tbodies[0].getBoundingClientRect().top) / rows;
    if (rowH <= tbodies[0].rows[0].offsetHeight) return;   // 한 쪽에 안 들어가면 그대로
    tbodies.forEach(tb => [...tb.rows].forEach(tr => tr.style.height = rowH + "px"));
}

async function downloadCustomPdf() {
    const o = { ...pdfState.opts, title: document.getElementById("pdf-title").value || pdfState.exam.name };
    // 문제지
    await downloadPdf(`/api/exams/${pdfState.examId}/pdf`, `${o.title}.pdf`, { ...o, kind: "quiz" });
    // 정답·해설지 (별도 파일)
    if (o.answer_key) {
        await sleep(400);
        await downloadPdf(`/api/exams/${pdfState.examId}/pdf`, `${o.title}_${_t("정답")}.pdf`, { ...o, kind: "answers" });
        toast(_t("문제지와 정답지 PDF를 각각 저장했어요."), "success");
    }
}

// ============================================================
// 진행바 (재사용)
// ============================================================
function showProgress(prefix) {
    // prefix: extract | gen | grade → 각 화면의 진행바 요소 id 매핑
    const map = {
        extract: { wrap: "extract-progress", msg: "ep-msg", pct: "ep-pct", bar: "ep-bar", log: "ep-log" },
        gen: { wrap: "gen-progress", msg: "gp-msg", pct: "gp-pct", bar: "gp-bar", log: "gp-log" },
        grade: { wrap: "grade-progress", msg: "grp-msg", pct: "grp-pct", bar: "grp-bar", log: "grp-log" },
    };
    const ids = map[prefix];
    const wrap = document.getElementById(ids.wrap);
    wrap.classList.remove("hidden");
    const logEl = document.getElementById(ids.log);
    logEl.innerHTML = "";
    return {
        set(pct, msg) {
            document.getElementById(ids.bar).style.width = pct + "%";
            document.getElementById(ids.pct).textContent = pct + "%";
            if (msg) document.getElementById(ids.msg).textContent = _t(msg);   // AI 모듈의 진행 문구 (사전 · 패턴)
        },
        log(line) {
            const d = document.createElement("div");
            d.className = "log-line";
            d.textContent = _t(line);   // AI 모듈의 로그 문구 (사전 · 패턴, 없으면 원문)
            logEl.appendChild(d);
            logEl.scrollTop = logEl.scrollHeight;
        },
    };
}

// ============================================================
// 백그라운드 작업 (단어장 만들기 · 시험지 생성)
// ============================================================
// 기기 안 AI 는 느려서(쪽 · 묶음마다 수십 초) 기다리는 동안 다른 학습을 할 수 있게 한다.
// 이 앱은 화면만 바꾸는 한 페이지라 다른 화면으로 가도 작업은 계속 돈다. 여기서는 그 상태를 아래 막대(#bg-tray)로 보여 준다.
// 종류마다 하나씩. 둘이 함께 돌면 AI 질문은 engine.js 가 차례로 처리한다 (그만큼 각각 느려짐).
const BG_KINDS = {
    extract: { title: "단어장 만들기", view: "view-upload", doneBtn: "저장하러 가기" },   // i18n-ok: 그릴 때 _t
    gen: { title: "시험지 생성", view: "view-exam-create", doneBtn: "저장하러 가기" },   // i18n-ok: 그릴 때 _t
};
let _bgTick = null;

function bgStart(kind, label) {
    bgJobs[kind] = { kind, label: label || "", status: "running", pct: 0, msg: _t("준비 중…"), startedAt: Date.now(), endedAt: 0 };
    if (!_bgTick) _bgTick = setInterval(bgRender, 1000); // 경과 시간을 1초마다 갱신
    bgRender();
}

function bgUpdate(kind, pct, msg) {
    const job = bgJobs[kind];
    if (!job || job.status !== "running") return;
    if (pct != null) job.pct = pct;
    if (msg) job.msg = msg;
    bgRender();
}

function bgFinish(kind, status, msg) {
    const job = bgJobs[kind];
    if (!job) return;
    Object.assign(job, { status, msg, endedAt: Date.now(), pct: status === "done" ? 100 : job.pct });
    if (!bgOnView(kind)) {   // 다른 화면에서 학습 중이면 끝났다고 알려 준다
        const t = _t(BG_KINDS[kind].title);
        status === "done" ? toast(_t("{t} 끝 ({msg}). 아래 막대에서 저장하러 갈 수 있어요.", { t, msg: _t(msg) }), "success") : toastErr(_t("{t} 실패: {msg}", { t, msg: _t(msg) }));
    }
    bgRender();
}

// 끝난 작업을 막대에서 지운다 (저장했거나 버렸을 때). 도는 중인 작업은 지우지 않는다
function bgClear(kind) {
    if (bgJobs[kind] && bgJobs[kind].status !== "running") { delete bgJobs[kind]; bgRender(); }
}

function bgOnView(kind) {
    return !document.getElementById(BG_KINDS[kind].view)?.classList.contains("hidden");
}

// 진행 화면의 '백그라운드로' 버튼: 개요로 나가서 다른 학습을 하게 한다
function bgSendToBackground() {
    navTo("dashboard");
    toast(_t("백그라운드에서 계속 만들어요. 아래 막대에서 진행 상황을 볼 수 있어요."), "info");
}

// 막대의 '보기' · '저장하러 가기': 그 작업 화면으로 돌아간다 (진행바 · 로그 · 결과가 그대로 있음)
async function bgOpen(kind) {
    if (!bgJobs[kind]) return;
    if (!(await _confirmLeaveExam())) return;   // 시험 중 이탈 확인
    stopTimer();
    document.querySelectorAll(".side-link").forEach(l => l.classList.remove("active"));
    showView(BG_KINDS[kind].view);
}

async function bgDismiss(kind) {
    const job = bgJobs[kind];
    if (!job || job.status === "running") return;
    if (job.status === "done" && !(await appConfirm(_t("저장하지 않은 결과는 사라져요."), { title: _t("결과를 버릴까요?"), okText: _t("버리기") }))) return;
    if (kind === "extract") { uploadState = { filename: "", file: null, pages: 0, words: [], language: "en" }; }
    if (kind === "gen") { genState.questions = []; }
    bgClear(kind);
}

const _bgClock = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

function bgRender() {
    const tray = document.getElementById("bg-tray");
    if (!tray) return;
    const running = Object.values(bgJobs).some(j => j.status === "running");
    if (!running && _bgTick) { clearInterval(_bgTick); _bgTick = null; }
    // 지금 보고 있는 화면의 작업은 그 화면에 진행바가 있으니 막대에서 뺀다
    const jobs = Object.values(bgJobs).filter(j => !bgOnView(j.kind));
    tray.classList.toggle("hidden", !jobs.length);
    document.body.classList.toggle("has-bg-tray", jobs.length > 0);
    tray.innerHTML = jobs.map(j => {
        const info = BG_KINDS[j.kind];
        const time = _bgClock((j.endedAt || Date.now()) - j.startedAt);
        const state = j.status === "running" ? `<span class="bg-spin"></span>`
            : j.status === "done" ? `<span class="bg-state ok">✓</span>` : `<span class="bg-state err">!</span>`;
        const btns = j.status === "running"
            ? `<button class="btn-mini" onclick="bgOpen('${j.kind}')">${_t("보기")}</button>${j.kind === "extract" ? `<button class="btn-mini" onclick="cancelExtract()">${_t("취소")}</button>` : ""}`
            : `<button class="btn-mini ${j.status === "done" ? "primary" : ""}" onclick="bgOpen('${j.kind}')">${j.status === "done" ? _t(info.doneBtn) : _t("다시 하기")}</button>
               <button class="btn-close" onclick="bgDismiss('${j.kind}')" title="${j.status === "done" ? _t("결과 버리기") : _t("닫기")}">×</button>`;
        return `<div class="bg-job ${j.status}">
            <div class="bg-row">${state}
                <span class="bg-title"><b>${_t(info.title)}</b>${j.label ? ` · ${esc(j.label)}` : ""}</span>
                <span class="bg-time">${time}</span>
            </div>
            <div class="bg-msg">${esc(j.status === "done" ? _t("끝 · {msg}", { msg: _t(j.msg) }) : j.status === "error" ? _t("실패 · {msg}", { msg: _t(j.msg) }) : _t(j.msg))}</div>
            ${j.status === "running" ? `<div class="bg-track"><div class="bg-bar" style="width:${j.pct}%"></div></div>` : ""}
            <div class="bg-btns">${btns}</div>
        </div>`;
    }).join("");
}

// 작업이 도는 중에 탭을 닫거나 새로고침하면 작업이 사라지므로 한 번 묻는다
window.addEventListener("beforeunload", e => {
    if (Object.values(bgJobs).some(j => j.status === "running")) { e.preventDefault(); e.returnValue = ""; }
});

// ============================================================
// 다크 모드
// ============================================================
// ---- 모노크롬 라인 아이콘 (currentColor → 흑/백 자동) ----
const _svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICONS = {
    home: _svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>'),
    globe: _svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    book: _svg('<path d="M5 4a2 2 0 0 1 2-2h12v18H7a2 2 0 0 0-2 2z"/><path d="M5 20a2 2 0 0 1 2-2h12"/>'),
    doc: _svg('<path d="M7 2h7l4 4v16H7z"/><path d="M14 2v4h4"/><path d="M10 13h5"/><path d="M10 17h5"/>'),
    calendar: _svg('<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18"/><path d="M8 2.5v4"/><path d="M16 2.5v4"/>'),
    users: _svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16.5 5.3a3 3 0 0 1 0 5.4"/><path d="M18.5 20c0-2.2-.9-4.1-2.3-5.4"/>'),
    bell: _svg('<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    gear: _svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V15a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    moon: _svg('<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>'),
    sun: _svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.2 5.2 7 7M17 17l1.8 1.8M5.2 18.8 7 17M17 7l1.8-1.8"/>'),
    repeat: _svg('<path d="M17 2l3.5 3.5L17 9"/><path d="M3.5 11V9a3.5 3.5 0 0 1 3.5-3.5h13.5"/><path d="M7 22l-3.5-3.5L7 15"/><path d="M20.5 13v2a3.5 3.5 0 0 1-3.5 3.5H3.5"/>'),
    chevron: _svg('<path d="M9 5l7 7-7 7"/>'),
    report: _svg('<path d="M5 3h9l5 5v13H5z"/><path d="M14 3v5h5"/><path d="M9 13v4M12 11v6M15 14v3"/>'),
    // ---- UI 크롬용 선 아이콘 (이모지 대체) ----
    edit: _svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    logout: _svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>'),
    file: _svg('<path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/>'),
    link: _svg('<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'),
    bolt: _svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
    save: _svg('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>'),
    target: _svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
    sparkle: _svg('<path d="M12 3l1.8 4.8L18.5 9l-4.7 1.2L12 15l-1.8-4.8L5.5 9l4.7-1.2z"/><path d="M18.5 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>'),
    check: _svg('<path d="M20 6 9 17l-5-5"/>'),
    shuffle: _svg('<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>'),
    trash: _svg('<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M6 6v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6"/><path d="M10 11v6M14 11v6"/>'),
    folder: _svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    chart: _svg('<path d="M3 3v18h18"/><path d="M7 14v4M12 9v9M17 5v13"/>'),
    key: _svg('<circle cx="8" cy="15" r="5"/><path d="M11.5 11.5 21 2"/><path d="M17 6l3 3"/><path d="M14 9l3 3"/>'),
    chip: _svg('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>'),
    tools: _svg('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),
    flag: _svg('<path d="M4 22V4"/><path d="M4 4h13l-2 4 2 4H4"/>'),
    mail: _svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
    type: _svg('<path d="M4 7V5h16v2"/><path d="M9 19h6"/><path d="M12 5v14"/>'),
    upload: _svg('<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M20 17v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2"/>'),
    alert: _svg('<path d="M12 3 2 20h20z"/><path d="M12 10v5M12 18h.01"/>'),
    clock: _svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    cloud: _svg('<path d="M6 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.6-1.3A4.2 4.2 0 0 1 18 18z"/>'),
    download: _svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
    chat: _svg('<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>'),
    plus: _svg('<path d="M12 5v14M5 12h14"/>'),
    menu: _svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    expand: _svg('<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>'),
    lock: _svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    copy: _svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
    arrowUp: _svg('<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>'),
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>',
    bulb: _svg('<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.2 1 2.5h6c0-1.3.3-1.8 1-2.5A6 6 0 0 0 12 3z"/>'),
};
function applyIcons(root = document) {
    root.querySelectorAll("[data-icon]").forEach(el => {
        const name = el.dataset.icon;
        if (ICONS[name]) el.innerHTML = ICONS[name];
    });
}

// ---- 화면 언어(i18n) ---- static/i18n/i18n.js 의 I18N · _t 를 쓴다


function initTheme() {
    // 저장된 설정 우선, 없으면 시스템 설정 따름
    const saved = localStorage.getItem("theme");
    const theme = saved || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    applyTheme(theme);
}
function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    // 테마 토글 버튼 아이콘 (모노크롬 SVG)
    document.querySelectorAll(".theme-toggle-btn").forEach(btn => {
        btn.innerHTML = theme === "dark" ? ICONS.sun : ICONS.moon;
    });
    // 로고 전환: 투명 로고라 밝은/어두운 배경 모두 대응 (동일 파일)
    const logo = (theme === "dark" ? "VoQuiz_Logo_Dark.png" : "VoQuiz_Logo_Light.png") + "?v=4";
    document.querySelectorAll(".auth-logo, .topbar-logo").forEach(img => { img.src = logo; });
}
function toggleTheme() {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    localStorage.setItem("theme", next);
    applyTheme(next);
}

// ============================================================
// 프로필 & 등급
// ============================================================
// 정보수정 (프로필 사진 · 닉네임) — 설정의 '계정' 칸에서 진입
function openEditProfile() {
    const u = CURRENT_USER;
    document.getElementById("profile-modal").classList.add("hidden");   // 설정 창을 닫고 정보수정 창만
    document.getElementById("profile-nickname").value = u.nickname || "";
    const av = document.getElementById("profile-avatar");
    av.innerHTML = u.avatar ? `<img src="${u.avatar}" alt="">` : "🙂";
    document.getElementById("edit-profile-modal").classList.remove("hidden");
}
function closeEditProfile(e) {
    if (e && e.target !== e.currentTarget && e.type === "click" && e.target.closest(".modal-card")) return;
    document.getElementById("edit-profile-modal").classList.add("hidden");
}

function openProfile() {
    renderAccountSettings();  // 계정: 프로필 · 정보수정 · 로그아웃
    renderOnDeviceSettings(); // 온디바이스 AI 섹션: 상태에 따라 다운로드/삭제 버튼
    renderTutorSettings();    // AI 튜터 대화 기록 삭제 (chat.js)
    document.getElementById("profile-modal").classList.remove("hidden");
}

function renderAccountSettings() {
    const u = CURRENT_USER;
    if (!u) return;
    document.getElementById("acct-nick").textContent = u.nickname || u.email;
    document.getElementById("acct-email").textContent = u.nickname ? u.email : "";
    document.getElementById("acct-avatar").innerHTML = u.avatar ? `<img src="${u.avatar}" alt="">` : "🙂";
}

// ============================================================
// 대시보드 공지 (접힌 한 줄 → 누르면 팝업으로 전체). 관리자가 관리자 콘솔 '공지' 탭에서 쓴다.
// 본문은 마크다운. 접힌 줄에 보일 것(peek_mode)도 관리자가 고른다.
// 닫은 공지는 이 브라우저에만 기억한다 (localStorage).
// ============================================================
const NOTICE_LEVELS = { info: "공지", update: "업데이트", important: "중요" };   // i18n-ok: 그릴 때 _t
const NOTICE_PEEK_MODES = { title: "제목만", first: "제목 + 본문 첫 줄", custom: "제목 + 직접 쓴 한 줄" };   // i18n-ok: 관리자 화면에서만 보임
const _noticeCache = new Map();   // 팝업이 열 공지 (id → 공지, 관리자 미리보기는 "preview")
function fmtDay(iso) { return iso ? fmtDate(iso).slice(0, 10) : "—"; }
function _dismissedNotices() {
    try { return JSON.parse(localStorage.getItem("dismissedNotices") || "[]"); } catch (e) { return []; }
}
async function loadNotices() {
    const box = document.getElementById("dash-notices");
    if (!box) return;
    let list = [];
    try { list = (await api("/api/announcements")).announcements || []; } catch (e) {}
    const hidden = new Set(_dismissedNotices());
    list = list.filter(n => !hidden.has(n.id)).map(noticeInLang);
    box.classList.toggle("hidden", !list.length);
    box.innerHTML = list.map(n => noticeRowHTML(n)).join("");
}

// 화면 언어의 번역이 있으면 제목 · 접힌 줄 · 본문을 번역으로 바꾼다 (없으면 한국어 원문 그대로)
function noticeInLang(n) {
    const tr = (n.i18n || {})[I18N.lang];
    if (I18N.lang === "ko" || !tr || !tr.title) return n;
    return { ...n, title: tr.title, body: tr.body || n.body, peek: tr.peek || n.peek };
}

// 마크다운 → 일반 글자 (접힌 줄용)
function mdPlain(md) {
    return String(md || "")
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, "")
        .replace(/(\*\*|__|~~|`|\*|_)/g, "")
        .trim();
}
// 접힌 줄에 제목 옆으로 보일 글 (관리자가 고른 방식대로)
function noticePeek(n) {
    const mode = NOTICE_PEEK_MODES[n.peek_mode] ? n.peek_mode : "first";
    if (mode === "title") return "";
    if (mode === "custom") return (n.peek || "").trim();
    const first = String(n.body || "").split("\n").map(mdPlain).find(l => l);
    return first || "";
}

// preview=true 면 닫기 버튼 없이 (관리자 미리보기)
function noticeRowHTML(n, preview = false) {
    const lv = NOTICE_LEVELS[n.level] ? n.level : "info";
    const key = preview && n.id == null ? "preview" : n.id;
    _noticeCache.set(String(key), n);
    const peek = noticePeek(n);
    return `<div class="notice-row lv-${lv}" role="button" tabindex="0" title="${_t("눌러서 전체 보기")}"
            onclick="openNotice('${key}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openNotice('${key}')}">
        <span class="notice-tag">${_t(NOTICE_LEVELS[lv])}</span>
        <span class="notice-text"><b>${esc(n.title)}</b>${peek ? `<span class="notice-body">${esc(peek)}</span>` : ""}</span>
        <time class="notice-date">${fmtDay(n.created_at)}</time>
        <span class="notice-more" aria-hidden="true">›</span>
        ${preview ? "" : `<button class="notice-x" onclick="event.stopPropagation(); dismissNotice(${n.id})" onkeydown="event.stopPropagation()" title="${_t("이 공지 닫기")}" aria-label="${_t("공지 닫기")}">×</button>`}
    </div>`;
}
function dismissNotice(id) {
    const d = _dismissedNotices();
    if (!d.includes(id)) d.push(id);
    localStorage.setItem("dismissedNotices", JSON.stringify(d.slice(-200)));
    loadNotices();
}

// 공지 팝업
let _noticeReturnFocus = null;
function openNotice(key) {
    const n = _noticeCache.get(String(key));
    if (!n) return;
    const lv = NOTICE_LEVELS[n.level] ? n.level : "info";
    const modal = document.getElementById("notice-modal");
    const card = modal.querySelector(".notice-modal-card");
    card.className = `modal-card notice-modal-card lv-${lv}`;
    document.getElementById("notice-modal-tag").textContent = _t(NOTICE_LEVELS[lv]);
    document.getElementById("notice-modal-date").textContent = fmtDay(n.created_at);
    document.getElementById("notice-modal-title").textContent = n.title;
    const body = document.getElementById("notice-modal-body");
    body.innerHTML = n.body ? noticeMdToHtml(n.body) : "";
    body.classList.toggle("hidden", !n.body);
    _noticeReturnFocus = document.activeElement;
    modal.classList.remove("hidden");
    card.scrollTop = 0;
    card.focus();
}
function closeNotice() {
    document.getElementById("notice-modal").classList.add("hidden");
    _noticeReturnFocus?.focus?.();
    _noticeReturnFocus = null;
}
document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !document.getElementById("notice-modal")?.classList.contains("hidden")) closeNotice();
});

// 공지용 마크다운 → HTML. 먼저 전부 HTML 이스케이프한 뒤 문법만 태그로 바꾼다 (XSS 방지).
// 지원: # 제목 · **굵게** · *기울임* · ~~취소선~~ · `코드` · ```코드 블록``` · - 목록 · 1. 목록 · > 인용 · --- 구분선 · [링크](https://…) · 맨 URL
function noticeMdToHtml(md) {
    const inline = s => {
        const keep = [];
        const put = h => `\u0000${keep.push(h) - 1}\u0000`;
        const link = (url, text) => put(`<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`);
        s = s.replace(/`([^`]+)`/g, (_, c) => put(`<code>${c}</code>`));
        s = s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^\s)]+)\)/g, (_, t, u) => link(u, emph(t)));
        s = s.replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)]/g, u => link(u, u));
        s = emph(s);
        return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
    };
    const emph = s => s
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/~~(.+?)~~/g, "<del>$1</del>")
        .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1<em>$2</em>");

    const out = [];
    let block = null;   // { type: "p" | "ul" | "ol" | "quote" | "code", lines: [] }
    const flush = () => {
        if (!block) return;
        const L = block.lines;
        if (block.type === "p") out.push(`<p>${L.map(inline).join("<br>")}</p>`);
        else if (block.type === "quote") out.push(`<blockquote>${L.map(inline).join("<br>")}</blockquote>`);
        else if (block.type === "code") out.push(`<pre><code>${L.join("\n")}</code></pre>`);
        else out.push(`<${block.type}>${L.map(l => `<li>${inline(l)}</li>`).join("")}</${block.type}>`);
        block = null;
    };
    const add = (type, line) => {
        if (!block || block.type !== type) { flush(); block = { type, lines: [] }; }
        block.lines.push(line);
    };
    for (const raw of esc(md || "").split("\n")) {
        const line = raw.replace(/\s+$/, "");
        if (block?.type === "code") {
            if (/^\s*```/.test(line)) { block.closed = true; flush(); }
            else block.lines.push(raw);
            continue;
        }
        let m;
        if (/^\s*```/.test(line)) { flush(); block = { type: "code", lines: [] }; }
        else if (!line.trim()) flush();
        else if ((m = line.match(/^\s{0,3}(#{1,4})\s+(.*)$/))) { flush(); out.push(`<h${m[1].length + 2}>${inline(m[2])}</h${m[1].length + 2}>`); }
        else if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push("<hr>"); }
        else if ((m = line.match(/^\s{0,3}&gt;\s?(.*)$/))) add("quote", m[1]);
        else if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) add("ul", m[1]);
        else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) add("ol", m[1]);
        else add("p", line.trim());
    }
    flush();
    return out.join("");
}

// i18n-skip-start — 관리자 콘솔은 번역하지 않는다 (tools/i18n/check.mjs 가 이 구역을 건너뜀)
// ============================================================
// 관리자 콘솔: 개요 · 사용자 · 공지 · 파일럿 데이터 (관리자에게만)
// ============================================================
let _adminTab = "overview";
let _adminOverview = null;                          // /api/admin/overview 결과 (개요·사용자 탭이 같이 씀)
let _adminUserSort = { key: "created_at", dir: -1 };
let _adminUserQuery = "";
let _adminNotices = [];
let _adminEditingNotice = null;                     // 수정 중인 공지 id (없으면 새 공지)

function openAdminView() {
    document.querySelectorAll(".side-link").forEach(l => l.classList.remove("active"));
    document.getElementById("nav-admin")?.classList.add("active");
    showView("view-admin");
    loadAdminPanel();
    window.scrollTo(0, 0);
}
function adminTab(t) {
    _adminTab = t;
    document.querySelectorAll(".admin-tab").forEach(b => b.classList.toggle("on", b.dataset.atab === t));
    loadAdminPanel(true);
}
// useCache=false (새로고침 버튼) 이면 서버에서 다시 받는다
async function loadAdminPanel(useCache = false) {
    const body = document.getElementById("admin-body");
    if (!body) return;
    if (!useCache) _adminOverview = null;
    body.innerHTML = `<p class="muted">불러오는 중…</p>`;
    try {
        if (_adminTab === "overview" || _adminTab === "users") {
            if (!_adminOverview) _adminOverview = await api("/api/admin/overview");
            if (_adminTab === "overview") body.innerHTML = adminOverviewHTML(_adminOverview);
            else renderAdminUsers();
        } else if (_adminTab === "notices") {
            _adminNotices = (await api("/api/admin/announcements")).announcements || [];
            renderAdminNotices();
        } else {
            body.innerHTML = adminPilotHTML(await api("/api/admin/pilot"));
        }
    } catch (e) {
        body.innerHTML = `<p class="muted">불러오기 실패: ${esc(e.message)}</p>`;
    }
}
const _adminStat = (v, label, sub = "") => `<div><b>${v}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ""}</div>`;

// ---- 개요 ----
// 일별 막대 (한 계열 · 한 색). 막대마다 호버 툴팁, 가장 큰 값만 숫자로 직접 표시.
function adminDailyChart(title, rows, unit) {
    const max = Math.max(1, ...rows.map(r => r.count));
    const total = rows.reduce((a, r) => a + r.count, 0);
    const peak = rows.reduce((a, r) => (r.count > a.count ? r : a), rows[0] || { count: 0 });
    const md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
    const bars = rows.map(r => `<div class="adm-col" data-tip="${md(r.date)} · ${r.count}${unit}">
            ${r === peak && r.count > 0 ? `<em class="adm-peak">${r.count}</em>` : ""}
            <i class="adm-bar" style="height:${(r.count / max) * 100}%"></i>
        </div>`).join("");
    return `<div class="adm-chart">
        <div class="adm-chart-head"><h4>${title}</h4><span class="muted">최근 ${rows.length}일 합계 <b>${total}${unit}</b></span></div>
        <div class="adm-cols" role="img" aria-label="${esc(title)}: 최근 ${rows.length}일 합계 ${total}${unit}">${bars}</div>
        <div class="adm-axis"><span>${rows.length ? md(rows[0].date) : ""}</span><span>${rows.length ? md(rows[rows.length - 1].date) : ""}</span></div>
    </div>`;
}
// 가로 막대 목록 (분포). 라벨 · 값은 글자색, 막대만 색.
function adminHBars(title, items) {
    const max = Math.max(1, ...items.map(i => i.c));
    const rows = items.map(i => `<div class="adm-hrow">
            <span class="adm-hlabel">${esc(i.label)}</span>
            <span class="adm-htrack"><i class="adm-hbar" style="width:${(i.c / max) * 100}%"></i></span>
            <span class="adm-hval">${i.c}</span>
        </div>`).join("");
    return `<div class="adm-chart"><div class="adm-chart-head"><h4>${title}</h4></div>
        ${rows || `<p class="muted">아직 없어요</p>`}</div>`;
}
function adminOverviewHTML(d) {
    const u = d.users, t = d.totals;
    const pct = (a, b) => (b ? Math.round(a / b * 100) + "%" : "—");
    return `
        <h4 class="admin-h">👥 사용자</h4>
        <div class="admin-stats">
            ${_adminStat(u.total, "전체 가입")}
            ${_adminStat(u.verified, "이메일 인증", pct(u.verified, u.total))}
            ${_adminStat(u.new_7d, "최근 7일 가입")}
            ${_adminStat(u.new_30d, "최근 30일 가입")}
            ${_adminStat(u.active_7d, "7일 활성", pct(u.active_7d, u.total))}
            ${_adminStat(u.active_30d, "30일 활성", pct(u.active_30d, u.total))}
        </div>
        <h4 class="admin-h">📚 학습 콘텐츠</h4>
        <div class="admin-stats">
            ${_adminStat(t.wordbooks, "단어장")}
            ${_adminStat(t.words.toLocaleString(), "단어")}
            ${_adminStat(t.exams, "시험지")}
            ${_adminStat(t.attempts, "응시")}
            ${_adminStat(t.avg_score == null ? "—" : t.avg_score + "%", "평균 점수")}
        </div>
        <div class="adm-grid">
            ${adminDailyChart("일별 가입", d.signups_daily || [], "명")}
            ${adminDailyChart("일별 응시", d.attempts_daily || [], "회")}
            ${adminHBars("시험지 형식", (d.formats || []).map(f => ({ label: f.label, c: f.c })))}
            ${adminHBars("단어장 언어", (d.languages || []).map(l => ({ label: langLabel(l.k), c: l.c })))}
        </div>
        <p class="muted adm-note">활성 = 그 기간에 로그인 · 단어장 · 시험지 만들기 · 응시 중 하나라도 한 사용자 · 날짜는 UTC 기준</p>`;
}

// ---- 사용자 ----
const ADMIN_USER_COLS = [
    ["email", "사용자"], ["created_at", "가입일"], ["is_verified", "인증"], ["last_login", "마지막 로그인"],
    ["last_active", "마지막 활동"], ["wordbooks", "단어장"], ["words", "단어"], ["exams", "시험지"],
    ["attempts", "응시"], ["avg_score", "평균"], ["webgpu", "WebGPU"], ["model_loaded", "AI 모델"],
];
function _adminFilteredUsers() {
    const q = _adminUserQuery.trim().toLowerCase();
    const { key, dir } = _adminUserSort;
    return (_adminOverview?.user_list || [])
        .filter(u => !q || (u.email || "").toLowerCase().includes(q) || (u.nickname || "").toLowerCase().includes(q))
        .sort((a, b) => {
            const x = a[key], y = b[key];
            if (x == null && y == null) return 0;
            if (x == null) return 1;                  // 값 없는 사람은 항상 아래로
            if (y == null) return -1;
            return (x > y ? 1 : x < y ? -1 : 0) * dir;
        });
}
function renderAdminUsers() {
    const body = document.getElementById("admin-body");
    const all = _adminOverview?.user_list || [];
    const list = _adminFilteredUsers();
    const yn = v => (v == null ? `<span class="muted">—</span>` : v ? "✅" : "❌");
    const { key, dir } = _adminUserSort;
    const head = ADMIN_USER_COLS.map(([k, label]) =>
        `<th class="sortable${k === key ? " on" : ""}" onclick="adminSortUsers('${k}')">${label}${k === key ? (dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("");
    const rows = list.map(u => `<tr>
            <td><b>${esc(u.nickname || (u.email || "").split("@")[0])}</b><br><span class="muted">${esc(u.email)}</span></td>
            <td>${fmtDay(u.created_at)}</td>
            <td>${u.is_verified ? "✅" : "❌"}</td>
            <td>${u.last_login ? fmtDate(u.last_login) : `<span class="muted">—</span>`}</td>
            <td>${u.last_active ? fmtDate(u.last_active) : `<span class="muted">—</span>`}</td>
            <td>${u.wordbooks}</td><td>${u.words}</td><td>${u.exams}</td><td>${u.attempts}</td>
            <td>${u.avg_score == null ? `<span class="muted">—</span>` : u.avg_score + "%"}</td>
            <td>${yn(u.webgpu)}</td><td>${yn(u.model_loaded)}</td>
        </tr>`).join("");
    body.innerHTML = `
        <div class="adm-toolbar">
            <input type="search" id="admin-user-q" class="settings-input" placeholder="이메일 · 닉네임 검색" value="${esc(_adminUserQuery)}"
                   oninput="_adminUserQuery=this.value; renderAdminUsers()">
            <span class="muted">${list.length} / ${all.length}명</span>
            <button class="btn-mini" onclick="exportAdminUsersCsv()"><span class="ico">${ICONS.download || ""}</span> CSV 내보내기</button>
        </div>
        <div class="admin-table-wrap tall"><table class="admin-table">
            <thead><tr>${head}</tr></thead>
            <tbody>${rows || `<tr><td colspan="${ADMIN_USER_COLS.length}" class="muted">사용자가 없어요</td></tr>`}</tbody>
        </table></div>`;
    // 다시 그려도 검색창 입력이 끊기지 않게 포커스·커서 복원
    const inp = document.getElementById("admin-user-q");
    if (inp && _adminUserQuery) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}
function adminSortUsers(k) {
    _adminUserSort = _adminUserSort.key === k ? { key: k, dir: -_adminUserSort.dir } : { key: k, dir: -1 };
    renderAdminUsers();
}
function exportAdminUsersCsv() {
    const cols = ["id", "email", "nickname", "is_verified", "created_at", "last_login", "last_active",
                  "wordbooks", "words", "exams", "attempts", "avg_score", "webgpu", "model_loaded"];
    const cell = v => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = [cols.join(",")].concat(_adminFilteredUsers().map(u => cols.map(c => cell(u[c])).join(","))).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `voquiz_users_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

// ---- 공지 ----
function renderAdminNotices() {
    const body = document.getElementById("admin-body");
    const editing = _adminNotices.find(n => n.id === _adminEditingNotice) || null;
    const n = editing || { title: "", body: "", level: "info", peek_mode: "first", peek: "", active: 1 };
    const peekMode = NOTICE_PEEK_MODES[n.peek_mode] ? n.peek_mode : "first";
    const levelBtns = Object.entries(NOTICE_LEVELS).map(([k, label]) =>
        `<label><input type="radio" name="ann-level" value="${k}" ${n.level === k ? "checked" : ""} onchange="adminNoticePreview()"><span>${label}</span></label>`).join("");
    const peekBtns = Object.entries(NOTICE_PEEK_MODES).map(([k, label]) =>
        `<label><input type="radio" name="ann-peek-mode" value="${k}" ${peekMode === k ? "checked" : ""} onchange="adminNoticePreview()"><span>${label}</span></label>`).join("");
    const rows = _adminNotices.map(a => `<div class="ann-item${a.active ? "" : " off"}">
            <div class="ann-main">${noticeRowHTML(a, true)}</div>
            <div class="ann-acts">
                <span class="ann-state">${a.active ? "게시 중" : "숨김"} · ${["en", "zh"].filter(l => (a.i18n || {})[l]).map(l => l.toUpperCase()).join(" ") || "번역 없음"}</span>
                <button class="btn-mini" onclick="adminToggleNotice(${a.id}, ${a.active ? "false" : "true"})">${a.active ? "숨기기" : "게시하기"}</button>
                <button class="btn-mini" onclick="adminEditNotice(${a.id})">수정</button>
                <button class="btn-mini danger" onclick="adminDeleteNotice(${a.id})">삭제</button>
            </div>
        </div>`).join("");
    body.innerHTML = `
        <div class="ann-form">
            <h4 class="admin-h" style="margin-top:4px">${editing ? "공지 수정" : "새 공지"}</h4>
            <input type="text" id="ann-title" class="settings-input" maxlength="80" placeholder="제목 (한 줄, 80자 이하)" value="${esc(n.title)}" oninput="adminNoticePreview()">
            <textarea id="ann-body" class="settings-input" rows="8" maxlength="5000" placeholder="내용 (선택 · 마크다운 지원 · 대시보드에서 누르면 팝업으로 전체가 보여요)" oninput="adminNoticePreview()">${esc(n.body || "")}</textarea>
            <div class="ann-md-help muted"><b>마크다운</b> # 제목 · **굵게** · *기울임* · ~~취소선~~ · \`코드\` · - 목록 · 1. 목록 · &gt; 인용 · --- 구분선 · [글자](https://주소)</div>
            <div class="ann-row">
                <span class="wz-seg"><span class="muted">접혔을 때</span>${peekBtns}</span>
            </div>
            <input type="text" id="ann-peek" class="settings-input${peekMode === "custom" ? "" : " hidden"}" maxlength="120" placeholder="접힌 줄에 제목 옆으로 보일 한 줄 (120자 이하)" value="${esc(n.peek || "")}" oninput="adminNoticePreview()">
            <div class="ann-row">
                <span class="wz-seg"><span class="muted">종류</span>${levelBtns}</span>
                <label class="pdf-check"><input type="checkbox" id="ann-active" ${n.active ? "checked" : ""}> 바로 게시</label>
                <span class="ann-btns">
                    ${editing ? `<button class="btn-ghost" onclick="adminEditNotice(null)">취소</button>` : ""}
                    <button class="btn-primary" id="ann-save-btn" style="width:auto" onclick="adminSaveNotice()">${editing ? "수정 저장" : "공지 올리기"}</button>
                </span>
            </div>
            <details class="ann-tr" id="ann-tr"${n.i18n && (n.i18n.en || n.i18n.zh) ? " open" : ""}>
                <summary>번역 (영어 · 중국어) <span class="muted">· 비워 두면 저장할 때 AI가 채워요 · 틀렸으면 여기서 직접 고치세요</span></summary>
                ${["en", "zh"].map(l => {
                    const t = (n.i18n || {})[l] || {};
                    return `<div class="ann-tr-lang">
                        <b class="ann-tr-name">${l === "en" ? "English" : "中文"}</b>
                        <input type="text" class="settings-input" id="ann-tr-${l}-title" maxlength="200" placeholder="제목" value="${esc(t.title || "")}" oninput="_annTrTouched = true">
                        <input type="text" class="settings-input${peekMode === "custom" ? "" : " hidden"}" id="ann-tr-${l}-peek" maxlength="300" placeholder="접힌 줄 한 줄" value="${esc(t.peek || "")}" oninput="_annTrTouched = true">
                        <textarea class="settings-input" id="ann-tr-${l}-body" rows="4" maxlength="10000" placeholder="내용" oninput="_annTrTouched = true">${esc(t.body || "")}</textarea>
                    </div>`;
                }).join("")}
                <div class="ann-tr-acts">
                    <button type="button" class="btn-ghost" id="ann-tr-btn" onclick="adminTranslateNotice()">AI로 다시 번역</button>
                    <button type="button" class="btn-ghost" onclick="adminClearNoticeTr()">번역 비우기</button>
                </div>
            </details>
            <div class="ann-preview-label muted">대시보드 미리보기 · 접힌 줄 (누르면 팝업으로 열려요)</div>
            <div id="ann-preview" class="dash-notices"></div>
            <div class="ann-preview-label muted">팝업 본문 미리보기</div>
            <div id="ann-preview-body" class="ann-preview-body notice-md"></div>
        </div>
        <h4 class="admin-h">올린 공지 <span class="muted" style="font-weight:400">· 대시보드에는 게시 중인 최신 3개만 보여요 · 줄을 누르면 팝업으로 보여요</span></h4>
        <div class="ann-list">${rows || `<p class="muted">아직 공지가 없어요</p>`}</div>`;
    // 번역이 어떤 한국어에서 나왔는지 기억해 둔다 → 한국어를 고쳤는데 번역은 안 건드렸으면 저장할 때 다시 번역
    _annTrSource = JSON.stringify(_noticeKo());
    _annTrTouched = false;
    adminNoticePreview();
}

// ---- 공지 번역 칸 (영어 · 중국어) ----
let _annTrSource = "";     // 번역 칸이 채워질 때의 한국어 (제목 · 본문 · 접힌 줄)
let _annTrTouched = false; // 관리자가 번역 칸을 직접 고쳤는지
function _noticeKo() {
    const f = _adminNoticeForm();
    return { title: f.title, body: f.body, peek: f.peek_mode === "custom" ? f.peek : "" };
}
function _readNoticeTr() {
    const out = {};
    for (const l of ["en", "zh"]) {
        const v = (k) => (document.getElementById(`ann-tr-${l}-${k}`)?.value || "").trim();
        if (v("title")) out[l] = { title: v("title"), peek: v("peek"), body: v("body") };
    }
    return out;
}
function _fillNoticeTr(tr) {
    for (const l of ["en", "zh"]) for (const k of ["title", "peek", "body"]) {
        const el = document.getElementById(`ann-tr-${l}-${k}`);
        if (el) el.value = ((tr || {})[l] || {})[k] || "";
    }
}
function adminClearNoticeTr() {
    _fillNoticeTr({});
    _annTrTouched = true;  // 비운 채로 저장하면 그때 AI 가 다시 채운다
}
// 이 기기의 AI 로 번역해서 칸을 채운다. 성공하면 true
async function adminTranslateNotice() {
    if (!isOnDeviceReady()) { toastErr("이 기기에 온디바이스 AI가 없어요. 설정에서 모델을 받거나, 번역 칸에 직접 써 주세요."); return false; }
    const ko = _noticeKo();
    if (!ko.title) { toastErr("제목을 먼저 입력하세요."); return false; }
    const btns = [document.getElementById("ann-tr-btn"), document.getElementById("ann-save-btn")];
    const labels = btns.map(b => b && b.textContent);
    btns.forEach(b => { if (b) { b.disabled = true; b.textContent = "영어 · 중국어로 번역 중…"; } });
    try {
        const tr = await window.OnDevice.translateNotice(ko);
        _fillNoticeTr(tr);
        document.getElementById("ann-tr").open = true;
        _annTrSource = JSON.stringify(ko);
        _annTrTouched = false;
        const miss = ["en", "zh"].filter(l => !tr[l]);
        if (miss.length) toastErr(`번역 실패: ${miss.join(", ")} · 칸에 직접 써 주세요`);
        return !miss.length;
    } catch (e) {
        console.error("공지 번역 실패:", e);
        toastErr("번역에 실패했어요. 번역 칸에 직접 써 주세요.");
        return false;
    } finally {
        btns.forEach((b, i) => { if (b) { b.disabled = false; b.textContent = labels[i]; } });
    }
}
function _adminNoticeForm() {
    return {
        title: document.getElementById("ann-title").value.trim(),
        body: document.getElementById("ann-body").value.trim(),
        level: document.querySelector('input[name="ann-level"]:checked')?.value || "info",
        peek_mode: document.querySelector('input[name="ann-peek-mode"]:checked')?.value || "first",
        peek: document.getElementById("ann-peek").value.trim(),
        active: document.getElementById("ann-active").checked,
    };
}
function adminNoticePreview() {
    const box = document.getElementById("ann-preview");
    if (!box) return;
    const f = _adminNoticeForm();
    document.getElementById("ann-peek").classList.toggle("hidden", f.peek_mode !== "custom");
    ["en", "zh"].forEach(l => document.getElementById(`ann-tr-${l}-peek`)?.classList.toggle("hidden", f.peek_mode !== "custom"));
    box.innerHTML = noticeRowHTML({ ...f, title: f.title || "제목을 입력하세요", created_at: new Date().toISOString() }, true);
    const pb = document.getElementById("ann-preview-body");
    pb.innerHTML = f.body ? noticeMdToHtml(f.body) : `<p class="muted">내용 없음 (팝업에는 제목만 보여요)</p>`;
}
async function adminSaveNotice() {
    const f = _adminNoticeForm();
    if (!f.title) return toastErr("제목을 입력하세요.");
    if (f.peek_mode === "custom" && !f.peek) return toastErr("접힌 줄에 보일 한 줄을 입력하세요.");
    // 영어 · 중국어 번역: 번역 칸에 있는 그대로 저장한다 (관리자가 고친 번역 우선).
    // 칸이 비었거나, 한국어를 고쳤는데 번역 칸은 안 건드렸으면 → 이 기기의 AI 로 다시 번역해서 채운 뒤 저장
    const stale = JSON.stringify(_noticeKo()) !== _annTrSource && !_annTrTouched;
    const empty = !Object.keys(_readNoticeTr()).length;
    if (empty || stale) {
        if (isOnDeviceReady()) await adminTranslateNotice();
        else if (stale) { _fillNoticeTr({}); toast("한국어가 바뀌어서 예전 번역은 지웠어요. 이 기기에 AI가 없어 번역 없이 저장해요."); }
        else toast("이 기기에 온디바이스 AI가 없어서 번역 없이 저장해요. (번역 칸에 직접 쓸 수도 있어요)");
    }
    f.i18n = _readNoticeTr();   // 빈 언어는 빠진다 → 그 언어 화면엔 한국어 원문
    try {
        if (_adminEditingNotice) await api(`/api/admin/announcements/${_adminEditingNotice}`, { method: "PATCH", body: f });
        else await api("/api/admin/announcements", { method: "POST", body: f });
        toast(_adminEditingNotice ? "공지를 수정했어요." : (f.active ? "공지를 올렸어요." : "공지를 숨김 상태로 저장했어요."), "success");
        _adminEditingNotice = null;
        loadAdminPanel(true);
    } catch (e) { toastErr(_t(e.message)); }
}
function adminEditNotice(id) {
    _adminEditingNotice = id;
    renderAdminNotices();
    if (id) document.getElementById("ann-title")?.focus();
}
async function adminToggleNotice(id, active) {
    try { await api(`/api/admin/announcements/${id}`, { method: "PATCH", body: { active } }); loadAdminPanel(true); }
    catch (e) { toastErr(_t(e.message)); }
}
async function adminDeleteNotice(id) {
    const a = _adminNotices.find(x => x.id === id);
    if (!await appConfirm(`"${a ? a.title : ""}" 공지를 삭제할까요?`, { title: "공지 삭제", okText: "삭제" })) return;
    try {
        await api(`/api/admin/announcements/${id}`, { method: "DELETE" });
        if (_adminEditingNotice === id) _adminEditingNotice = null;
        loadAdminPanel(true);
    } catch (e) { toastErr(_t(e.message)); }
}

// ---- 파일럿 데이터 (채점 모드 분포 · 온디바이스 성공률 · 기기) ----
function adminPilotHTML(d) {
    const dev = d.device || {};
    const modeStr = Object.entries(d.modes || {}).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—";
    const devRows = (dev.list || []).map(x => `
        <tr><td>${esc((x.email || "").split("@")[0])}</td>
            <td>${x.webgpu == null ? "—" : (x.webgpu ? "✅" : "❌")}</td>
            <td>${x.model_loaded == null ? "—" : (x.model_loaded ? "✅" : "❌")}</td>
            <td>${x.load_ms ? Math.round(x.load_ms / 1000) + "초" : "—"}</td>
            <td class="muted">${esc((x.user_agent || "").slice(0, 55))}</td></tr>`).join("");
    const perRows = (d.per_participant || []).map(p => `
        <tr><td>${esc((p.email || "").split("@")[0])}</td>
            <td>${p.attempts}</td><td>${p.ondevice || 0}</td><td>${p.fallback || 0}</td>
            <td>${p.avg_score == null ? "—" : p.avg_score + "%"}</td></tr>`).join("");
    return `
        <div class="admin-stats">
            ${_adminStat(d.participants, "참가자")}
            ${_adminStat(d.total_attempts, "총 응시")}
            ${_adminStat(d.written_attempts, "주관식 응시")}
            ${_adminStat(d.ondevice_rate == null ? "—" : d.ondevice_rate + "%", "온디바이스 성공률")}
            ${_adminStat(d.fallback, "문자열 비교 폴백")}
        </div>

        <h4 class="admin-h">📱 기기 · 접근성 <span class="muted" style="font-weight:400">— IRR '접근 격차' 실증</span></h4>
        <div class="admin-stats">
            ${_adminStat(dev.total || 0, "기록된 기기")}
            ${_adminStat((dev.webgpu_yes || 0) + " / " + (dev.total || 0), "WebGPU 지원")}
            ${_adminStat((dev.loaded_yes || 0) + " / " + (dev.total || 0), "모델 로딩 성공")}
            ${_adminStat(dev.avg_load_s == null ? "—" : dev.avg_load_s + "초", "평균 로딩")}
        </div>
        <div class="admin-table-wrap"><table class="admin-table">
            <thead><tr><th>참가자</th><th>WebGPU</th><th>로딩</th><th>시간</th><th>브라우저/OS</th></tr></thead>
            <tbody>${devRows || `<tr><td colspan="5" class="muted">기기 기록 없음</td></tr>`}</tbody>
        </table></div>

        <h4 class="admin-h">👥 참가자별 <span class="muted" style="font-weight:400">· 모드 분포: ${esc(modeStr)}</span></h4>
        <div class="admin-table-wrap"><table class="admin-table">
            <thead><tr><th>참가자</th><th>응시</th><th>온디바이스</th><th>폴백</th><th>평균</th></tr></thead>
            <tbody>${perRows || `<tr><td colspan="5" class="muted">응시 없음</td></tr>`}</tbody>
        </table></div>`;
}

// i18n-skip-end
// ===== AI 튜터 (온디바이스 채팅) ===== → chat.js

// 아주 가벼운 마크다운 → HTML (먼저 HTML 이스케이프 후 적용, XSS 방지)
function mdToHtml(md) {
    let h = esc(md || "");
    h = h.replace(/`([^`]+)`/g, "<code>$1</code>");          // `코드`
    h = h.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>"); // **굵게**
    h = h.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");  // *기울임*
    const lines = h.split("\n");
    let out = "", ul = false, ol = false;
    const closeLists = () => { if (ul) { out += "</ul>"; ul = false; } if (ol) { out += "</ol>"; ol = false; } };
    for (const line of lines) {
        const mUl = line.match(/^\s*[-*]\s+(.*)$/);
        const mOl = line.match(/^\s*\d+\.\s+(.*)$/);
        if (mUl) { if (ol) { out += "</ol>"; ol = false; } if (!ul) { out += "<ul>"; ul = true; } out += `<li>${mUl[1]}</li>`; }
        else if (mOl) { if (ul) { out += "</ul>"; ul = false; } if (!ol) { out += "<ol>"; ol = true; } out += `<li>${mOl[1]}</li>`; }
        else { closeLists(); if (line.trim()) out += `<div>${line}</div>`; }
    }
    closeLists();
    return out;
}
function closeProfile(e) {
    if (e && e.target !== e.currentTarget && e.type === "click" && e.target.closest(".modal-card")) return;
    document.getElementById("profile-modal").classList.add("hidden");
}


async function saveProfile() {
    const nickname = document.getElementById("profile-nickname").value.trim();
    if (!nickname) return toastErr(_t("닉네임을 입력하세요."));
    try {
        await api("/api/profile", { method: "POST", body: { nickname } });
        CURRENT_USER.nickname = nickname;
        renderUserChip();
        const greet = document.getElementById("dash-greeting");
        if (greet) greet.innerHTML = pickGreeting();
        closeEditProfile();
        toast(_t("프로필이 저장되었어요."), "success");
    } catch (e) { toast(_t(e.message), "error"); }
}

// 파일 선택 → 크롭 모달 열기 (직접 업로드 대신 편집 단계 추가)
function uploadAvatar() {
    const input = document.getElementById("avatar-input");
    const file = input.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toastErr(_t("이미지가 너무 큽니다 (8MB 이하).")); input.value = ""; return; }
    const reader = new FileReader();
    reader.onload = e => openCrop(e.target.result);
    reader.readAsDataURL(file);
    input.value = "";
}

// ---- 크롭/리사이즈 ----
let cropState = { img: null, scale: 1, minScale: 1, x: 0, y: 0, dragging: false, lastX: 0, lastY: 0 };

function openCrop(src) {
    const img = new Image();
    img.onload = () => {
        const c = document.getElementById("crop-canvas");
        const size = c.width; // 280
        cropState.img = img;
        cropState.minScale = Math.max(size / img.width, size / img.height);
        cropState.scale = cropState.minScale;
        cropState.x = (size - img.width * cropState.scale) / 2;
        cropState.y = (size - img.height * cropState.scale) / 2;
        document.getElementById("crop-zoom").value = 1;
        drawCrop();
        document.getElementById("crop-modal").classList.remove("hidden");
    };
    img.src = src;
}
function closeCrop() { document.getElementById("crop-modal").classList.add("hidden"); }

function drawCrop() {
    const c = document.getElementById("crop-canvas");
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    const im = cropState.img;
    ctx.drawImage(im, cropState.x, cropState.y, im.width * cropState.scale, im.height * cropState.scale);
}
function clampCrop() {
    const size = document.getElementById("crop-canvas").width;
    const w = cropState.img.width * cropState.scale, h = cropState.img.height * cropState.scale;
    cropState.x = Math.min(0, Math.max(size - w, cropState.x));
    cropState.y = Math.min(0, Math.max(size - h, cropState.y));
}
function cropZoom() {
    const zoom = parseFloat(document.getElementById("crop-zoom").value);
    const size = document.getElementById("crop-canvas").width;
    const newScale = cropState.minScale * zoom;
    const cx = size / 2, cy = size / 2, ratio = newScale / cropState.scale;
    cropState.x = cx - (cx - cropState.x) * ratio;
    cropState.y = cy - (cy - cropState.y) * ratio;
    cropState.scale = newScale;
    clampCrop();
    drawCrop();
}

function setupCrop() {
    const c = document.getElementById("crop-canvas");
    const factor = () => c.width / c.getBoundingClientRect().width;
    c.addEventListener("pointerdown", e => {
        cropState.dragging = true; cropState.lastX = e.clientX; cropState.lastY = e.clientY;
        c.setPointerCapture(e.pointerId);
    });
    c.addEventListener("pointermove", e => {
        if (!cropState.dragging) return;
        const f = factor();
        cropState.x += (e.clientX - cropState.lastX) * f;
        cropState.y += (e.clientY - cropState.lastY) * f;
        cropState.lastX = e.clientX; cropState.lastY = e.clientY;
        clampCrop(); drawCrop();
    });
    c.addEventListener("pointerup", () => cropState.dragging = false);
    c.addEventListener("pointercancel", () => cropState.dragging = false);
    document.getElementById("crop-zoom").addEventListener("input", cropZoom);
}

async function applyCrop() {
    const c = document.getElementById("crop-canvas");
    const size = c.width, out = 256, r = out / size;
    const canvas = document.createElement("canvas");
    canvas.width = out; canvas.height = out;
    const ctx = canvas.getContext("2d");
    const im = cropState.img;
    ctx.drawImage(im, cropState.x * r, cropState.y * r, im.width * cropState.scale * r, im.height * cropState.scale * r);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    try {
        const res = await api("/api/profile/avatar-crop", { method: "POST", body: { avatar: dataUrl } });
        CURRENT_USER.avatar = res.avatar;
        document.getElementById("profile-avatar").innerHTML = `<img src="${res.avatar}" alt="">`;
        renderUserChip();
        closeCrop();
    } catch (e) { toastErr(_t(e.message)); }
}

// ---- 학부모 리포트 공유 ----
let _sharePath = null;
function showShare(path) {
    _sharePath = path || null;
    const active = document.getElementById("share-active");
    const inactive = document.getElementById("share-inactive");
    const status = document.getElementById("share-status");
    if (!active) return;
    if (path) {
        document.getElementById("share-url").value = location.origin + path;
        active.classList.remove("hidden");
        inactive.classList.add("hidden");
        if (status) { status.textContent = _t("공유 중"); status.className = "share-status on"; }
    } else {
        active.classList.add("hidden");
        inactive.classList.remove("hidden");
        if (status) { status.textContent = _t("공유 안 함"); status.className = "share-status off"; }
    }
}
async function downloadShareReport() {
    await downloadPdf("/api/report/pdf", _t("학습리포트") + ".pdf", { lang: I18N.lang });
}
async function loadShare() {
    try {
        const r = await api("/api/report/share");
        showShare(r.path);
    } catch (e) { showShare(null); }
}
async function createShare() {
    try {
        const r = await api("/api/report/share", { method: "POST" });
        showShare(r.path);
    } catch (e) { toastErr(_t(e.message)); }
}
async function revokeShare() {
    if (!await showConfirm(_t("공유 중단"), _t("공유를 중단할까요?\n기존 링크는 더 이상 열리지 않습니다."), { okText: _t("공유 중단"), danger: true })) return;
    try {
        await api("/api/report/share", { method: "DELETE" });
        showShare(null);
    } catch (e) { toastErr(_t(e.message)); }
}
function copyShare() {
    const input = document.getElementById("share-url");
    input.select();
    navigator.clipboard?.writeText(input.value).then(
        () => toast(_t("링크를 복사했어요!"), "success"),
        () => { document.execCommand("copy"); toast(_t("링크를 복사했어요!"), "success"); }
    );
}

async function resetStats() {
    if (!await showConfirm(_t("통계 초기화"), _t("정말 통계를 초기화할까요?\n응시 기록과 복습 숙련도가 모두 삭제됩니다.\n(단어장·시험지는 유지)"), { okText: _t("초기화"), danger: true })) return;
    try {
        await api("/api/stats/reset", { method: "POST" });
        toast(_t("통계가 초기화되었습니다."), "success");
        document.getElementById("profile-modal").classList.add("hidden");
        goDashboard();
    } catch (e) { toastErr(_t(e.message)); }
}


// ---- 비밀번호 변경 (설정) ----
function checkPwChangeRules() {
    const pw = document.getElementById("pw-new").value;
    const rules = {
        len: pw.length >= 6 && pw.length <= 15,
        alpha: /[A-Za-z]/.test(pw),
        num: /[0-9]/.test(pw),
        special: /[^A-Za-z0-9]/.test(pw),
    };
    document.querySelectorAll("#pw-change-rules li").forEach(li =>
        li.classList.toggle("ok", rules[li.dataset.rule]));
    return Object.values(rules).every(Boolean);
}

async function changePassword() {
    const cur = document.getElementById("pw-current").value;
    const nw = document.getElementById("pw-new").value;
    const cf = document.getElementById("pw-confirm").value;
    if (!cur || !nw) return toastErr(_t("현재 비밀번호와 새 비밀번호를 입력하세요."));
    if (!checkPwChangeRules()) return toastErr(_t("새 비밀번호가 요구사항을 충족하지 않습니다."));
    if (nw !== cf) return toastErr(_t("새 비밀번호 확인이 일치하지 않습니다."));
    try {
        await api("/api/profile/password", { method: "POST", body: { current: cur, new: nw } });
        document.getElementById("pw-current").value = "";
        document.getElementById("pw-new").value = "";
        document.getElementById("pw-confirm").value = "";
        checkPwChangeRules();
        toast(_t("비밀번호가 변경되었어요."), "success");
    } catch (e) { toastErr(_t(e.message)); }
}

// 회원가입 비밀번호 규칙 실시간 표시
function checkPwRules() {
    const pw = document.getElementById("signup-password").value;
    const rules = {
        len: pw.length >= 6 && pw.length <= 15,
        alpha: /[A-Za-z]/.test(pw),
        num: /[0-9]/.test(pw),
        special: /[^A-Za-z0-9]/.test(pw),
    };
    document.querySelectorAll("#pw-rules li").forEach(li => {
        li.classList.toggle("ok", rules[li.dataset.rule]);
    });
    return Object.values(rules).every(Boolean);
}

// ============================================================
// UI 헬퍼 — 토스트 & 입력 모달
// ============================================================
// 에러/안내용 팝업 토스트 (기존 alert 대체)
// ===== 앱 내 확인/알림 팝업 (브라우저 기본 alert/confirm 대체) =====
let _appModalCb = null;
let _appModalPrompt = false;
function _appModalResolve(v) {
    const inp = document.getElementById("app-modal-input");
    let result = v;
    if (_appModalPrompt) result = v ? inp.value.trim() : null;   // 프롬프트: 확인→입력값, 취소→null
    document.getElementById("app-modal").classList.add("hidden");
    inp.style.display = "none"; _appModalPrompt = false;
    const cb = _appModalCb; _appModalCb = null;
    if (cb) cb(result);
}
function _appModalOpen({ title, message, okText, cancelText, prompt, promptValue, placeholder }) {
    return new Promise(resolve => {
        _appModalCb = resolve; _appModalPrompt = !!prompt;
        const t = document.getElementById("app-modal-title");
        t.textContent = title || ""; t.style.display = title ? "" : "none";
        document.getElementById("app-modal-msg").textContent = message || "";
        const inp = document.getElementById("app-modal-input");
        if (prompt) {
            inp.style.display = ""; inp.value = promptValue || ""; inp.placeholder = placeholder || "";
            setTimeout(() => { inp.focus(); inp.select(); }, 50);
        } else inp.style.display = "none";
        document.getElementById("app-modal-ok").textContent = okText || _t("확인");
        const cancel = document.getElementById("app-modal-cancel");
        cancel.textContent = cancelText || _t("취소");
        cancel.style.display = (cancelText === null) ? "none" : "";
        document.getElementById("app-modal").classList.remove("hidden");
    });
}
function appConfirm(message, o = {}) { return _appModalOpen({ message, title: o.title, okText: o.okText, cancelText: o.cancelText }); }
function appAlert(message, o = {}) { return _appModalOpen({ message, title: o.title, okText: o.okText, cancelText: null }); }
function appPrompt(message, promptValue = "", o = {}) { return _appModalOpen({ message, title: o.title, okText: o.okText || _t("저장"), promptValue, placeholder: o.placeholder, prompt: true }); }

function toastErr(msg) { toast(msg, "error"); }

// ---- 확인 팝업 모달 (기존 confirm 대체) ----
let _confirmResolve = null;
function showConfirm(title, message, { okText = _t("확인"), danger = false } = {}) {
    return new Promise(resolve => {
        document.getElementById("cm-title").textContent = title;
        document.getElementById("cm-msg").textContent = message;
        const ok = document.getElementById("cm-ok");
        ok.textContent = okText;
        ok.className = danger ? "btn-danger" : "btn-primary";
        _confirmResolve = resolve;
        document.getElementById("confirm-modal").classList.remove("hidden");
    });
}
function _finishConfirm(result) {
    document.getElementById("confirm-modal").classList.add("hidden");
    const r = _confirmResolve; _confirmResolve = null;
    if (r) r(result);
}
function cancelConfirmModal(e) {
    if (e && e.target !== e.currentTarget) return;
    _finishConfirm(false);
}
function okConfirmModal() { _finishConfirm(true); }

function toast(msg, type = "info") {
    const c = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast " + type;
    el.textContent = msg;
    c.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); }, 2800);
}


// ============================================================
// 유틸
// ============================================================
function esc(s) {
    return String(s == null ? "" : s)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// 인라인 onclick 핸들러에 문자열을 안전하게 넣기 위한 JS 리터럴 인코딩
function jsStr(s) {
    return JSON.stringify(String(s == null ? "" : s)).replace(/</g, "\\u003c");
}
// 객체/배열을 작은따옴표 HTML 속성 안 인라인 핸들러에 안전하게 넣기
function jsAttr(obj) {
    return JSON.stringify(obj)
        .replace(/&/g, "&amp;").replace(/</g, "\\u003c")
        .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const LANG_LABELS = { en: "🇺🇸 영어", zh: "🇨🇳 중국어", ja: "🇯🇵 일본어", es: "🇪🇸 스페인어", fr: "🇫🇷 프랑스어", de: "🇩🇪 독일어" };   // i18n-ok: langLabel 이 _t
function langLabel(lang) { return _t(LANG_LABELS[lang] || "🇺🇸 영어"); }   // i18n-ok
function fmtDate(iso) {
    try {
        const d = new Date(iso);
        const p = n => String(n).padStart(2, "0");
        return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    } catch (e) { return iso; }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 단어 뜻 언어 기본값: 화면 언어와 같게 (뜻 언어 선택지 ko · en · ja · zh 안에 있다)
function defaultMeaningLang() { return ["ko", "en", "zh"].includes(I18N.lang) ? I18N.lang : "ko"; }

// ---------- 부팅 ----------
document.addEventListener("DOMContentLoaded", () => {
    // 화면 언어: 글자 번역은 아이콘을 채우기 전에 (data-i18n-html 키가 원본 HTML 과 같아야 한다)
    I18N.translateDom(document.body);
    document.querySelectorAll("[data-lang-menu]").forEach(el => { el.innerHTML = I18N.segHTML(); });
    applyIcons();
    initTheme();
    updateModeStatus();
    setupUploadArea();
    setupCrop();
    init();
    // Enter 키로 로그인/인증 편의
    document.getElementById("login-password").addEventListener("keydown", e => { if (e.key === "Enter") doLogin(); });
    document.getElementById("verify-code").addEventListener("keydown", e => { if (e.key === "Enter") doVerify(); });
});
