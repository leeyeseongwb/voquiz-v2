/* ============================================================
AI 튜터 화면 (온디바이스 채팅)
- 왼쪽 메뉴 'AI 튜터' → 전체 화면(#view-tutor). 오른쪽 아래 동그란 버튼 → 작은 팝업(#chat-pop).
  두 화면은 같은 대화를 보여 준다.
- 대화는 이 브라우저 localStorage 에만 계정별로 저장한다. 설정에서 모두 지울 수 있다.
- 답은 window.OnDevice.chatStream (ondevice/tutor.js) 이 만든다. 생각 모드면 생각 → 답 순서로 조각이 온다.
app.js 다음에 불러온다 (esc · mdToHtml · ICONS · CURRENT_USER · ensureOnDeviceAI 등을 쓴다).
   ============================================================ */

const TUTOR_KEY_PREFIX = "voquiz_tutor_chats_v1:";   // + 사용자 id
const TUTOR_THINK_KEY = "voquiz_tutor_thinking";     // 생각 모드 켜짐/꺼짐
const TUTOR_CONTEXT = 8;                             // AI 에 보내는 최근 메시지 수 (길수록 느려진다)
const TUTOR_MSG_BOXES = ["tutor-msgs", "chat-messages"];   // 전체 화면 · 팝업
// 영어만이 아니라 여러 언어를 물을 수 있다는 걸 보여 준다 (tutor.js CHAT_SYSTEM). 화면 언어로 바꿔서 쓴다
const TUTOR_SUGGESTIONS = () => [
    _t("'ephemeral' 뜻과 예문 알려줘"),
    _t("affect 와 effect 차이가 뭐야?"),
    _t("중국어 '学习' 와 '学' 차이가 뭐야?"),
    _t("일본어 '大丈夫' 는 언제 써?"),
];

let tutorChats = [];        // [{ id, title, createdAt, updatedAt, messages: [{ role, content, thought?, thinkMs?, error?, stopped? }] }]
let tutorLoadedKey = null;  // 지금 불러온 저장 키 (계정이 바뀌면 다시 불러온다)
let tutorActiveId = null;   // 보고 있는 대화 (null = 새 대화)
let tutorBusy = null;       // 답 만드는 중: { chatId, ctl: AbortController }
let tutorThinking = (() => { try { return localStorage.getItem(TUTOR_THINK_KEY) !== "0"; } catch (_) { return true; } })();

// ---------- 저장 ----------
function tutorKey() { return TUTOR_KEY_PREFIX + (CURRENT_USER?.id ?? "guest"); }
function tutorEnsureLoaded() {
    const key = tutorKey();
    if (tutorLoadedKey === key) return;
    tutorLoadedKey = key;
    tutorActiveId = null;
    try { tutorChats = JSON.parse(localStorage.getItem(key) || "[]"); } catch (_) { tutorChats = []; }
    if (!Array.isArray(tutorChats)) tutorChats = [];
}
function tutorSave() {
    try {
        if (tutorChats.length) localStorage.setItem(tutorLoadedKey, JSON.stringify(tutorChats));
        else localStorage.removeItem(tutorLoadedKey);
    } catch (_) {
        toastErr(_t("대화 기록을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요."));
    }
}
function tutorActive() { return tutorChats.find(c => c.id === tutorActiveId) || null; }
function tutorTitleFrom(text) {
    const line = text.split("\n")[0].trim();
    return line.length > 30 ? line.slice(0, 30) + "…" : line;
}

// ---------- 열기 / 닫기 ----------
function openTutorView() {   // app.js navTo('tutor') 가 부른다
    tutorEnsureLoaded();
    showView("view-tutor");
    document.getElementById("chat-pop")?.classList.add("hidden");
    document.body.classList.remove("chat-pop-open");
    tutorRender();
    setTimeout(() => document.getElementById("tutor-input")?.focus(), 50);
}
function openTutorFull() { navTo("tutor"); }
function toggleChat() {
    const pop = document.getElementById("chat-pop");
    if (!pop) return;
    const opening = pop.classList.contains("hidden");
    pop.classList.toggle("hidden", !opening);
    document.body.classList.toggle("chat-pop-open", opening);   // 열려 있으면 동그란 버튼 숨김
    if (!opening) return;
    tutorEnsureLoaded();
    tutorRender();
    setTimeout(() => document.getElementById("chat-input")?.focus(), 50);
}

