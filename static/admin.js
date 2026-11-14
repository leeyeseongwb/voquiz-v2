/* ============================================================
   VoQuiz 소개 사이트 — 관리자 편집 모드
   ------------------------------------------------------------
   · 하단 "관리자" 링크 → 비밀번호 로그인 → 편집 툴바
   · 소식(뉴스) 추가 / 편집 / 삭제 / 순서 변경
   · 주요 문구 인라인 편집 (제목·소개글)
   · 변경사항은 이 브라우저(localStorage)에 저장되고,
     "내보내기"로 모든 방문자에게 반영할 index.html 파일을 받습니다.
   ------------------------------------------------------------
   ⚠️ 정적 사이트라 완벽한 보안은 아닙니다(편집 UI를 가리는 용도).
   ============================================================ */

// ▼▼▼ 관리자 비밀번호 — 원하는 값으로 바꾸세요 ▼▼▼
const ADMIN_PW = "voquiz2026";
// ▲▲▲                                       ▲▲▲

const LS_NEWS = "vs_news";      // 소식 배열(override)
const LS_TEXT = "vs_text";      // 문구 override {key: html}
const SS_AUTH = "vs_admin";     // 로그인 세션 플래그
const LS_I18N = "vs_i18n";      // 관리자가 고치거나 AI 로 채운 번역 {한국어: [English, 中文]}

/* ---------- 기본 소식(현재 사이트에 실린 카드들) ---------- */
const DEFAULT_NEWS = [
    { emoji: "🔓", label: "가입", sublabel: "누구나", visual: "v6", tag: "업데이트", hot: true,
      title: "이제 누구나 가입할 수 있어요",
      body: "비공개 베타를 마치고 가입 키 없이 누구나 가입할 수 있게 됐어요. 이메일로 받은 인증 코드 6자리만 입력하면 바로 시작해요.",
      date: "2026.11.06" },
    { emoji: "✍️", label: "예문", sublabel: "AI 첨삭", visual: "v1", tag: "신규", hot: true,
      title: "AI 예문 첨삭, 이제 기기 안에서",
      body: "플래시카드를 뒤집고 예문을 쓰면 기기 안의 AI가 용법이 맞는지 짚어주고 자연스러운 문장으로 고쳐줘요. 시험지 PDF도 최대 4단 표 레이아웃으로 촘촘하게 뽑을 수 있어요.",
      date: "2026.11.06" },
    { emoji: "🎯", label: "시험", sublabel: "TOEFL · SAT", visual: "v2", tag: "신규", hot: true,
      title: "TOEFL·SAT 실전 형식이 나왔어요",
      body: "2026 개정 TOEFL 'Complete the Words'(난이도 3단계)와 Digital SAT 'Words in Context'(빈칸·밑줄) 형식을 내 단어로 만들어요. AI가 쓴 문단을 코드가 검사해 믿을 수 있는 문항만 남겨요.",
      date: "2026.11.05" },
    { emoji: "✅", label: "채점", sublabel: "뜻으로 채점", visual: "v4", tag: "업데이트", hot: false,
      title: "주관식을 뜻으로 채점해요",
      body: "객관식과 빈 답은 코드가 바로, 주관식은 기기 안의 AI가 뜻을 보고 채점해요. AI를 쓸 수 없을 땐 글자 비교로 먼저 채점하고, 나중에 'AI로 다시 채점'할 수 있어요.",
      date: "2026.10.29" },
    { emoji: "🧠", label: "v2", sublabel: "온디바이스", visual: "v3", tag: "업데이트", hot: false,
      title: "VoQuiz v2 — 모든 AI가 기기 안으로",
      body: "단어 추출·문제 생성·채점·튜터를 브라우저 안의 Gemma 4가 맡아요. 단어장은 영어·중국어·일본어·스페인어·프랑스어·독일어 6개 언어, AI 튜터는 새 전체 화면과 생각 모드를 갖췄어요.",
      date: "2026.10.26" },
    { emoji: "🎮", label: "학습", sublabel: "8가지 모드", visual: "v7", tag: "신규", hot: false,
      title: "학습 모드가 8가지로",
      body: "가리고 외우기·받아쓰기·스피드 퀴즈·스펠링·예문 채우기까지. 단어를 여러 각도로 손에 익히세요.",
      date: "2026.07.22" },
    { emoji: "👪", label: "리포트", sublabel: "링크 공유", visual: "v4", tag: "업데이트", hot: false,
      title: "학부모 리포트 공유 링크",
      body: "읽기전용 링크 하나로 진도·점수 추이를 공유하세요. 로그인 없이 열립니다.",
      date: "2026.07.02" },
];

