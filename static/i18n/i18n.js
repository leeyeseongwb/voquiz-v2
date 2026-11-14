/* ============================================================
   화면 언어 (한국어 · English · 中文)
   ------------------------------------------------------------
   · 한국어 원문을 키로 쓰는 사전 (gettext 방식).
     코드 속 한국어는 그대로 두고 _t("한국어 원문") 으로 감싼다.
     한국어 화면이면 원문을 그대로 돌려준다 → 한국어 화면은 예전과 같다.
   · 사전은 app.en.js / app.zh.js / landing.en.js ... 가 I18N.add() 로 넣는다.
   · 정적 HTML 은 translateDom() 이 글자 노드 · 속성을 사전에서 찾아 바꾼다.
   · 고른 언어는 localStorage("voquiz_lang") 에 기억한다 (랜딩 · 앱 공용).
   · 일반 <script> 로 불러도, node 에서 import 해도 globalThis.I18N 이 생긴다.
   ============================================================ */
(function () {
    "use strict";
    const LANGS = ["ko", "en", "zh"];
    const LABELS = { ko: "한국어", en: "English", zh: "中文" };
    const HTML_LANG = { ko: "ko", en: "en", zh: "zh-CN" };
    const KEY = "voquiz_lang";
    const dicts = { en: {}, zh: {} };
    const patterns = { en: [], zh: [] };
    const HANGUL = /[가-힣]/;

    function store(k, v) {
        try {
            if (v === undefined) return localStorage.getItem(k);
            localStorage.setItem(k, v);
        } catch (e) { return null; }
    }

    function detect(navLang) {
        const l = String(navLang || "").toLowerCase();
        if (l.startsWith("zh")) return "zh";
        if (l.startsWith("ko")) return "ko";
        return "en";
    }

    function initialLang() {
        const saved = store(KEY);
        if (LANGS.includes(saved)) return saved;
        return detect(typeof navigator !== "undefined" ? (navigator.language || (navigator.languages || [])[0]) : "");
    }

    function fill(s, vars) {
        if (!vars) return s;
        return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null) ? String(vars[k]) : m);
    }

    const I18N = {
        LANGS, LABELS,
        lang: initialLang(),
        missing: new Set(),
        detect,

        add(lang, dict, pats) {
            if (!dicts[lang]) return;
            Object.assign(dicts[lang], dict || {});
            if (pats) patterns[lang].push(...pats);
        },

        // 표 하나로 두 언어: { "한국어": ["English", "中文"] }, 패턴 [[정규식, "English", "中文"]]
        addAll(table, pats) {
            const en = {}, zh = {};
            for (const [ko, [e, z]] of Object.entries(table || {})) { en[ko] = e; zh[ko] = z; }
            I18N.add("en", en, (pats || []).map(([re, e]) => [re, e]));
            I18N.add("zh", zh, (pats || []).map(([re, , z]) => [re, z]));
        },

        // 번역만 (자리표시 채우기 전). 사전에 없으면 null
        lookup(src) {
            return I18N.lookupIn(I18N.lang, src);
        },

        // 언어를 정해서 번역 찾기 (관리자 번역 패널이 화면 언어와 상관없이 en · zh 를 본다)
        lookupIn(lang, src) {
            const key = String(src).trim();
            const d = dicts[lang];
            if (!d || !key) return null;
            if (Object.prototype.hasOwnProperty.call(d, key)) return d[key];
            for (const [re, out] of patterns[lang]) {
                if (re.test(key)) return key.replace(re, out);
            }
            return null;
        },

        // translateDom 이 사전에서 찾을 한국어 문구를 모은다 (관리자 번역 패널: 빠진 번역 찾기)
        //   skipSel: 더 건너뛸 곳 (관리자 도구 · 소식 카드처럼 따로 모으는 곳)
        collect(root, skipSel) {
            if (typeof document === "undefined") return [];
            root = root || document.body;
            const sel = "script, style, [data-no-i18n], [data-clone]" + (skipSel ? ", " + skipSel : "");
            const skip = (el) => el && el.closest && el.closest(sel);
            const norm = (v) => String(v || "").replace(/\s+/g, " ").trim();
            const out = new Set();
            root.querySelectorAll("[data-i18n-html]").forEach(el => { if (!skip(el)) out.add(norm(el.innerHTML)); });
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                const n = walker.currentNode, el = n.parentElement;
                if (!HANGUL.test(n.nodeValue) || skip(el) || (el && el.closest("[data-i18n-html]"))) continue;
                out.add(norm(n.nodeValue));
            }
            ["placeholder", "title", "aria-label", "data-tip", "alt"].forEach(a => {
                root.querySelectorAll(`[${a}]`).forEach(el => { if (!skip(el)) out.add(norm(el.getAttribute(a))); });
            });
            out.add(norm(document.title));
            const desc = document.querySelector('meta[name="description"]');
            if (desc) out.add(norm(desc.content));
            return [...out].filter(s => HANGUL.test(s));
        },

        t(src, vars) {
            if (src === null || src === undefined) return "";
            src = String(src);
            if (I18N.lang === "ko" || !src.trim()) return fill(src, vars);
            const hit = I18N.lookup(src);
            if (hit !== null) {
                // 앞뒤 공백은 원문 그대로 (HTML 조각을 이어 붙이는 곳이 많다)
                const lead = src.match(/^\s*/)[0], trail = src.match(/\s*$/)[0];
                return fill(lead + hit + trail, vars);
            }
            if (HANGUL.test(src) && !I18N.missing.has(src)) {
                I18N.missing.add(src);
                if (store("voquiz_i18n_debug") === "1") console.warn("[i18n] 번역 없음:", JSON.stringify(src));
            }
            return fill(src, vars);
        },

        setLang(lang) {
            if (!LANGS.includes(lang)) return;
            store(KEY, lang);
            location.reload();
        },

        // 언어 고르기 메뉴 (select)
        menuHTML(cls) {
            const opts = LANGS.map(l => `<option value="${l}"${l === I18N.lang ? " selected" : ""}>${LABELS[l]}</option>`).join("");
            return `<label class="lang-select ${cls || ""}" data-no-i18n><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`
                + `<select aria-label="Language" onchange="I18N.setLang(this.value)">${opts}</select></label>`;
        },

        // 언어 고르기 팝업 (랜딩): 지구본 버튼을 누르면 세 언어 목록이 카드로 펼쳐진다
        popHTML(cls) {
            const check = `<svg class="lp-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
            const items = LANGS.map(l => {
                const on = l === I18N.lang;
                return `<li role="none"><button type="button" role="menuitemradio" aria-checked="${on}" class="lp-item${on ? " on" : ""}" lang="${HTML_LANG[l]}"`
                    + ` onclick="${on ? "I18N.closePops()" : `I18N.setLang('${l}')`}"><span class="lp-name">${LABELS[l]}</span>`
                    + `<span class="lp-code">${l.toUpperCase()}</span>${check}</button></li>`;
            }).join("");
            return `<div class="lang-pop ${cls || ""}" data-no-i18n>`
                + `<button type="button" class="lang-pop-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Language" onclick="I18N.togglePop(this)">`
                + `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`
                + `<span class="lp-cur">${LABELS[I18N.lang]}</span>`
                + `<svg class="lp-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`
                + `<ul class="lang-pop-menu" role="menu">${items}</ul></div>`;
        },
        togglePop(btn) {
            const box = btn.closest(".lang-pop");
            const open = !box.classList.contains("open");
            I18N.closePops();
            box.classList.toggle("open", open);
            btn.setAttribute("aria-expanded", String(open));
            if (open) box.querySelector(".lp-item.on")?.focus();
            if (!I18N._popBound) {   // 바깥을 누르거나 Esc 면 닫는다 (한 번만 등록)
                I18N._popBound = true;
                document.addEventListener("click", (e) => { if (!e.target.closest(".lang-pop")) I18N.closePops(); });
                document.addEventListener("keydown", (e) => {
                    if (e.key !== "Escape" || !document.querySelector(".lang-pop.open")) return;
                    const b = document.querySelector(".lang-pop.open .lang-pop-btn");
                    I18N.closePops(); b?.focus();
                });
            }
        },
        closePops() {
            document.querySelectorAll(".lang-pop.open").forEach(el => {
                el.classList.remove("open");
                el.querySelector(".lang-pop-btn")?.setAttribute("aria-expanded", "false");
            });
        },

        // 언어 고르기 버튼 (앱): 세 언어가 한 줄로 다 보이고 눌러서 바로 고른다
        segHTML(cls) {
            const btns = LANGS.map(l => {
                const on = l === I18N.lang;
                return `<button type="button" role="radio" aria-checked="${on}" class="lang-seg-btn${on ? " on" : ""}"`
                    + ` lang="${HTML_LANG[l]}"${on ? "" : ` onclick="I18N.setLang('${l}')"`}>${LABELS[l]}</button>`;
            }).join("");
            return `<div class="lang-seg ${cls || ""}" role="radiogroup" aria-label="Language" data-no-i18n>${btns}</div>`;
        },

        // 정적 HTML 번역. 이미 번역된 글자는 사전에 없으니 여러 번 불러도 안전하다.
        translateDom(root) {
            if (typeof document === "undefined") return;
            document.documentElement.lang = HTML_LANG[I18N.lang];
            if (I18N.lang === "ko") return;
            root = root || document.body;
            const skip = (el) => el && el.closest && el.closest("script, style, [data-no-i18n]");
            // 0) 같은 한국어라도 뜻이 다른 곳: data-i18n="키" 의 번역으로
            root.querySelectorAll("[data-i18n]").forEach(el => {
                const hit = I18N.lookup(el.dataset.i18n);
                if (hit !== null) { el.textContent = hit; el.setAttribute("data-no-i18n", ""); }
            });
            // 1) <b> 등이 섞인 문장: 요소 innerHTML 째로
            root.querySelectorAll("[data-i18n-html]").forEach(el => {
                if (skip(el)) return;
                const hit = I18N.lookup(el.innerHTML.replace(/\s+/g, " ").trim());
                if (hit !== null) el.innerHTML = hit;
            });
            // 2) 글자 노드
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            const nodes = [];
            while (walker.nextNode()) nodes.push(walker.currentNode);
            nodes.forEach(n => {
                const v = n.nodeValue;
                if (!HANGUL.test(v) || skip(n.parentElement)) return;
                const out = I18N.t(v.replace(/\s+/g, " "));
                if (out.trim() !== v.replace(/\s+/g, " ").trim()) {
                    const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
                    n.nodeValue = lead + out.trim() + trail;
                }
            });
            // 3) 속성
            ["placeholder", "title", "aria-label", "data-tip", "alt"].forEach(a => {
                root.querySelectorAll(`[${a}]`).forEach(el => {
                    const v = el.getAttribute(a);
                    if (!HANGUL.test(v) || skip(el)) return;
                    el.setAttribute(a, I18N.t(v));
                });
            });
            if (HANGUL.test(document.title)) document.title = I18N.t(document.title);
            const desc = document.querySelector('meta[name="description"]');
            if (desc && HANGUL.test(desc.content)) desc.content = I18N.t(desc.content);
        },
    };

    globalThis.I18N = I18N;
    globalThis._t = I18N.t;   // 기존 코드에 지역 변수 t 가 많아서 전역 이름은 _t
})();