// ---------- 대화 목록 ----------
function tutorNewChat() {
    tutorEnsureLoaded();
    tutorActiveId = null;
    document.getElementById("tutor-side")?.classList.remove("open");
    tutorRender();
    const full = document.body.classList.contains("tutor-full");
    setTimeout(() => document.getElementById(full ? "tutor-input" : "chat-input")?.focus(), 50);
}
function tutorOpenChat(id) {
    tutorActiveId = id;
    document.getElementById("tutor-side")?.classList.remove("open");
    tutorRender();
}
async function tutorDeleteChat(id) {
    if (!tutorChats.some(c => c.id === id)) return;
    if (!await showConfirm(_t("대화 삭제"), _t("이 대화를 삭제할까요?\n삭제하면 되돌릴 수 없어요."), { okText: _t("삭제"), danger: true })) return;
    if (tutorBusy?.chatId === id) tutorBusy.ctl.abort();
    tutorChats = tutorChats.filter(c => c.id !== id);
    if (tutorActiveId === id) tutorActiveId = null;
    tutorSave();
    tutorRender();
}
function tutorToggleList() { document.getElementById("tutor-side")?.classList.toggle("open"); }

function tutorRenderList() {
    const box = document.getElementById("tutor-list");
    if (!box) return;
    if (!tutorChats.length) { box.innerHTML = `<p class="tutor-list-empty">${_t("아직 대화가 없어요")}</p>`; return; }
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const t0 = today.getTime(), weekAgo = t0 - 6 * 864e5;
    const groups = [
        [_t("오늘"), c => c.updatedAt >= t0],
        [_t("지난 7일"), c => c.updatedAt >= weekAgo && c.updatedAt < t0],
        [_t("이전"), c => c.updatedAt < weekAgo],
    ];
    const sorted = [...tutorChats].sort((a, b) => b.updatedAt - a.updatedAt);
    box.innerHTML = groups.map(([label, test]) => {
        const items = sorted.filter(test);
        if (!items.length) return "";
        return `<div class="tutor-group">${label}</div>` + items.map(c => `
            <div class="tutor-item${c.id === tutorActiveId ? " active" : ""}" onclick="tutorOpenChat('${c.id}')">
                <span class="ti-title">${esc(c.title)}</span>
                ${tutorBusy?.chatId === c.id ? `<span class="ti-busy" title="${_t("답하는 중")}"></span>` : ""}
                <button class="ti-del" onclick="event.stopPropagation(); tutorDeleteChat('${c.id}')" title="${_t("삭제")}">${ICONS.trash}</button>
            </div>`).join("");
    }).join("");
}

// ---------- 메시지 그리기 ----------
function tutorRender() {
    tutorRenderList();
    const chat = tutorActive();
    const title = document.getElementById("tutor-title");
    if (title) title.textContent = chat ? chat.title : _t("새 대화");
    TUTOR_MSG_BOXES.forEach(id => {
        const box = document.getElementById(id);
        if (!box) return;
        box.innerHTML = chat?.messages.length
            ? `<div class="tutor-thread">${chat.messages.map((m, i) => tutorMsgHtml(chat, m, i)).join("")}</div>`
            : tutorEmptyHtml(id === "chat-messages");
        box.scrollTop = box.scrollHeight;
    });
    tutorRenderComposer();
}

function tutorEmptyHtml(compact) {
    const inputId = compact ? "chat-input" : "tutor-input";
    const notReady = isOnDeviceReady() ? ""
        : `<p class="tutor-empty-note">${_t("온디바이스 AI를 먼저 내려받아야 답할 수 있어요. 질문을 보내면 안내해 드려요.")}</p>`;
    return `<div class="tutor-empty${compact ? " compact" : ""}">
        <div class="tutor-empty-logo">${ICONS.sparkle}</div>
        <h2>${_t("무엇이 궁금한가요?")}</h2>
        <p class="muted">${_t("영어 · 중국어 · 일본어 등 외국어 단어의 뜻 · 용법 · 예문 · 뉘앙스를 물어보세요.")}</p>
        ${notReady}
        <div class="tutor-suggest">${TUTOR_SUGGESTIONS().map((q, i) =>
            `<button class="tutor-chip" onclick="tutorAsk(${i}, '${inputId}')">${esc(q)}</button>`).join("")}</div>
    </div>`;
}
function tutorAsk(i, inputId) {
    const input = document.getElementById(inputId);
    if (!input || tutorBusy) return;
    input.value = TUTOR_SUGGESTIONS()[i];
    tutorSend(inputId);
}