const VISUALS = ["v1", "v2", "v3", "v4", "v5", "v6", "v7"];
// 화면 언어: 방문자에게 보이는 소식 글자를 사전으로 바꾼다 (static/i18n). 관리자 편집 중에는 한국어라 그대로
const tx = (s) => (window.I18N && s ? I18N.t(String(s)) : s);
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---------- 간단한 마크다운 → HTML ----------
   지원: 제목(#~######), 굵게, 기울임, 인라인 코드, 링크,
   글머리 목록, 번호 목록, 인용(>), 구분선(---),
   빈 줄 = 문단 구분, 단일 줄바꿈 = 줄바꿈(br). */
function mdSafeUrl(u) {
    return /^(https?:|mailto:|#|\/)/i.test(u.trim()) ? u.trim() : "#";
}
function mdInline(s) {
    s = esc(s);   // 먼저 HTML escape (마크다운 토큰 *, `, [ 는 그대로 남음)
    s = s.replace(/`([^`]+)`/g, (m, c) => `<code>${c}</code>`);
    // 이미지 ![alt](url) — 링크보다 먼저 처리 (data:image / http / 상대경로 허용)
    s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt, u) =>
        /^(https?:\/\/|data:image\/|\/)/i.test(u.trim()) ? `<img src="${u.trim()}" alt="${alt}" loading="lazy">` : m);
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, u) => `<a href="${mdSafeUrl(u)}" target="_blank" rel="noopener">${t}</a>`);
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    s = s.replace(/_([^_\n]+)_/g, "<em>$1</em>");
    return s;
}
const BLOCK_START = /^(#{1,6}\s|\s*>|\s*[-*+]\s|\s*\d+\.\s|\s*(---|\*\*\*|___)\s*$)/;
function mdToHtml(src) {
    // 원본 줄에서 블록을 판별하고(esc 전), 텍스트는 mdInline 에서 escape 한다.
    const lines = String(src || "").replace(/\r\n/g, "\n").split("\n");
    const out = []; let i = 0;
    const blank = (l) => !l.trim();
    while (i < lines.length) {
        const l = lines[i];
        if (blank(l)) { i++; continue; }
        let h = l.match(/^(#{1,6})\s+(.*)$/);
        if (h) { const lvl = Math.min(6, h[1].length + 2); out.push(`<h${lvl}>${mdInline(h[2])}</h${lvl}>`); i++; continue; }
        if (/^\s*(---|\*\*\*|___)\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
        if (/^\s*>\s?/.test(l)) { const b = []; while (i < lines.length && /^\s*>\s?/.test(lines[i])) { b.push(mdInline(lines[i].replace(/^\s*>\s?/, ""))); i++; } out.push(`<blockquote>${b.join("<br>")}</blockquote>`); continue; }
        if (/^\s*[-*+]\s+/.test(l)) { const b = []; while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) { b.push(`<li>${mdInline(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`); i++; } out.push(`<ul>${b.join("")}</ul>`); continue; }
        if (/^\s*\d+\.\s+/.test(l)) { const b = []; while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { b.push(`<li>${mdInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`); i++; } out.push(`<ol>${b.join("")}</ol>`); continue; }
        const b = [];
        while (i < lines.length && !blank(lines[i]) && !BLOCK_START.test(lines[i])) { b.push(mdInline(lines[i])); i++; }
        out.push(`<p>${b.join("<br>")}</p>`);
    }
    return out.join("\n");
}
function mdToPlain(src) {
    return (src || "").replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_#>`]/g, "")
        .replace(/^\s*[-+]\s+/gm, "").replace(/\s+/g, " ").trim();
}
function snippet(src, n = 100) { const p = mdToPlain(src); return p.length > n ? p.slice(0, n).trim() + "…" : p; }

// 업로드 이미지를 리사이즈·압축해 data URL 로 (localStorage/내보내기에 자체 포함되도록)
function fileToImage(file, maxW = 1280, quality = 0.82) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                let w = img.width, h = img.height;
                if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
                const c = document.createElement("canvas");
                c.width = w; c.height = h;
                c.getContext("2d").drawImage(img, 0, 0, w, h);
                resolve(c.toDataURL("image/jpeg", quality));
            };
            img.onerror = reject;
            img.src = reader.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}
// data URL 배경에 안전하게 넣기 (작은따옴표만 이스케이프)
function cssUrl(u) { return u ? ` style="background-image:url('${String(u).replace(/'/g, "%27")}')"` : ""; }

/* ---------- 저장소 헬퍼 ---------- */
function embeddedNews() {
    // 내보낸 index.html 에 심어진 소식 데이터(방문자용 상세 팝업 소스)
    const el = document.getElementById("vs-news-data");
    if (el) { try { const v = JSON.parse(el.textContent); if (Array.isArray(v)) return v; } catch (e) {} }
    return null;
}
function getNews() {
    try { const v = JSON.parse(localStorage.getItem(LS_NEWS)); if (Array.isArray(v)) return v; } catch (e) {}
    return embeddedNews() || DEFAULT_NEWS.map(n => ({ ...n }));
}
function saveNews(arr) { localStorage.setItem(LS_NEWS, JSON.stringify(arr)); }
function hasNewsOverride() { return localStorage.getItem(LS_NEWS) != null; }
function getText() { try { return JSON.parse(localStorage.getItem(LS_TEXT)) || {}; } catch (e) { return {}; } }
function saveText(o) { localStorage.setItem(LS_TEXT, JSON.stringify(o)); }

/* ---------- 번역 (영어 · 중국어) ----------
   사전(i18n/landing.dict.js)은 한국어 문구를 키로 쓴다. 문구를 고치면 키가 바뀌어 번역이 빠지므로,
   관리자가 "🌐 번역" 패널에서 AI 로 채우거나 직접 고친 번역을 여기 모았다가 내보내기 파일에 같이 심는다. */
function embeddedI18n() {
    const el = document.getElementById("vs-i18n-data");
    if (el) { try { const v = JSON.parse(el.textContent); if (v && typeof v === "object") return v; } catch (e) {} }
    return {};
}
function getLocalI18n() { try { return JSON.parse(localStorage.getItem(LS_I18N)) || {}; } catch (e) { return {}; } }
function saveLocalI18n(o) { localStorage.setItem(LS_I18N, JSON.stringify(o)); }
function getI18nMap() { return { ...embeddedI18n(), ...getLocalI18n() }; }
// 사전에 넣는다 (빈 칸은 넣지 않는다 → 그 언어는 원래 사전 · 한국어 원문으로)
function applyI18nMap(map = getI18nMap()) {
    if (!window.I18N) return;
    const en = {}, zh = {};
    for (const [ko, [e, z] = []] of Object.entries(map)) {
        if (e && e.trim()) en[ko] = e.trim();
        if (z && z.trim()) zh[ko] = z.trim();
    }
    I18N.add("en", en);
    I18N.add("zh", zh);
}

/* ---------- 소식 렌더 ---------- */
function newsCardHTML(n, live) {
    const imgCls = n.image ? " has-img" : "";
    return `<article class="news-card reveal${live ? " in" : ""}">
    <div class="nc-visual ${esc(n.visual || "v1")}${imgCls}"${cssUrl(n.image)}>
        <div class="nc-mini">${esc(n.emoji || "📰")} <b>${esc(tx(n.label))}</b><span>${esc(tx(n.sublabel))}</span></div>
    </div>
    <div class="nc-body">
        <span class="nc-tag${n.hot ? " new" : ""}">${esc(tx(n.tag || "소식"))}</span>
        <h3>${esc(tx(n.title))}</h3>
        <p>${esc(snippet(tx(n.body)))}</p>
        <time>${esc(n.date)}</time>
    </div>
</article>`;
}
function renderNews(live = true) {
    const rail = document.getElementById("news-rail");
    if (!rail) return;
    rail.innerHTML = getNews().map(n => newsCardHTML(n, live)).join("\n");
}

