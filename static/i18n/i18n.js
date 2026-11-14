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
            const key = String(src).trim();
            const d = dicts[I18N.lang];
            if (!d || !key) return null;
            if (Object.prototype.hasOwnProperty.call(d, key)) return d[key];
            for (const [re, out] of patterns[I18N.lang]) {
                if (re.test(key)) return key.replace(re, out);
            }
            return null;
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
