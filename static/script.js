/* ============================================================
   VoQuiz 소개 사이트 — 인터랙션
   - 스크롤 등장(.reveal → .in) + 형제끼리 시간차
   - 숫자 카운트업
   - 내비: 현재 섹션 링크 강조 (좁은 화면에선 메뉴 줄 가로 스크롤)
   - 소식 레일: 좌우 버튼
   (반복 애니메이션은 전부 CSS가 담당)
   ============================================================ */

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- 등장 (한 번만) ---------- */
const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
        if (!e.isIntersecting) return;
        e.target.classList.add("in");
        io.unobserve(e.target);
    });
}, { threshold: 0.15, rootMargin: "0px 0px -8% 0px" });

document.querySelectorAll(".reveal").forEach(el => {
    if (el.classList.contains("in")) return;
    // 같은 부모 안의 카드들은 살짝 시간차로
    const sibs = [...el.parentElement.children].filter(c => c.classList.contains("reveal"));
    const i = sibs.indexOf(el);
    if (i > 0) el.style.transitionDelay = Math.min(i * 70, 420) + "ms";
    io.observe(el);
});

/* ---------- 숫자 카운트업 ---------- */
const cio = new IntersectionObserver((entries) => {
    entries.forEach(e => {
        if (!e.isIntersecting) return;
        const el = e.target, dur = 1200, t0 = performance.now();
        const target = parseInt(el.textContent, 10);          // 관리자가 숫자를 바꿨으면 그 값으로
        if (isNaN(target) || el.isContentEditable) { cio.unobserve(el); return; }
        const step = (t) => {
            const k = Math.min((t - t0) / dur, 1);
            el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));   // easeOutCubic
            if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        cio.unobserve(el);
    });
}, { threshold: 0.6 });
if (!reduced) document.querySelectorAll("[data-count]").forEach(el => cio.observe(el));

/* ---------- 내비 상태 ---------- */
const nav = document.getElementById("nav");
const navLinks = [...document.querySelectorAll(".nav-links a")];
// 각 섹션은 data-nav 로 자기가 속한 메뉴를 가리킨다 (메뉴는 큰 묶음만 둔다)
const sections = [...document.querySelectorAll("[data-nav]")];

function update() {
    nav.classList.toggle("scrolled", window.scrollY > 8);
    // 화면 위쪽 1/3 지점을 지나간 마지막 섹션 = 현재 섹션
    const probe = window.innerHeight / 3;
    let current = null;
    for (const s of sections) if (s.getBoundingClientRect().top <= probe) current = s;
    navLinks.forEach(a => {
        const on = !!current && a.getAttribute("href") === current.dataset.nav;
        if (on && !a.classList.contains("on")) keepVisible(a);
        a.classList.toggle("on", on);
    });
}
// 좁은 화면에서 메뉴 줄이 가로로 넘칠 때, 현재 섹션 링크가 보이도록 그 줄만 스크롤
// (scrollIntoView는 페이지 전체를 움직이므로 쓰지 않는다)
const linkRow = document.querySelector(".nav-links");
function keepVisible(a) {
    if (!linkRow || linkRow.scrollWidth <= linkRow.clientWidth) return;
    const left = a.offsetLeft - (linkRow.clientWidth - a.offsetWidth) / 2;
    linkRow.scrollTo({ left, behavior: "smooth" });
}

let ticking = false;
function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { update(); ticking = false; });
}
window.addEventListener("scroll", onScroll, { passive: true });
window.addEventListener("resize", onScroll);
update();

/* ---------- 단어 띠: 끊김 없이 돌도록 한 벌을 복제 ----------
   load 시점에 복제해야 admin.js 가 적용한 문구 수정이 복제본에도 반영된다. */
window.addEventListener("load", () => {
    const track = document.querySelector(".mq-track");
    if (!track || track.querySelector("[data-clone]")) return;
    [...track.children].forEach(c => {
        const d = c.cloneNode(true);
        d.dataset.clone = "1";
        d.removeAttribute("data-edit");
        track.appendChild(d);
    });
});

/* ---------- 소식 레일 ---------- */
const rail = document.getElementById("news-rail");
const prev = document.getElementById("news-prev");
const next = document.getElementById("news-next");
if (rail) {
    const amount = () => (rail.querySelector(".news-card")?.offsetWidth || 310) + 14;
    prev.addEventListener("click", () => rail.scrollBy({ left: -amount(), behavior: "smooth" }));
    next.addEventListener("click", () => rail.scrollBy({ left: amount(), behavior: "smooth" }));
    const sync = () => {
        prev.disabled = rail.scrollLeft < 8;
        next.disabled = rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8;
    };
    rail.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
}