/* ---------- 문구 override 적용 ---------- */
const EDIT_SELECTOR = [
    ".beta-bar",
    ".eyebrow", ".hero-title", ".hero-sub",
    ".pillars b", ".pillars small", ".off-list li", ".stat p", ".stat small", ".sec-title", ".final h2",
    ".tile h3", ".tile p", ".pipe-label", ".pipe > p", ".cmp th", ".cmp td",
    ".tutor h3", ".tutor p", ".bubble.me", ".bubble.ai",
    ".faq summary", ".faq details p",
    // 히어로 온디바이스 장면
    ".od-cloud b", ".od-cloud span", ".od-bar em", ".od-off", ".od-q", ".od-typed",
    ".od-chip b", ".od-chip span", ".od-result b", ".od-result span",
    // 단어 띠 (복제본은 script.js 가 원본에서 다시 만든다)
    ".mq-track > span:not([data-clone])",
    // 숫자 · 기능 타일 안 미니 화면
    ".stat b", ".mo-row span", ".mo-row em", ".mo-tag", ".sl b", ".sl em", ".sl i",
    // 온디바이스 흐름도 · 오프라인 아이폰
    ".node", ".off-time", ".off-top b", ".off-badge", ".off-card small", ".off-card b", ".off-card span",
    ".off-quiz small", ".off-quiz p", ".off-input", ".off-row",
    // 작동 방식 번호 · 시험 문항 · 플래시카드
    ".s-num", ".qcard-top .mono", ".qopt", ".flip-front b", ".flip-front small", ".flip-back b", ".flip-back small",
    // 푸터 메뉴
    ".foot-cols h4", ".foot-cols a",
    ".feat-item h3", ".feat-item p", ".final-note",
    ".kicker", ".lines i", ".pin-title",
    ".steps h3", ".steps p",
    ".sec-sub", ".caption",
    ".fmt b", ".fmt span",
    ".qcard-q", ".qexp",
    ".lcard h3", ".lcard p", ".modes span",
    ".ai-label", ".ai-side h3", ".ai-side p", ".tag",
    ".pc-t", ".plan-goal b", ".plan-goal span", ".plan-note", ".off-note", ".plan-iv span",
    ".up h3", ".up p", ".cd-meta", ".cd-head b",
    ".rm-head",
    ".p-name", ".p-cost", ".price li",
    ".ad-t", ".ad b", ".ad span", ".ad-note",
    ".foot-inner p", ".foot-bottom small span",
    // 버튼 문구
    ".nav-cta", ".nav-links a", ".btn-primary", ".btn-link", ".p-btn",
].join(", ");
// 요소 순서가 아니라 "내용+위치"로 안정적인 키를 만든다.
// (편집 대상 목록이 바뀌어도 저장된 값이 엉뚱한 요소에 붙지 않도록)
function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function sectionKey(el) {
    const s = el.closest("section, header, footer, nav");
    return s ? (s.id || (s.className || "").trim().split(/\s+/)[0] || s.tagName.toLowerCase()) : "doc";
}
function editableEls() {
    // 관리자 도구 모음·창(예: 'B 굵게' 버튼 안의 <b>)은 편집 대상이 아니다
    const els = [...document.querySelectorAll(EDIT_SELECTOR)].filter(el => !el.closest("#admin-bar, .admin-overlay, #admin-toast"));
    const seen = {};
    els.forEach(el => {
        if (el.dataset.edit) return;
        const base = sectionKey(el) + "|" + el.tagName + "|" + hashStr((el.textContent || "").replace(/\s+/g, " ").trim());
        const n = (seen[base] = (seen[base] || 0) + 1);
        el.dataset.edit = "e" + hashStr(base) + (n > 1 ? "_" + n : "");
    });
    return els;
}
// 고친 문구에 굵게 · 기울임 같은 글자 서식이 섞였으면 문장 통째로 번역하게 표시한다 (조각조각 번역되지 않게).
// 아이콘(svg) 같은 다른 태그가 있으면 표시하지 않는다 (번역이 태그를 망가뜨리지 않게)
const INLINE_ONLY = /^(?:[^<]|<\/?(?:b|strong|em|i|u|br|small|span|a)\b[^>]*>)*$/i;
function markWholeSentence(el) {
    const h = el.innerHTML;
    if (/<[a-z]/i.test(h) && /[가-힣]/.test(h) && INLINE_ONLY.test(h)) el.setAttribute("data-i18n-html", "");
}
function applyTextOverrides() {
    const o = getText();
    editableEls().forEach(el => { const k = el.dataset.edit; if (o[k] != null) { el.innerHTML = o[k]; markWholeSentence(el); } });
}