function tutorMsgHtml(chat, m, i) {
    if (m.role === "user") {
        return `<div class="tmsg user"><div class="tmsg-bubble">${esc(m.content)}</div></div>`;
    }
    const live = tutorBusy?.chatId === chat.id && i === chat.messages.length - 1;
    const actions = !live && m.content
        ? `<div class="tmsg-actions"><button class="tmsg-act" onclick="tutorCopy(${i})" title="${_t("복사")}">${ICONS.copy}</button></div>` : "";
    return `<div class="tmsg assistant"${live ? " data-live" : ""}>
        <div class="tmsg-avatar">${ICONS.sparkle}</div>
        <div class="tmsg-body">
            <div class="tmsg-name">${_t("VoQuiz 튜터")}</div>
            ${tutorThoughtHtml(m, live)}
            <div class="tmsg-answer">${tutorAnswerHtml(m, live)}</div>
            ${actions}
        </div>
    </div>`;
}

// 생각: Open WebUI 처럼 접힌 상자. 생각하는 동안은 "생각 중…", 끝나면 "N초 동안 생각함"
function tutorThoughtLabel(m, live) {
    if (live && !m.content) return `<span class="tt-shimmer">${_t("생각 중…")}</span>`;
    return _t("{s}초 동안 생각함", { s: Math.max(1, Math.round((m.thinkMs || 0) / 1000)) });
}
function tutorThoughtHtml(m, live) {
    return `<details class="tmsg-thought${m.thought ? "" : " hidden"}">
        <summary><span class="tt-ico">${ICONS.bulb}</span><span class="tt-label">${tutorThoughtLabel(m, live)}</span><span class="tt-caret">${ICONS.chevron}</span></summary>
        <div class="tt-body">${esc(m.thought || "")}</div>
    </details>`;
}
function tutorAnswerHtml(m, live) {
    if (m.content) return mdToHtml(m.content);
    if (live) return m.thought ? "" : `<div class="tmsg-typing"><span></span><span></span><span></span></div>`;
    if (m.error) return `<div class="tmsg-error">${esc(_t(m.error))}</div>`;
    return `<div class="tmsg-note">${_t("답변이 중간에 멈췄어요")}</div>`;
}

// 답이 한 조각 올 때마다: 전체를 다시 그리지 않고 마지막 답만 고친다 (생각 상자 펼침 상태 유지)
function tutorPaintLive(m) {
    TUTOR_MSG_BOXES.forEach(id => {
        const box = document.getElementById(id);
        const el = box?.querySelector("[data-live]");
        if (!el) return;
        const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;   // 맨 아래를 보고 있을 때만 따라 내려간다
        const det = el.querySelector(".tmsg-thought");
        det.classList.toggle("hidden", !m.thought);
        det.querySelector(".tt-label").innerHTML = tutorThoughtLabel(m, true);
        const body = det.querySelector(".tt-body");
        body.textContent = m.thought || "";
        body.scrollTop = body.scrollHeight;
        el.querySelector(".tmsg-answer").innerHTML = tutorAnswerHtml(m, true);
        if (stick) box.scrollTop = box.scrollHeight;
    });
}

async function tutorCopy(i) {
    const m = tutorActive()?.messages[i];
    if (!m) return;
    try { await navigator.clipboard.writeText(m.content); toast(_t("답변을 복사했어요."), "success"); }
    catch (_) { toastErr(_t("복사하지 못했어요.")); }
}

// ---------- 입력창 ----------
function tutorRenderComposer() {
    document.querySelectorAll("[data-tutor-think]").forEach(b => {
        b.classList.toggle("on", tutorThinking);
        b.setAttribute("aria-pressed", String(tutorThinking));
    });
    document.querySelectorAll("[data-tutor-send]").forEach(b => {
        b.classList.toggle("stop", !!tutorBusy);
        b.innerHTML = tutorBusy ? ICONS.stop : ICONS.arrowUp;
        b.title = tutorBusy ? _t("멈추기") : _t("보내기");
    });
}
function tutorToggleThinking() {
    tutorThinking = !tutorThinking;
    try { localStorage.setItem(TUTOR_THINK_KEY, tutorThinking ? "1" : "0"); } catch (_) {}
    tutorRenderComposer();
}
function tutorKeydown(e, inputId) {
    // Enter 보내기 · Shift+Enter 줄바꿈 · 한글 조합 중 Enter 는 무시
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!tutorBusy) tutorSend(inputId);
    }
}
function tutorAutoGrow(el) {
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 200) + "px";
}
function tutorSendOrStop(inputId) {
    if (tutorBusy) tutorBusy.ctl.abort();
    else tutorSend(inputId);
}