/* ---------- 토스트 ---------- */
function adminToast(msg) {
    let t = document.getElementById("admin-toast");
    if (!t) { t = document.createElement("div"); t.id = "admin-toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- 로그인 ---------- */
function isAuthed() { return sessionStorage.getItem(SS_AUTH) === "1"; }

function openLogin() {
    if (isAuthed()) { enterAdmin(); return; }
    let m = document.getElementById("admin-login");
    if (!m) {
        m = document.createElement("div");
        m.id = "admin-login"; m.className = "admin-overlay";
        m.innerHTML = `<div class="admin-box">
            <h3>관리자 로그인</h3>
            <p class="ab-sub">소식 추가·문구 편집을 하려면 비밀번호를 입력하세요.</p>
            <input type="password" id="admin-pw" placeholder="비밀번호" autocomplete="off">
            <div class="ab-err" id="admin-err"></div>
            <div class="ab-row">
                <button class="ab-btn ghost" data-close>취소</button>
                <button class="ab-btn" id="admin-go">로그인</button>
            </div>
        </div>`;
        document.body.appendChild(m);
        m.addEventListener("click", e => { if (e.target === m || e.target.hasAttribute("data-close")) m.classList.remove("show"); });
        m.querySelector("#admin-go").addEventListener("click", tryLogin);
        m.querySelector("#admin-pw").addEventListener("keydown", e => { if (e.key === "Enter") tryLogin(); });
    }
    m.querySelector("#admin-err").textContent = "";
    m.querySelector("#admin-pw").value = "";
    m.classList.add("show");
    setTimeout(() => m.querySelector("#admin-pw").focus(), 60);
}
function tryLogin() {
    const pw = document.getElementById("admin-pw").value;
    if (pw === ADMIN_PW) {
        sessionStorage.setItem(SS_AUTH, "1");
        document.getElementById("admin-login").classList.remove("show");
        enterAdmin();
    } else {
        document.getElementById("admin-err").textContent = "비밀번호가 올바르지 않습니다.";
    }
}

/* ---------- 편집 툴바 ---------- */
let editMode = false;
function enterAdmin() {
    let bar = document.getElementById("admin-bar");
    if (!bar) {
        bar = document.createElement("div");
        bar.id = "admin-bar";
        bar.innerHTML = `<span class="abar-badge">관리자 모드</span>
            <button class="abar-btn" id="abar-news">📰 소식 관리</button>
            <button class="abar-btn" id="abar-text">✏️ 문구 편집</button>
            <button class="abar-btn" id="abar-i18n">🌐 번역</button>
            <button class="abar-btn fmt" id="abar-bold" title="굵게 (⌘B / Ctrl+B) · 한 번 더 누르면 해제"><b>B</b> 굵게</button>
            <button class="abar-btn fmt" id="abar-italic" title="기울임 (⌘I / Ctrl+I) · 한 번 더 누르면 해제"><em>I</em> 기울임</button>
            <button class="abar-btn export" id="abar-export">⬇ 내보내기</button>
            <button class="abar-btn ghost" id="abar-out">로그아웃</button>`;
        document.body.appendChild(bar);
        bar.querySelector("#abar-news").addEventListener("click", openNewsManager);
        bar.querySelector("#abar-text").addEventListener("click", toggleTextEdit);
        bar.querySelector("#abar-i18n").addEventListener("click", openI18nPanel);
        // 서식 버튼: mousedown 기본 동작을 막아야 문구의 선택(드래그한 글자)이 풀리지 않는다
        [["#abar-bold", "b"], ["#abar-italic", "em"]].forEach(([sel, tag]) => {
            const btn = bar.querySelector(sel);
            btn.addEventListener("mousedown", e => e.preventDefault());
            btn.addEventListener("click", () => toggleFormat(tag));
        });
        bar.querySelector("#abar-export").addEventListener("click", exportSite);
        bar.querySelector("#abar-out").addEventListener("click", logoutAdmin);
    }
    bar.classList.add("show");
    document.body.classList.add("admin-on");
    adminToast("관리자 모드입니다.");
}
function logoutAdmin() {
    sessionStorage.removeItem(SS_AUTH);
    if (editMode) toggleTextEdit();
    document.getElementById("admin-bar")?.classList.remove("show");
    document.body.classList.remove("admin-on");
    adminToast("로그아웃되었습니다.");
}

/* ---------- 문구 인라인 편집 ---------- */
function toggleTextEdit() {
    editMode = !editMode;
    const btn = document.getElementById("abar-text");
    const els = editableEls();
    els.forEach(el => {
        el.contentEditable = editMode ? "true" : "false";
        el.classList.toggle("editing", editMode);
        if (editMode && !el._bound) {
            el._bound = true;
            el.addEventListener("blur", () => saveEditable(el));
            // ⌘B / ⌘I 를 브라우저 기본 동작(execCommand) 대신 직접 처리 — 기본 동작은 브라우저마다 안 먹거나
            // 이미 굵은 문구에서 오히려 굵기를 빼는 등 들쭉날쭉하다
            el.addEventListener("keydown", e => {
                if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
                const k = e.key.toLowerCase();
                if (k === "b" || k === "i") { e.preventDefault(); toggleFormat(k === "b" ? "b" : "em"); }
            });
        }
    });
    document.body.classList.toggle("admin-editing", editMode);   // 서식 버튼(굵게·기울임)은 편집 중에만 보인다
    if (btn) { btn.classList.toggle("active", editMode); btn.textContent = editMode ? "✅ 편집 끝내기" : "✏️ 문구 편집"; }
    adminToast(editMode ? "문구를 클릭해 수정하세요. 글자를 드래그하고 'B 굵게'(⌘B)를 누르면 굵게 돼요." : "문구 편집을 저장했습니다.");
    if (editMode) els[0]?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function saveEditable(el) {
    const o = getText(); o[el.dataset.edit] = el.innerHTML.trim(); saveText(o);
    markWholeSentence(el);
}

/* ---------- 굵게 · 기울임 (선택한 글자를 <b>/<em> 으로 감싸기 · 다시 누르면 해제) ---------- */
function unwrapEl(el) {
    const p = el.parentNode;
    while (el.firstChild) p.insertBefore(el.firstChild, el);
    p.removeChild(el);
}
function toggleFormat(tag) {
    if (!editMode) { adminToast("먼저 '✏️ 문구 편집'을 누르세요."); return; }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) { adminToast("서식을 바꿀 글자를 먼저 드래그하세요."); return; }
    const r = sel.getRangeAt(0);
    const startEl = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
    const host = startEl && startEl.closest('[contenteditable="true"]');
    if (!host) { adminToast("편집 중인 문구 안에서 글자를 드래그하세요."); return; }
    const TAG = tag.toUpperCase();
    const within = (n) => {   // n 을 감싸는 같은 서식 요소 (편집 문구 안에서만)
        let e = n.nodeType === 1 ? n : n.parentElement;
        while (e && e !== host) { if (e.tagName === TAG) return e; e = e.parentElement; }
        return null;
    };
    const a = within(r.startContainer), b = within(r.endContainer);
    if (a && a === b) {
        unwrapEl(a);                                   // 이미 굵은 곳 안을 골랐으면 → 해제
    } else {
        if (r.collapsed) { adminToast("서식을 바꿀 글자를 먼저 드래그하세요."); return; }
        const frag = r.extractContents();
        frag.querySelectorAll(tag).forEach(unwrapEl);  // 안쪽에 겹친 같은 서식은 하나로 합친다
        const w = document.createElement(tag);
        w.appendChild(frag);
        r.insertNode(w);
        const nr = document.createRange(); nr.selectNodeContents(w);
        sel.removeAllRanges(); sel.addRange(nr);       // 방금 감싼 글자를 계속 선택해 둔다 (바로 다시 누르면 해제)
    }
    host.normalize();
    saveEditable(host);
}

/* ---------- 소식 관리 모달 ---------- */
function openNewsManager() {
    let m = document.getElementById("news-mgr");
    if (!m) {
        m = document.createElement("div");
        m.id = "news-mgr"; m.className = "admin-overlay";
        m.innerHTML = `<div class="admin-box wide">
            <div class="nm-head"><h3>소식 관리</h3><button class="ab-btn ghost sm" data-close>닫기</button></div>
            <div class="nm-list" id="nm-list"></div>
            <div class="nm-foot">
                <button class="ab-btn" id="nm-add">＋ 새 소식</button>
                <div class="nm-foot-r">
                    <button class="ab-btn ghost sm" id="nm-reset">기본값 복원</button>
                </div>
            </div>
        </div>`;
        document.body.appendChild(m);
        m.addEventListener("click", e => { if (e.target === m || e.target.hasAttribute("data-close")) m.classList.remove("show"); });
        m.querySelector("#nm-add").addEventListener("click", () => openNewsEditor(-1));
        m.querySelector("#nm-reset").addEventListener("click", () => {
            if (confirm("소식을 기본값으로 되돌릴까요? 추가·수정한 내용이 사라집니다.")) {
                localStorage.removeItem(LS_NEWS); renderNews(); renderNmList(); adminToast("기본값으로 복원했습니다.");
            }
        });
    }
    renderNmList();
    m.classList.add("show");
}
function renderNmList() {
    const list = document.getElementById("nm-list");
    const arr = getNews();
    list.innerHTML = arr.map((n, i) => `<div class="nm-item">
        <span class="nm-emoji">${esc(n.emoji || "📰")}</span>
        <div class="nm-info"><b>${esc(n.title)}</b><span>${esc(n.date)} · ${esc(n.tag)}</span></div>
        <div class="nm-acts">
            <button data-up="${i}" title="위로" ${i === 0 ? "disabled" : ""}>↑</button>
            <button data-down="${i}" title="아래로" ${i === arr.length - 1 ? "disabled" : ""}>↓</button>
            <button data-edit="${i}" title="편집">편집</button>
            <button data-del="${i}" title="삭제" class="danger">삭제</button>
        </div>
    </div>`).join("");
    list.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => openNewsEditor(+b.dataset.edit));
    list.querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
        const i = +b.dataset.del; const a = getNews();
        if (confirm(`"${a[i].title}" 소식을 삭제할까요?`)) { a.splice(i, 1); saveNews(a); renderNews(); renderNmList(); }
    });
    list.querySelectorAll("[data-up]").forEach(b => b.onclick = () => moveNews(+b.dataset.up, -1));
    list.querySelectorAll("[data-down]").forEach(b => b.onclick = () => moveNews(+b.dataset.down, 1));
}
function moveNews(i, dir) {
    const a = getNews(); const j = i + dir;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; saveNews(a); renderNews(); renderNmList();
}

/* ---------- 소식 편집 폼 ---------- */
function openNewsEditor(idx) {
    const editing = idx >= 0;
    const n = editing ? getNews()[idx] : { emoji: "✨", label: "", sublabel: "", visual: "v6", tag: "신규", hot: true, title: "", body: "", date: new Date().toISOString().slice(0, 10).replace(/-/g, ".") };
    let m = document.getElementById("news-editor");
    if (!m) {
        m = document.createElement("div"); m.id = "news-editor"; m.className = "admin-overlay high";
        document.body.appendChild(m);
    }
    m.innerHTML = `<div class="admin-box xl">
        <div class="nm-head"><h3>${editing ? "소식 편집" : "새 소식"}</h3><button class="ab-btn ghost sm" data-close>닫기</button></div>
        <div class="ne-grid">
            <label>제목<input id="ne-title" value="${esc(n.title)}" placeholder="예: 새 기능이 나왔어요"></label>
            <label>내용 <span class="ne-hint">마크다운 지원 &nbsp;·&nbsp; **굵게** &nbsp; *기울임* &nbsp; # 제목 &nbsp; - 목록 &nbsp; &gt; 인용 &nbsp; [링크](url)</span>
                <textarea id="ne-body" rows="9" class="ne-md" placeholder="소식 내용을 적어주세요 (마크다운 사용 가능)">${esc(n.body)}</textarea>
            </label>
            <div class="ne-prev-wrap"><span class="ne-prev-label">미리보기</span><div class="md-body ne-preview" id="ne-preview"></div></div>
            <div class="ne-row3">
                <label>이모지<input id="ne-emoji" value="${esc(n.emoji)}" maxlength="4"></label>
                <label>라벨<input id="ne-label" value="${esc(n.label)}" placeholder="학습"></label>
                <label>보조 라벨<input id="ne-sub" value="${esc(n.sublabel)}" placeholder="망각곡선 계획"></label>
            </div>
            <div class="ne-row3">
                <label>태그<input id="ne-tag" value="${esc(n.tag)}" placeholder="신규 / 업데이트"></label>
                <label>날짜<input id="ne-date" value="${esc(n.date)}" placeholder="2026.07.28"></label>
                <label class="ne-check"><input type="checkbox" id="ne-hot" ${n.hot ? "checked" : ""}> 파란 '신규' 강조</label>
            </div>
            <label>카드 색상 <span class="ne-hint">이미지가 없을 때 배경으로 사용</span>
                <div class="ne-colors" id="ne-colors">
                    ${VISUALS.map(v => `<button type="button" class="ne-color ${v}${v === n.visual ? " on" : ""}" data-v="${v}"></button>`).join("")}
                </div>
            </label>
            <label>이미지 <span class="ne-hint">카드 썸네일 · 상세 배너에 표시 (선택)</span>
                <div class="ne-img">
                    <div class="ne-img-prev${n.image ? " has" : ""}" id="ne-img-prev"${cssUrl(n.image)}>${n.image ? "" : "이미지 없음"}</div>
                    <div class="ne-img-btns">
                        <button type="button" class="ab-btn ghost sm" id="ne-img-pick">이미지 선택</button>
                        <button type="button" class="ab-btn ghost sm" id="ne-img-clear">제거</button>
                    </div>
                    <input type="file" id="ne-img-file" accept="image/*" hidden>
                </div>
            </label>
        </div>
        <div class="ab-row">
            <button class="ab-btn ghost" data-close>취소</button>
            <button class="ab-btn" id="ne-save">저장</button>
        </div>
    </div>`;
    let visual = n.visual;
    m.querySelectorAll(".ne-color").forEach(b => b.onclick = () => {
        visual = b.dataset.v; m.querySelectorAll(".ne-color").forEach(x => x.classList.toggle("on", x === b));
    });
    // 라이브 마크다운 미리보기
    const bodyEl = m.querySelector("#ne-body"), prevEl = m.querySelector("#ne-preview");
    const updPrev = () => { prevEl.innerHTML = bodyEl.value.trim() ? mdToHtml(bodyEl.value) : '<span class="ne-prev-empty">내용을 입력하면 여기에 미리보기가 나타납니다.</span>'; };
    bodyEl.addEventListener("input", updPrev); updPrev();
    // 이미지 업로드
    let imageData = n.image || "";
    const imgPrev = m.querySelector("#ne-img-prev"), imgFile = m.querySelector("#ne-img-file");
    const setImg = (d) => {
        imageData = d || "";
        imgPrev.setAttribute("style", d ? `background-image:url('${d.replace(/'/g, "%27")}')` : "");
        imgPrev.classList.toggle("has", !!d);
        imgPrev.textContent = d ? "" : "이미지 없음";
    };
    m.querySelector("#ne-img-pick").onclick = () => imgFile.click();
    m.querySelector("#ne-img-clear").onclick = () => setImg("");
    imgFile.onchange = async () => {
        const f = imgFile.files && imgFile.files[0]; if (!f) return;
        try {
            const d = await fileToImage(f);
            setImg(d);
            if (d.length > 1200000) adminToast("이미지가 조금 큽니다. 더 작은 파일을 권장해요.");
        } catch (e) { adminToast("이미지를 불러오지 못했습니다."); }
        imgFile.value = "";
    };
    m.querySelectorAll("[data-close]").forEach(b => b.onclick = () => m.classList.remove("show"));
    m.addEventListener("click", e => { if (e.target === m) m.classList.remove("show"); });
    m.querySelector("#ne-save").onclick = () => {
        const item = {
            emoji: m.querySelector("#ne-emoji").value.trim() || "📰",
            label: m.querySelector("#ne-label").value.trim(),
            sublabel: m.querySelector("#ne-sub").value.trim(),
            visual, tag: m.querySelector("#ne-tag").value.trim() || "소식",
            hot: m.querySelector("#ne-hot").checked,
            title: m.querySelector("#ne-title").value.trim(),
            body: m.querySelector("#ne-body").value.trim(),
            date: m.querySelector("#ne-date").value.trim(),
            image: imageData,
        };
        if (!item.title) { adminToast("제목을 입력하세요."); return; }
        const a = getNews();
        if (editing) a[idx] = item; else a.unshift(item);
        saveNews(a); renderNews(); renderNmList();
        m.classList.remove("show");
        adminToast(editing ? "소식을 수정했습니다." : "새 소식을 추가했습니다.");
    };
    m.classList.add("show");
    setTimeout(() => m.querySelector("#ne-title").focus(), 60);
}