// ---------- 보내기 ----------
async function tutorSend(inputId) {
    const input = document.getElementById(inputId);
    const text = input?.value.trim();
    if (!text || tutorBusy) return;
    if (!(await ensureOnDeviceAI(_t("AI 튜터")))) return;
    if (tutorBusy) return;   // 기다리는 사이 다른 창에서 보냈을 수 있다
    tutorEnsureLoaded();
    input.value = "";
    tutorAutoGrow(input);

    let chat = tutorActive();
    if (!chat) {
        chat = { id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                 title: tutorTitleFrom(text), createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
        tutorChats.push(chat);
        tutorActiveId = chat.id;
    }
    chat.messages.push({ role: "user", content: text });
    // AI 에는 최근 대화만, 생각·실패한 답은 빼고 보낸다
    const context = chat.messages.filter(m => m.content && !m.error).slice(-TUTOR_CONTEXT)
        .map(({ role, content }) => ({ role, content }));
    const reply = { role: "assistant", content: "", thought: "" };
    chat.messages.push(reply);
    chat.updatedAt = Date.now();
    const ctl = new AbortController();
    tutorBusy = { chatId: chat.id, ctl };
    tutorSave();
    tutorRender();

    const t0 = performance.now();
    const apply = (p) => {
        reply.thought = p.thought;
        reply.content = p.text;
        if (reply.thought && reply.content && !reply.thinkMs) reply.thinkMs = performance.now() - t0;   // 답이 시작된 순간 = 생각 끝
    };
    try {
        const res = await window.OnDevice.chatStream(context, {
            lang: I18N.lang,   // 설명 · 번역 · 거절 문구를 화면 언어로 (tutor.js chatSystem)
            thinking: tutorThinking,
            signal: ctl.signal,
            onUpdate: (p) => { apply(p); tutorPaintLive(reply); },
        });
        apply(res);
        if (reply.thought && !reply.thinkMs) reply.thinkMs = performance.now() - t0;
        if (ctl.signal.aborted) reply.stopped = true;
        else if (!reply.content) reply.error = "답변을 만들지 못했어요. 다시 물어봐 주세요.";   // i18n-ok: 저장되는 원문, 그릴 때 _t
    } catch (e) {
        console.error("[AI 튜터] 답변 실패:", e);
        reply.error = "오류가 났어요. 다시 시도해 주세요.";   // i18n-ok: 저장되는 원문, 그릴 때 _t
    } finally {
        tutorBusy = null;
        chat.updatedAt = Date.now();
        tutorSave();
        tutorRender();
    }
}

// ---------- 설정: 대화 기록 삭제 ----------
function renderTutorSettings() {   // app.js openProfile 이 부른다
    const box = document.getElementById("tutor-settings-body");
    if (!box) return;
    tutorEnsureLoaded();
    const n = tutorChats.length;
    // 설정 '데이터 관리' 칸의 한 줄 (설명 왼쪽 · 버튼 오른쪽)
    box.innerHTML = `<div class="set-row-txt">
            <b><span class="ico">${ICONS.chat}</span> ${_t("AI 튜터 대화 기록")}</b>
            <span class="muted">${_t("AI 튜터 대화는 이 브라우저에만 저장돼요. 삭제하면 되돌릴 수 없어요.")}</span>
        </div>
        <button class="btn-ghost danger set-row-btn" onclick="clearTutorHistory()"${n ? "" : " disabled"}>${_t("삭제 ({n}개)", { n })}</button>`;
}
async function clearTutorHistory() {
    tutorEnsureLoaded();
    if (!tutorChats.length) return;
    if (!await showConfirm(_t("대화 기록 삭제"), _t("AI 튜터 대화 {n}개를 모두 삭제할까요?\n삭제하면 되돌릴 수 없어요.", { n: tutorChats.length }),
        { okText: _t("삭제"), danger: true })) return;
    tutorBusy?.ctl.abort();
    tutorChats = [];
    tutorActiveId = null;
    tutorSave();
    tutorRender();
    renderTutorSettings();
    toast(_t("AI 튜터 대화 기록을 삭제했어요."), "success");
}

document.addEventListener("DOMContentLoaded", tutorRenderComposer);   // 보내기 · 생각 모드 버튼 첫 모양