/* ---------- 🌐 번역 패널 ---------- */
// 번역이 필요한 한국어 문구: 화면 글자(관리자 도구 · 소식 카드 빼고) + 소식의 글 칸
function i18nSources() {
    const dom = I18N.collect(document.body, "#admin-bar, .admin-overlay, #admin-toast, #news-rail");
    const news = [];
    getNews().forEach(n => ["title", "body", "label", "sublabel", "tag"].forEach(k => { if (n[k] && /[가-힣]/.test(n[k])) news.push(String(n[k]).trim()); }));
    return [...new Set([...news, ...dom])];
}
function i18nRow(src) {
    const local = getLocalI18n()[src];
    const cur = (lang, i) => (local && local[i]) || I18N.lookupIn(lang, src) || "";
    return { src, en: cur("en", 0), zh: cur("zh", 1), edited: !!local };
}
let i18nFilter = "missing";
function openI18nPanel() {
    let m = document.getElementById("i18n-panel");
    if (!m) {
        m = document.createElement("div");
        m.id = "i18n-panel"; m.className = "admin-overlay";
        m.innerHTML = `<div class="admin-box xl">
            <div class="nm-head"><h3>🌐 번역 (영어 · 中文)</h3><button class="ab-btn ghost sm" data-close>닫기</button></div>
            <p class="ab-sub">문구 · 소식을 고치면 그 문장의 번역이 빠져요. 'AI로 채우기'를 누르면 이 기기의 AI가 번역하고, 틀린 곳은 칸에서 바로 고치면 돼요. 고친 번역은 자동 저장되고 <b>⬇ 내보내기</b> 파일에 같이 들어가요.</p>
            <div class="tr-tools">
                <div class="tr-tabs">
                    <button type="button" data-f="missing">빠진 번역</button>
                    <button type="button" data-f="edited">고친 번역</button>
                    <button type="button" data-f="all">전체</button>
                </div>
                <input type="search" id="tr-q" placeholder="검색 (한국어 · 영어 · 中文)">
                <button class="ab-btn" id="tr-ai">✨ 빠진 번역 AI로 채우기</button>
            </div>
            <div class="tr-status" id="tr-status"></div>
            <div class="tr-list" id="tr-list"></div>
        </div>`;
        document.body.appendChild(m);
        m.addEventListener("click", e => { if (e.target === m || e.target.hasAttribute("data-close")) m.classList.remove("show"); });
        m.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { i18nFilter = b.dataset.f; renderI18nList(); });
        m.querySelector("#tr-q").addEventListener("input", renderI18nList);
        m.querySelector("#tr-ai").addEventListener("click", aiFillI18n);
        // 칸을 고치면 바로 저장 (위임)
        m.querySelector("#tr-list").addEventListener("input", e => {
            const ta = e.target.closest("textarea[data-i]");
            if (!ta) return;
            const row = ta.closest(".tr-row");
            const src = _trRows[+row.dataset.r].src;
            const o = getLocalI18n();
            const prev = o[src] || [I18N.lookupIn("en", src) || "", I18N.lookupIn("zh", src) || ""];
            prev[+ta.dataset.i] = ta.value;
            o[src] = prev; saveLocalI18n(o); applyI18nMap(o);
            row.classList.add("edited");
            row.classList.toggle("missing", !prev[0].trim() || !prev[1].trim());
        });
    }
    renderI18nList();
    m.classList.add("show");
}
let _trRows = [];
function renderI18nList() {
    const m = document.getElementById("i18n-panel");
    if (!m) return;
    const all = i18nSources().map(i18nRow);
    const missing = all.filter(r => !r.en || !r.zh);
    const edited = all.filter(r => r.edited);
    const q = (m.querySelector("#tr-q").value || "").trim().toLowerCase();
    let rows = i18nFilter === "missing" ? missing : i18nFilter === "edited" ? edited : all;
    if (q) rows = rows.filter(r => [r.src, r.en, r.zh].some(v => v.toLowerCase().includes(q)));
    _trRows = rows;
    m.querySelectorAll("[data-f]").forEach(b => {
        b.classList.toggle("on", b.dataset.f === i18nFilter);
        const n = { missing: missing.length, edited: edited.length, all: all.length }[b.dataset.f];
        b.textContent = { missing: "빠진 번역", edited: "고친 번역", all: "전체" }[b.dataset.f] + ` ${n}`;
    });
    m.querySelector("#tr-ai").disabled = !missing.length;
    const rowsFor = (s) => Math.min(8, Math.max(1, Math.ceil(s.length / 46), s.split("\n").length));
    m.querySelector("#tr-list").innerHTML = rows.length ? rows.map((r, i) => `<div class="tr-row${r.edited ? " edited" : ""}${!r.en || !r.zh ? " missing" : ""}" data-r="${i}">
            <div class="tr-ko">${esc(r.src)}</div>
            <label><span>EN</span><textarea data-i="0" rows="${rowsFor(r.src)}" placeholder="English">${esc(r.en)}</textarea></label>
            <label><span>中文</span><textarea data-i="1" rows="${rowsFor(r.src)}" placeholder="中文">${esc(r.zh)}</textarea></label>
        </div>`).join("") : `<p class="tr-empty">${i18nFilter === "missing" ? "빠진 번역이 없어요 🎉" : "해당하는 문구가 없어요"}</p>`;
}
async function aiFillI18n() {
    const btn = document.getElementById("tr-ai"), status = document.getElementById("tr-status");
    const rows = i18nSources().map(i18nRow).filter(r => !r.en || !r.zh);
    if (!rows.length) return;
    if (!navigator.gpu) { alert("이 브라우저는 WebGPU를 지원하지 않아 AI 번역을 쓸 수 없어요. 최신 Chrome에서 열거나, 칸에 직접 써 주세요."); return; }
    btn.disabled = true;
    const say = (t) => { status.textContent = t; };
    try {
        const { isModelCached } = await import("/app/ondevice/modelLoader.js");
        if (!(await isModelCached())) {
            alert("이 기기에 온디바이스 AI 모델이 없어요.\n앱(/app) → 설정에서 모델을 먼저 받은 뒤 다시 눌러 주세요.");
            return;
        }
        say("AI 모델을 올리는 중… (처음 한 번, 수십 초)");
        const { getEngine } = await import("/app/ondevice/engine.js");
        await getEngine();
        const { translateStrings } = await import("/app/ondevice/translateStrings.js");
        const o = getLocalI18n();
        for (const [lang, idx, name] of [["en", 0, "영어"], ["zh", 1, "中文"]]) {
            const need = rows.filter(r => !r[lang]).map(r => r.src);
            if (!need.length) continue;
            const got = await translateStrings(need, lang, { onProgress: (d, t) => say(`${name} 번역 중… ${d}/${t}`) });
            for (const [src, tr] of got) {
                const prev = o[src] || [I18N.lookupIn("en", src) || "", I18N.lookupIn("zh", src) || ""];
                prev[idx] = tr; o[src] = prev;
            }
            saveLocalI18n(o); applyI18nMap(o);
        }
        const left = i18nSources().map(i18nRow).filter(r => !r.en || !r.zh).length;
        say(left ? `완료 · 아직 ${left}개가 비어 있어요 (칸에 직접 쓰거나 다시 눌러 주세요)` : "완료 · 틀린 곳은 칸에서 바로 고치세요. 다 되면 ⬇ 내보내기");
        i18nFilter = "edited";
        renderI18nList();
    } catch (e) {
        console.error("[번역] 실패:", e);
        say("번역 중 오류가 났어요: " + (e && e.message || e));
    } finally {
        btn.disabled = false;
    }
}

/* ---------- 소식 상세 팝업(방문자용) ---------- */
function openNewsDetail(idx) {
    const n = getNews()[idx];
    if (!n) return;
    let m = document.getElementById("news-detail");
    if (!m) {
        m = document.createElement("div"); m.id = "news-detail"; m.className = "admin-overlay";
        document.body.appendChild(m);
        m.addEventListener("click", e => { if (e.target === m || e.target.closest("[data-close]")) m.classList.remove("show"); });
        document.addEventListener("keydown", e => { if (e.key === "Escape") m.classList.remove("show"); });
    }
    m.innerHTML = `<div class="nd-box">
        <button class="nd-close" data-close aria-label="${esc(tx("닫기"))}">×</button>
        <div class="nd-hero ${esc(n.visual || "v1")}${n.image ? " has-img" : ""}"${cssUrl(n.image)}>
            <span class="nd-emoji-bg">${esc(n.emoji || "📰")}</span>
            <div class="nd-hero-txt">
                <b class="nd-hero-label">${esc(tx(n.label))}</b>
                <span class="nd-hero-sub">${esc(tx(n.sublabel))}</span>
            </div>
        </div>
        <div class="nd-content">
            <div class="nd-meta"><span class="nc-tag${n.hot ? " new" : ""}">${esc(tx(n.tag || "소식"))}</span><time class="nd-date">${esc(n.date)}</time></div>
            <h2 class="nd-title">${esc(tx(n.title))}</h2>
            <div class="md-body">${mdToHtml(tx(n.body))}</div>
        </div>
    </div>`;
    m.classList.add("show");
    m.scrollTop = 0;
}

/* ---------- 내보내기: 반영된 index.html 파일 다운로드 ---------- */
function exportSite() {
    // 최신 상태를 DOM에 반영
    applyTextOverrides();
    renderNews(true);

    const clone = document.documentElement.cloneNode(true);
    // 관리자 런타임 UI 제거
    clone.querySelectorAll("#admin-bar, #admin-login, #news-mgr, #news-editor, #news-detail, #i18n-panel, #admin-toast, [data-clone]").forEach(n => n.remove());
    // 편집 상태 정리
    clone.querySelectorAll("[contenteditable]").forEach(n => n.removeAttribute("contenteditable"));
    clone.querySelectorAll(".editing").forEach(n => n.classList.remove("editing"));
    // 소식 카드: 강제 표시 클래스 제거(공개 사이트에서 등장 애니메이션 정상 동작)
    clone.querySelectorAll("#news-rail .news-card").forEach(n => n.classList.remove("in"));
    const body = clone.querySelector("body"); if (body) body.classList.remove("admin-on");

    // 소식 데이터를 파일에 심어, 방문자가 카드를 눌렀을 때 상세 팝업이 정확히 열리게 함
    clone.querySelectorAll("#vs-news-data").forEach(n => n.remove());
    const dataEl = document.createElement("script");
    dataEl.id = "vs-news-data"; dataEl.type = "application/json";
    dataEl.textContent = JSON.stringify(getNews()).replace(/</g, "\\u003c");
    const adminScript = clone.querySelector('script[src^="admin.js"]');
    if (adminScript) adminScript.parentNode.insertBefore(dataEl, adminScript);
    else if (body) body.appendChild(dataEl);

    // 번역도 파일에 심는다 (지금 화면 · 소식에 있는 문구 것만 → 지운 문구의 번역이 쌓이지 않게)
    clone.querySelectorAll("#vs-i18n-data").forEach(n => n.remove());
    const map = getI18nMap(), keep = {};
    i18nSources().forEach(src => { if (map[src]) keep[src] = map[src]; });
    const trEl = document.createElement("script");
    trEl.id = "vs-i18n-data"; trEl.type = "application/json";
    trEl.textContent = JSON.stringify(keep).replace(/</g, "\\u003c");
    dataEl.parentNode ? dataEl.parentNode.insertBefore(trEl, dataEl) : body && body.appendChild(trEl);

    const html = "<!DOCTYPE html>\n" + clone.outerHTML;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "index.html"; document.body.appendChild(a); a.click();
    a.remove(); URL.revokeObjectURL(url);
    adminToast("index.html을 내려받았습니다. 이 파일로 교체하면 모두에게 반영됩니다.");
}

/* ---------- 초기화 ---------- */
(function init() {
    // 구버전(순서 기반 t0,t1…) 문구 키 정리 — 요소가 밀려 엉뚱한 곳에 적용되던 문제 제거
    (function migrateText() {
        const o = getText(); let changed = false;
        for (const k in o) if (/^t\d+$/.test(k)) { delete o[k]; changed = true; }
        if (changed) saveText(o);
    })();

    // 파일에 심어 둔 번역 + 이 브라우저에서 고친 번역을 사전에 넣는다 (아래 translateDom 보다 먼저)
    applyI18nMap();

    // 저장된 소식/문구가 있으면 반영(공개 방문자는 override 없으면 기본 그대로)
    // 다른 언어 화면이면 소식 카드를 소식 데이터로 다시 그린다 (파일 속 카드 글은 잘린 요약이라 사전 키와 안 맞을 수 있다)
    if (hasNewsOverride() || (window.I18N && I18N.lang !== "ko")) renderNews(true);
    applyTextOverrides();

    const trig = document.getElementById("admin-trigger");
    if (trig) trig.addEventListener("click", e => {
        e.preventDefault();
        // 편집 키가 한국어 글자로 만들어지므로 관리자 편집은 한국어 화면에서만. 다른 언어면 한국어로 바꾸고 다시 열어서 로그인 창
        if (window.I18N && I18N.lang !== "ko") {
            try { sessionStorage.setItem("vs_open_login", "1"); } catch (_) {}
            I18N.setLang("ko");
            return;
        }
        openLogin();
    });
    try {
        if (sessionStorage.getItem("vs_open_login") === "1") { sessionStorage.removeItem("vs_open_login"); openLogin(); }
    } catch (_) {}

    // 소식 카드 클릭 → 상세 팝업(방문자 모두). 재렌더에도 살아남도록 위임.
    const rail = document.getElementById("news-rail");
    if (rail) rail.addEventListener("click", e => {
        const card = e.target.closest(".news-card");
        if (!card) return;
        const idx = [...rail.querySelectorAll(".news-card")].indexOf(card);
        if (idx >= 0) openNewsDetail(idx);
    });

    // 새로고침해도 세션 유지 시 툴바 복귀
    if (isAuthed()) enterAdmin();
})();
