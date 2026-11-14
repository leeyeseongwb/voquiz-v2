"""
pdf_export.py
-------------
시험지 / 정답지 / 응시 결과 / 학습 리포트를 PDF 로 내보내는 모듈. (reportlab 사용)

디자인은 앱 라이트 모드(static/app/style.css 의 v2 :root 변수)와 같은 색 · 카드 모양을 쓴다.
한글 표시를 위해 fonts/ 폴더의 나눔 폰트를 등록한다.
문제 스키마는 generateQuiz.js 와 동일: type = "mc" | "written" (+ toefl 은 passage).
"""

import os
import re
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.lib.colors import Color, HexColor, white

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.path.join(BASE_DIR, "fonts")
LOGO_PATH = os.path.join(BASE_DIR, "static", "app", "VoQuiz_Logo_Light.png")
LABELS = ["A", "B", "C", "D", "E"]

# ---- 디자인 토큰: 앱 라이트 모드와 같은 색 (style.css v2 리디자인 :root) ----
INK = HexColor("#0e1016")         # --text
MUTED = HexColor("#6b7080")       # --muted
LINE = HexColor("#e1dfd6")        # --border
CARD2 = HexColor("#f6f5f0")       # --card-2 (#f1f0e9) 를 인쇄용으로 살짝 옅게
BRAND = HexColor("#3f5bf1")       # --primary
BRAND_SOFT = HexColor("#e9edff")  # --brand-soft
GREEN = HexColor("#1f9d55")       # --green
GREEN_SOFT = HexColor("#e6f4ec")
RED = HexColor("#e5484d")         # --red
RED_SOFT = HexColor("#fdecec")

# ---- 쪽 여백 ----
ML = MR = 46          # 좌우
MB = 54               # 본문이 내려갈 수 있는 맨 아래 (그 아래는 쪽번호)
COL_GAP = 22          # 2단 사이

FORMAT_LABELS = {
    "toefl": "TOEFL Style",
    "sat": "SAT Style",
    "word_to_meaning": "단어 보고 뜻 선택",
    "meaning_to_word": "뜻 보고 단어 선택",
    "fill_meaning": "단어 보고 뜻 쓰기",
}

# 시험지 · 정답지 PDF 에 들어가는 문구 (옵션 lang). 미리보기(app.js PDF_TEXT)와 같은 내용
QUIZ_TEXT = {
    "ko": {"doc": "단어 시험지", "answers": "정답 · 해설", "count": "{n}문항", "fields": ("이름", "날짜", "점수"),
           "range": "{a}–{b}번", "one": "{a}번", "cont": " (이어서)", "fill": "빈칸에 알맞은 글자를 채워 단어를 완성하세요.",
           "heads": ("번호", "단어", "뜻", "정답"), "key": "빠른 정답",
           "fmt": {"word_to_meaning": "단어 보고 뜻 선택", "meaning_to_word": "뜻 보고 단어 선택", "fill_meaning": "단어 보고 뜻 쓰기"}},
    "en": {"doc": "Vocabulary Test", "answers": "Answer Key", "count": "{n} questions", "fields": ("Name", "Date", "Score"),
           "range": "Q{a}–{b}", "one": "Q{a}", "cont": " (cont.)", "fill": "Fill in the missing letters to complete each word.",
           "heads": ("No.", "Word", "Meaning", "Answer"), "key": "Quick Answers",
           "fmt": {"word_to_meaning": "Word → Meaning", "meaning_to_word": "Meaning → Word", "fill_meaning": "Write the Meaning"}},
    "zh": {"doc": "单词测验", "answers": "答案与解析", "count": "共{n}题", "fields": ("姓名", "日期", "分数"),
           "range": "第{a}–{b}题", "one": "第{a}题", "cont": "（续）", "fill": "请补全空格中的字母，完成单词。",
           "heads": ("序号", "单词", "词义", "答案"), "key": "答案速查",
           "fmt": {"word_to_meaning": "看单词选词义", "meaning_to_word": "看词义选单词", "fill_meaning": "看单词写词义"}},
    "ja": {"doc": "単語テスト", "answers": "解答・解説", "count": "全{n}問", "fields": ("名前", "日付", "点数"),
           "range": "問{a}–{b}", "one": "問{a}", "cont": "（続き）", "fill": "空欄に文字を補って単語を完成させましょう。",
           "heads": ("番号", "単語", "意味", "解答"), "key": "解答一覧",
           "fmt": {"word_to_meaning": "単語から意味を選ぶ", "meaning_to_word": "意味から単語を選ぶ", "fill_meaning": "単語の意味を書く"}},
}

# 응시 결과 · 학습 리포트 PDF 문구 (옵션 lang = 앱 화면 언어 ko | en | zh). 앱 report.js · 결과 화면과 같은 말
REPORT_TEXT = {
    "ko": {"result": "시험 결과", "result_label": "응시 결과", "result_footer": "{name} · 결과", "taken": "{d} 응시",
           "took": "소요 {t}", "min_sec": "{m}분 {s}초", "sec": "{s}초", "score": "점수",
           "correct": "정답", "wrong": "오답", "blank": "미응답", "of_total": "{lab}  ·  {n}문항 중",
           "by_q": "문항별 결과", "your": "내 답", "answer": "정답", "expl": "해설", "no_q": "문항 정보가 없어요.",
           "no_ans": "(미응답)",
           "learner": "학습자", "progress_label": "학습 리포트", "progress_title": "{nick}님의 학습 리포트",
           "generated": "생성일 {d}", "wordbooks": "단어장", "words": "총 단어", "exams": "시험지", "attempts": "응시 횟수",
           "avg": "평균 점수", "best": "최고 점수", "trend": "점수 추이", "last_n": "최근 {n}회",
           "no_attempts": "아직 응시 기록이 없어요.", "recent": "최근 응시", "no_recent": "최근 응시한 시험이 없어요."},
    "en": {"result": "Test results", "result_label": "Attempt results", "result_footer": "{name} · Results", "taken": "Taken {d}",
           "took": "Time {t}", "min_sec": "{m} min {s} s", "sec": "{s} s", "score": "Score",
           "correct": "Correct", "wrong": "Wrong", "blank": "Blank", "of_total": "{lab}  ·  of {n}",
           "by_q": "Results by question", "your": "Yours", "answer": "Answer", "expl": "Note", "no_q": "No question details.",
           "no_ans": "(no answer)",
           "learner": "Learner", "progress_label": "Progress report", "progress_title": "{nick}'s progress report",
           "generated": "Created {d}", "wordbooks": "Wordbooks", "words": "Total words", "exams": "Tests", "attempts": "Attempts",
           "avg": "Average score", "best": "Best score", "trend": "Score trend", "last_n": "Last {n}",
           "no_attempts": "No attempts yet.", "recent": "Recent attempts", "no_recent": "No recent attempts."},
    "zh": {"result": "测验结果", "result_label": "答题结果", "result_footer": "{name} · 结果", "taken": "{d} 答题",
           "took": "用时 {t}", "min_sec": "{m}分{s}秒", "sec": "{s}秒", "score": "分数",
           "correct": "正确", "wrong": "错误", "blank": "未作答", "of_total": "{lab}  ·  共{n}题",
           "by_q": "每题结果", "your": "我的答案", "answer": "答案", "expl": "解析", "no_q": "没有题目信息。",
           "no_ans": "（未作答）",
           "learner": "学习者", "progress_label": "学习报告", "progress_title": "{nick} 的学习报告",
           "generated": "生成于 {d}", "wordbooks": "单词本", "words": "单词总数", "exams": "试卷", "attempts": "答题次数",
           "avg": "平均分", "best": "最高分", "trend": "分数趋势", "last_n": "最近 {n} 次",
           "no_attempts": "还没有答题记录。", "recent": "最近答题", "no_recent": "最近没有答题记录。"},
}
# 채점(gradeExam.js)이 결과에 남기는 고정 피드백 → PDF 언어로 (AI 가 쓴 피드백은 그대로)
_FEEDBACK = {
    "정확해요!": {"en": "Correct!", "zh": "正确！"},
    "정답과 일치하지 않습니다.": {"en": "Doesn't match the answer.", "zh": "与正确答案不一致。"},
    "답안을 작성하지 않았습니다.": {"en": "No answer was written.", "zh": "未作答。"},
}
_FEEDBACK_ANSWER = {"en": "Answer: {a}", "zh": "正确答案：{a}"}


def report_lang(lang):
    """응시 결과 · 학습 리포트 PDF 언어. ko | en | zh 외에는 ko. zh 인데 중국어 폰트가 없으면 en."""
    lang = lang if lang in REPORT_TEXT else "ko"
    if lang == "zh" and not _cjk_fonts():
        print(f"[pdf_export] fonts/{CJK_FILES[1]} 이 없어 리포트 PDF 문구를 영어로 바꿉니다")
        lang = "en"
    return lang


def report_feedback(text, lang):
    """채점 결과의 고정 피드백 문구를 lang 으로. 모르는 글(AI 피드백 등)은 그대로."""
    s = str(text or "")
    if lang == "ko":
        return s
    if s.strip() in _FEEDBACK:
        return _FEEDBACK[s.strip()][lang]
    m = re.match(r"^정답은 (.+)$", s.strip())
    return _FEEDBACK_ANSWER[lang].format(a=m.group(1)) if m else s


# 나눔 폰트에 없는 글자(중국어 간체 · 번체 한자 · 일본어 가나)는 이 폰트로 대신 그린다 (_Canvas 가 글자 단위로 바꿔 끼움)
CJK_FILES = ("NotoSansSC-Bold.ttf", "NotoSansSC-Regular.ttf")

# 사용자가 고를 수 있는 서체 (한글 렌더 가능한 것만)
_FONTS_READY = {}


def _register_fonts():
    """서체 등록(한 번만). 반환: {style: (bold_font, regular_font)} 딕셔너리."""
    global _FONTS_READY
    if _FONTS_READY:
        return _FONTS_READY
    reg = {}

    def _ttf(style, bold_file, reg_file):
        """스타일별 진짜 한국어 TTF 등록 (한국어·영어 모두 깔끔). 성공 시 True."""
        try:
            pdfmetrics.registerFont(TTFont(f"{style}B", os.path.join(FONT_DIR, bold_file)))
            pdfmetrics.registerFont(TTFont(f"{style}R", os.path.join(FONT_DIR, reg_file)))
            reg[style] = (f"{style}B", f"{style}R")
            return True
        except Exception:
            return False

    # 세 서체 모두 나눔 TTF 사용 (CID 폰트는 영어 자간이 깨져서 안 씀)
    _ttf("round", "NanumSquareRoundB.ttf", "NanumSquareRoundR.ttf")
    _ttf("gothic", "NanumGothic-Bold.ttf", "NanumGothic-Regular.ttf")
    _ttf("myeongjo", "NanumMyeongjo-Bold.ttf", "NanumMyeongjo-Regular.ttf")

    # TTF 로드 실패 시에도 한글이 나오도록 한국어 CID 폰트로 폴백
    for style, cid in (("round", "HYGothic-Medium"), ("gothic", "HYGothic-Medium"), ("myeongjo", "HYSMyeongJo-Medium")):
        if style not in reg:
            try:
                pdfmetrics.registerFont(UnicodeCIDFont(cid))
                reg[style] = (cid, cid)
            except Exception:
                reg[style] = ("Helvetica-Bold", "Helvetica")
    _FONTS_READY = reg
    return reg


def _pick_fonts(style):
    reg = _register_fonts()
    return reg.get(style, reg["round"])


_CJK = None      # (bold, regular) 대체 폰트 이름. 파일이 없으면 ()
_CMAPS = {}      # 폰트 이름 → 그 폰트에 있는 글자 코드 모음


def _cjk_fonts():
    """중국어 · 일본어 대체 폰트 (필요할 때 처음 한 번만 등록 — 파일이 커서 느리다)."""
    global _CJK
    if _CJK is None:
        try:
            pdfmetrics.registerFont(TTFont("cjkR", os.path.join(FONT_DIR, CJK_FILES[1])))
            _CJK = ("cjkR", "cjkR")
            if os.path.exists(os.path.join(FONT_DIR, CJK_FILES[0])):   # 굵은 폰트는 있으면 쓰고, 없으면 보통 굵기로
                pdfmetrics.registerFont(TTFont("cjkB", os.path.join(FONT_DIR, CJK_FILES[0])))
                _CJK = ("cjkB", "cjkR")
        except Exception:
            _CJK = ()
    return _CJK


def _cmap(name):
    if name not in _CMAPS:
        face = getattr(pdfmetrics.getFont(name), "face", None)
        _CMAPS[name] = set(face.charToGlyph) if face is not None and hasattr(face, "charToGlyph") else None
    return _CMAPS[name]


def _font_runs(text, font):
    """글을 [(조각, 폰트)] 로 나눈다. 지금 폰트에 없는 글자만 대체 폰트로 (굵기는 이름 끝 B 로 맞춘다)."""
    have = _cmap(font)
    if have is None or all(ord(ch) in have for ch in text):
        return [(text, font)]
    alt = _cjk_fonts()
    if not alt:
        return [(text, font)]
    alt = alt[0] if font.endswith("B") else alt[1]
    alt_have = _cmap(alt)
    runs = []
    for ch in text:
        f = alt if ord(ch) not in have and ord(ch) in alt_have else font
        if runs and runs[-1][1] == f:
            runs[-1][0] += ch
        else:
            runs.append([ch, f])
    return [(t, f) for t, f in runs]


def _wrap_w(c, text, font, size, maxw):
    """폭(maxw) 기준 줄바꿈. 한글은 글자 단위, 영문은 되도록 단어 단위. 글 안의 \n 은 그대로 줄바꿈 (SAT 문단 · 질문)."""
    text = str(text or "")
    if "\n" in text:
        return [ln for part in text.split("\n") for ln in (_wrap_w(c, part, font, size, maxw) if part.strip() else [""])]
    lines, cur, last_space = [], "", -1
    for ch in text:
        trial = cur + ch
        if c.stringWidth(trial, font, size) > maxw and cur:
            if last_space > 0 and ch != " ":
                lines.append(cur[:last_space].rstrip())
                cur = cur[last_space:].lstrip() + ch
            else:
                lines.append(cur)
                cur = ch
            last_space = -1
        else:
            cur = trial
            if ch == " ":
                last_space = len(cur) - 1
    if cur:
        lines.append(cur)
    return lines or [""]


def _fit(c, text, font, size, maxw):
    """한 줄에 안 들어가면 뒤를 잘라 '…' 를 붙인다."""
    text = str(text or "")
    if c.stringWidth(text, font, size) <= maxw:
        return text
    while text and c.stringWidth(text + "…", font, size) > maxw:
        text = text[:-1]
    return text + "…"


def _clip_lines(lines, n):
    """줄 목록을 n 줄까지만 (넘치면 마지막 줄 끝에 '…')."""
    if len(lines) <= n:
        return lines
    return lines[:n - 1] + [lines[n - 1].rstrip() + " …"]


def _fmt_date(iso):
    from datetime import datetime as _dt
    try:
        return _dt.fromisoformat(str(iso).replace("Z", "+00:00")).strftime("%Y.%m.%d %H:%M")
    except Exception:
        return str(iso or "")[:16]


def _fmt_secs(s, lang="ko"):
    s = int(s or 0)
    if s <= 0:
        return ""
    m, s = divmod(s, 60)
    t = REPORT_TEXT[lang]
    return t["min_sec"].format(m=m, s=s) if m else t["sec"].format(s=s)


# ------------------------------------------------------------------
# 로고 (투명 여백을 잘라 머리말에 쓴다) · 무료 워터마크
# ------------------------------------------------------------------
_LOGO = None


def _get_logo():
    """여백을 잘라낸 로고 PNG 경로와 가로/세로 비율 (한 번만 만든다). 실패하면 ("", 0)."""
    global _LOGO
    if _LOGO is not None:
        return _LOGO
    try:
        from PIL import Image
        import tempfile
        im = Image.open(LOGO_PATH).convert("RGBA")
        im = im.crop(im.split()[3].getbbox())
        out = os.path.join(tempfile.gettempdir(), "voquiz_pdf_logo.png")
        im.save(out)
        _LOGO = (out, im.width / im.height)
    except Exception:
        _LOGO = ("", 0)
    return _LOGO


def _watermark(c, w, h, text="VoQuiz 무료"):
    c.saveState()
    c.setFillColor(Color(0.6, 0.6, 0.6, alpha=0.12))
    c.setFont("Helvetica-Bold", 60)
    c.translate(w / 2, h / 2)
    c.rotate(35)
    c.drawCentredString(0, 0, text)
    c.restoreState()


# ------------------------------------------------------------------
# 쪽 머리말 · 꼬리말이 붙는 캔버스
#   전체 쪽수는 다 그린 뒤에야 알 수 있어서, 쪽마다 상태를 모아 두었다가 save() 때 머리말/쪽번호를 그린다.
# ------------------------------------------------------------------
class _Canvas(canvas.Canvas):
    def __init__(self, filename, label="", footer="", brand=True, fonts=None, watermark=False):
        super().__init__(filename, pagesize=A4)
        self._states = []
        self.label, self.footer, self.brand, self.wm = label, footer, brand, watermark
        self.t = QUIZ_TEXT["ko"]   # 시험지 · 정답지 문구 (create_quiz_pdf 가 lang 에 맞춰 바꾼다)
        self.bold, self.body = fonts or _pick_fonts("round")
        self.setTitle(footer or label or "VoQuiz")
        self.setAuthor("VoQuiz")

    # 모든 글 그리기 · 폭 재기를 여기로 모아, 나눔 폰트에 없는 글자는 대체 폰트로 그린다
    def stringWidth(self, text, fontName=None, fontSize=None):
        fontName, fontSize = fontName or self._fontname, fontSize or self._fontsize
        return sum(pdfmetrics.stringWidth(t, f, fontSize) for t, f in _font_runs(str(text), fontName))

    def drawString(self, x, y, text, *args, **kw):
        runs = _font_runs(str(text), self._fontname)
        if len(runs) == 1 and runs[0][1] == self._fontname:   # 대체 폰트가 필요 없는 글 (거의 전부)
            return super().drawString(x, y, text, *args, **kw)
        font, size = self._fontname, self._fontsize
        for t, f in runs:
            self.setFont(f, size)
            super().drawString(x, y, t)
            x += pdfmetrics.stringWidth(t, f, size)
        self.setFont(font, size)

    def drawCentredString(self, x, y, text, *args, **kw):
        self.drawString(x - self.stringWidth(text) / 2, y, text)

    def drawRightString(self, x, y, text, *args, **kw):
        self.drawString(x - self.stringWidth(text), y, text)

    def content_top(self):
        """본문이 시작하는 높이 (머리말 아래)."""
        return A4[1] - (70 if self.brand else 46)

    def showPage(self):
        self._states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        self.showPage()   # 마지막 쪽
        total = len(self._states)
        for st in self._states:
            self.__dict__.update(st)
            self._chrome(total)
            canvas.Canvas.showPage(self)
        canvas.Canvas.save(self)

    def _chrome(self, total):
        w, h = A4
        n = self._pageNumber
        self.saveState()
        if self.wm:
            _watermark(self, w, h)
        if self.brand:
            path, ratio = _get_logo()
            lh = 18
            if path:
                self.drawImage(path, ML, h - 42, width=lh * ratio, height=lh, mask="auto")
            else:
                self.setFillColor(BRAND); self.setFont("Helvetica-Bold", 12)
                self.drawString(ML, h - 37, "VoQuiz")
            if self.label:
                self.setFillColor(MUTED); self.setFont(self.body, 8)
                self.drawRightString(w - MR, h - 35, self.label)
            self.setStrokeColor(LINE); self.setLineWidth(0.8)
            self.line(ML, h - 50, w - MR, h - 50)
        # 꼬리말: 왼쪽 제목 · 오른쪽 쪽번호
        self.setFillColor(MUTED); self.setFont(self.body, 7.5)
        if self.footer:
            self.drawString(ML, 30, _fit(self, self.footer, self.body, 7.5, w - ML - MR - 60))
        self.drawRightString(w - MR, 30, f"{n} / {total}")
        self.restoreState()


class _Flow:
    """단(column) 흐름: 블록을 위에서 아래로 쌓고, 넘치면 다음 단 → 다음 쪽."""

    def __init__(self, c, top, cols=1, gap=COL_GAP):
        self.c, self.cols, self.ci, self.gap = c, cols, 0, gap
        self.col_w = (A4[0] - ML - MR - gap * (cols - 1)) / cols
        self.top = self.y = top     # 첫 쪽은 머리말(제목 · 이름칸) 아래에서 시작
        self.fresh = True           # 지금 단의 맨 위인지 (표 머리 다시 그리기 · 빈 단 넘김 방지)

    @property
    def x(self):
        return ML + self.ci * (self.col_w + self.gap)

    @property
    def room(self):
        return self.y - MB

    @property
    def full(self):
        """새 단 하나의 전체 높이."""
        return self.c.content_top() - MB

    def next(self):
        if self.ci < self.cols - 1:
            self.ci += 1
        else:
            self.c.showPage()
            self.ci = 0
            self.top = self.c.content_top()
        self.y = self.top
        self.fresh = True

    def need(self, h):
        """h 만큼 자리가 없으면 다음 단으로 (단 맨 위면 넘치더라도 그대로 그린다)."""
        if h > self.room and not self.fresh:
            self.next()

    def advance(self, h):
        self.y -= h
        self.fresh = False


# ------------------------------------------------------------------
# 작은 그림 조각
# ------------------------------------------------------------------
def _pill(c, x, y, text, font, size, fg, bg, pad=6, h=None):
    """둥근 알약 모양 이름표. (x, y) = 왼쪽 아래. 반환: 폭."""
    h = h or size + 7
    tw = c.stringWidth(text, font, size)
    w = tw + pad * 2
    c.setFillColor(bg); c.roundRect(x, y, w, h, h / 2, stroke=0, fill=1)
    c.setFillColor(fg); c.setFont(font, size)
    c.drawCentredString(x + w / 2, y + (h - size * 0.72) / 2, text)
    return w


def _num_badge(c, x, base, num, font, fs, w):
    """문항 번호: 브랜드색 옅은 알약. base = 문항 첫 줄의 글자 바닥선."""
    h = fs + 6
    y = base + fs * 0.34 - h / 2
    c.setFillColor(BRAND_SOFT); c.roundRect(x, y, w, h, h / 2, stroke=0, fill=1)
    c.setFillColor(BRAND); c.setFont(font, fs - 1)
    c.drawCentredString(x + w / 2, y + (h - (fs - 1) * 0.72) / 2, str(num))


def _status_dot(c, cx, cy, ok, r=7):
    """정답(초록 체크) · 오답(빨강 X) 동그라미. 폰트에 ✓ 글자가 없어서 선으로 그린다."""
    c.saveState()
    c.setFillColor(GREEN if ok else RED); c.circle(cx, cy, r, stroke=0, fill=1)
    c.setStrokeColor(white); c.setLineWidth(1.5); c.setLineCap(1); c.setLineJoin(1)
    if ok:
        p = c.beginPath()
        p.moveTo(cx - r * 0.42, cy + r * 0.02); p.lineTo(cx - r * 0.1, cy - r * 0.32); p.lineTo(cx + r * 0.45, cy + r * 0.3)
        c.drawPath(p, stroke=1, fill=0)
    else:
        d = r * 0.34
        c.line(cx - d, cy - d, cx + d, cy + d); c.line(cx - d, cy + d, cx + d, cy - d)
    c.restoreState()


def _card(c, x, y, w, h, fill=CARD2, stroke=LINE, r=8):
    c.setFillColor(fill); c.setLineWidth(0.8)
    if stroke:
        c.setStrokeColor(stroke)
    c.roundRect(x, y, w, h, r, stroke=1 if stroke else 0, fill=1)


# ---- 꾸밈이 섞인 글 (TOEFL 빈칸 번호 · SAT 밑줄) ----
#   unit = 띄어쓰기로 끊기지 않는 덩어리 = [(글, 폰트, 크기, 색, 꾸밈)]  꾸밈: None | "pill" | "u"
def _flow_units(c, units, maxw, space_w):
    lines, cur, cw = [], [], 0
    for u in units:
        uw = sum(_seg_w(c, s) for s in u)
        add = uw + (space_w if cur else 0)
        if cur and cw + add > maxw:
            lines.append(cur)
            cur, cw = [u], uw
        else:
            cur.append(u)
            cw += add
    if cur:
        lines.append(cur)
    return lines


def _seg_w(c, seg):
    text, font, size, _, deco = seg
    return c.stringWidth(text, font, size) + (6 if deco == "pill" else 0)


def _draw_units(c, x, base, line, space_w):
    for i, u in enumerate(line):
        if i:
            x += space_w
        for seg in u:
            text, font, size, color, deco = seg
            sw = _seg_w(c, seg)
            if deco == "pill":
                h = size + 4
                c.setFillColor(BRAND_SOFT); c.roundRect(x, base - 2.4, sw, h, 3, stroke=0, fill=1)
                c.setFillColor(color); c.setFont(font, size); c.drawString(x + 3, base, text)
                x += sw + 1.5
                continue
            c.setFillColor(color); c.setFont(font, size); c.drawString(x, base, text)
            if deco == "u":
                c.setStrokeColor(color); c.setLineWidth(0.8); c.line(x, base - 1.8, x + sw, base - 1.8)
            x += sw


def _text_units(text, font, size, color=INK, underline_word=None):
    """일반 글 → unit 목록 (줄바꿈 \n 은 빈 unit 'BR' 로)."""
    units = []
    for pi, para in enumerate(str(text or "").split("\n")):
        if pi:
            units.append("BR")
        for word in para.split():
            deco = None
            if underline_word and re.sub(r"[^\w-]", "", word).lower() == underline_word.lower():
                deco = "u"
            units.append([(word, font, size, color, deco)])
    return units


def _flow_text(c, units, maxw, space_w):
    """'BR' 을 줄바꿈으로 처리하며 줄 목록을 만든다 (빈 줄은 [])."""
    lines, chunk = [], []
    for u in units + ["BR"]:
        if u == "BR":
            lines.extend(_flow_units(c, chunk, maxw, space_w) if chunk else [[]])
            chunk = []
        else:
            chunk.append(u)
    return lines


# ------------------------------------------------------------------
# 시험지 · 정답지
# ------------------------------------------------------------------
def table_ok(quiz_list):
    """표(촘촘한 칸) 레이아웃이 되는 시험지인지: 문단 없는 주관식(뜻 쓰기)만."""
    return bool(quiz_list) and all(q.get("type") == "written" and not q.get("passage") for q in quiz_list)


def create_quiz_pdf(quiz_list, filename, options=None, title_text=None):
    """
    옵션(options)에 따라 커스텀 시험지 PDF 생성.
    options: {title, font(round/myeongjo/gothic), font_size, columns(1~4, 문항형은 2까지), spacing,
              layout(list/table), numbers(표 번호 칸), fill(표를 쪽 끝까지 늘리기), lang(ko/en/zh/ja — PDF 문구 언어),
              show_title(제목), show_meta(형식 · 문항 수 줄), header_fields, show_school(상단 로고), watermark, kind(quiz/answers), format}
    """
    o = dict(options or {})
    title = o.get("title") or title_text or "Vocabulary Quiz"
    kind = o.get("kind", "quiz")   # quiz(문제지) | answers(정답·해설지, 별도 파일)
    fs = min(max(int(o.get("font_size", 10)), 6), 18)
    gap = min(max(int(o.get("spacing", 8)), 0), 24)
    bold, body = _pick_fonts(o.get("font", "round"))
    table = o.get("layout") == "table" and table_ok(quiz_list)
    cols = min(max(int(o.get("columns", 1)), 1), 4 if table else 2)   # 표는 4단까지, 문항형은 2단까지
    lang = o.get("lang") if o.get("lang") in QUIZ_TEXT else "ko"
    if lang in ("zh", "ja") and not _cjk_fonts():
        # 대체 폰트 파일(fonts/NotoSansSC-Regular.ttf)이 없으면 중국어 · 일본어 문구가 빈칸으로 찍히니 영어로 대신
        print(f"[pdf_export] fonts/{CJK_FILES[1]} 이 없어 PDF 문구를 영어로 바꿉니다 (lang={lang})")
        lang = "en"
    t = QUIZ_TEXT[lang]
    fmt = o.get("format") or ""
    fmt_label = t["fmt"].get(fmt) or FORMAT_LABELS.get(fmt, "")

    c = _Canvas(filename, label=t["answers"] if kind == "answers" else t["doc"], footer=title,
                brand=o.get("show_school", True), fonts=(bold, body), watermark=o.get("watermark"))
    c.t = t
    n = len(quiz_list)

    # ---------- 머리말 (첫 쪽만): 제목 · 형식/문항 수 · 이름/날짜/점수 칸 ----------
    w, h = A4
    y = c.content_top()
    # 정답지는 어떤 시험지의 정답인지 알아야 해서 제목 · 형식 줄을 늘 보여 준다
    if o.get("show_title", True) or kind == "answers":
        tlines = _clip_lines(_wrap_w(c, title, bold, 20, w - ML - MR), 2)
        for ln in tlines:
            y -= 22
            c.setFillColor(INK); c.setFont(bold, 20); c.drawString(ML, y, ln)
        y -= 8
    if o.get("show_meta", True) or kind == "answers":
        y -= 14
        px = ML
        if kind == "answers":
            px += _pill(c, px, y, t["answers"], bold, 8.5, white, BRAND) + 6
        if fmt_label:
            px += _pill(c, px, y, fmt_label, bold, 8.5, BRAND, BRAND_SOFT) + 6
        c.setFillColor(MUTED); c.setFont(body, 9)
        c.drawString(px + (2 if px > ML else 0), y + 4, t["count"].format(n=n))
    if y < c.content_top():
        y -= 14
    if kind == "quiz" and o.get("header_fields", True):
        fh = 40
        y -= fh
        _card(c, ML, y, w - ML - MR, fh)
        cx = ML
        for i, (lab, frac) in enumerate(zip(t["fields"], (0.44, 0.30, 0.26))):
            cw = (w - ML - MR) * frac
            if i:
                c.setStrokeColor(LINE); c.setLineWidth(0.8); c.line(cx, y + 8, cx, y + fh - 8)
            c.setFillColor(MUTED); c.setFont(bold, 8); c.drawString(cx + 12, y + fh - 15, lab)
            if i == 2:   # 점수 칸: 오른쪽 아래에 "/ 문항 수"
                c.setFont(body, 10); c.drawRightString(cx + cw - 12, y + 10, f"/ {n}")
            cx += cw
        y -= 6
    y -= 16 if y < c.content_top() else 0   # 제목도 이름칸도 없으면 표가 머리말 바로 아래에서 시작

    if table:
        flow = _Flow(c, y, cols, gap=14 if cols <= 2 else 8)
    else:
        flow = _Flow(c, y, 1 if kind == "answers" else cols)
    num_w = c.stringWidth(str(max(n, 1)), bold, fs - 1) + 12   # 번호 알약 폭 (가장 긴 번호 기준)
    ind = num_w + 8                                             # 문항 글 시작 위치

    if table:
        _draw_table(c, flow, quiz_list, fs, gap, bold, body, answers=(kind == "answers"),
                    numbers=o.get("numbers", True), fill=o.get("fill", False))
    elif kind == "answers":
        _draw_answer_key(c, flow, quiz_list, fs, bold, body)
        for i, q in enumerate(quiz_list):
            _draw_answer(c, flow, q, i + 1, fs, gap, bold, body, num_w, ind)
    else:
        i = 0
        while i < n:
            q = quiz_list[i]
            if q.get("passage"):
                # TOEFL: 같은 문단의 빈칸들은 문단 하나로 묶어 번호를 단다
                pid = q["passage"].get("id")
                j = i
                while j < n and (quiz_list[j].get("passage") or {}).get("id") == pid:
                    j += 1
                _draw_passage(c, flow, quiz_list[i:j], i + 1, fs, gap, bold, body)
                i = j
                continue
            _draw_question(c, flow, q, i + 1, fs, gap, bold, body, num_w, ind)
            i += 1
    c.save()


def _draw_question(c, flow, q, num, fs, gap, bold, body, num_w, ind):
    """문항 하나 (번호 알약 · 문제 · 보기 / 답 쓰는 줄)."""
    lh = fs * 1.5
    avail = flow.col_w - ind
    text = str(q.get("question", ""))
    passage, prompt = "", text
    if q.get("type") != "written" and "\n\n" in text:   # SAT: 문단 + 질문
        passage, prompt = text.rsplit("\n\n", 1)

    # 문단 카드 (SAT) — underline 형식이면 그 단어에 밑줄
    plines, pad = [], 9
    if passage:
        m = re.search(r'the word "([^"]+)"', prompt)
        sp = c.stringWidth(" ", body, fs)
        plines = _flow_text(c, _text_units(passage, body, fs, INK, m.group(1) if m else None), avail - pad * 2, sp)
    qlines = _wrap_w(c, prompt, bold if passage else body, fs, avail)

    # 보기: 짧으면 한 줄에 4개 / 2개씩, 길면 한 줄에 하나
    opts = q.get("options", []) if q.get("type") != "written" else []
    ofs = max(8, fs - 1)
    r = ofs * 0.62
    lab_w = r * 2 + 6
    per_row = 1
    for k in (4, 2):
        if opts and all(c.stringWidth(op, body, ofs) + lab_w + 10 <= avail / k for op in opts):
            per_row = k
            break
    orow = ofs * 1.8
    opt_lines = [] if per_row > 1 else [_wrap_w(c, op, body, ofs, avail - lab_w) for op in opts]

    # 주관식: 문제가 짧으면 같은 줄 오른쪽에 답 줄, 아니면 아래에
    inline_line = q.get("type") == "written" and len(qlines) == 1 and c.stringWidth(qlines[0], body, fs) < avail * 0.5

    hgt = (len(plines) * lh + pad * 2 + 6 if plines else 0) + len(qlines) * lh
    if opts:
        hgt += 3 + (-(-len(opts) // per_row) * orow if per_row > 1 else sum(len(ls) for ls in opt_lines) * ofs * 1.45 + len(opts) * 4)
    elif q.get("type") == "written" and not inline_line:
        hgt += fs * 1.6
    flow.need(hgt + gap)

    x, top = flow.x, flow.y
    base = top - fs
    _num_badge(c, x, base, num, bold, fs, num_w)
    if plines:
        ch = len(plines) * lh + pad * 2
        _card(c, x + ind, top - ch + fs * 0.25, avail, ch, r=6)
        b = top - pad - fs + fs * 0.25
        sp = c.stringWidth(" ", body, fs)
        for ln in plines:
            _draw_units(c, x + ind + pad, b, ln, sp)
            b -= lh
        base = top - ch - 6 - fs + fs * 0.25
    c.setFillColor(INK)
    for ln in qlines:
        c.setFont(bold if passage else body, fs)
        c.drawString(x + ind, base, ln)
        base -= lh
    cy = base + lh   # 마지막 글줄의 바닥선
    if q.get("type") == "written":
        c.setStrokeColor(LINE); c.setLineWidth(0.9)
        if inline_line:
            lx = x + ind + max(c.stringWidth(qlines[0], body, fs) + 14, avail * 0.36)
            c.line(lx, cy - 2, x + flow.col_w, cy - 2)
        else:
            c.line(x + ind, cy - fs * 1.4, x + flow.col_w, cy - fs * 1.4)
    elif opts:
        oy = cy - 3 - orow + (orow - ofs) / 2
        if per_row > 1:
            cell = avail / per_row
            for k, op in enumerate(opts):
                ox = x + ind + (k % per_row) * cell
                _opt_label(c, ox + r, oy + ofs * 0.34, LABELS[k], bold, ofs, r)
                c.setFillColor(INK); c.setFont(body, ofs); c.drawString(ox + lab_w, oy, op)
                if k % per_row == per_row - 1:
                    oy -= orow
        else:
            oy = cy - 3 - ofs * 1.45
            for k, ls in enumerate(opt_lines):
                _opt_label(c, x + ind + r, oy + ofs * 0.34, LABELS[k], bold, ofs, r)
                c.setFillColor(INK); c.setFont(body, ofs)
                for ln in ls:
                    c.drawString(x + ind + lab_w, oy, ln)
                    oy -= ofs * 1.45
                oy -= 4
    flow.advance(hgt + gap)


def _opt_label(c, cx, cy, letter, font, ofs, r):
    """보기 기호 (A)(B)… 동그라미."""
    c.setLineWidth(0.8)
    c.setStrokeColor(LINE); c.setFillColor(white); c.circle(cx, cy, r, stroke=1, fill=1); c.setFillColor(MUTED)
    c.setFont(font, ofs - 2)
    c.drawCentredString(cx, cy - (ofs - 2) * 0.36, letter)


def _draw_passage(c, flow, qs, first_num, fs, gap, bold, body):
    """TOEFL 문단: 빈칸 앞에 문항 번호를 달아 문단 하나로 그린다. 길면 단/쪽을 넘어 이어 그린다."""
    lh = fs * 1.75
    pad = 11
    text = (qs[0].get("passage") or {}).get("text", "")
    nums = {(q.get("passage") or {}).get("blank", k): first_num + k for k, q in enumerate(qs)}
    units, k = [], 0
    for word in text.split():
        if "_" in word:
            num = nums.get(k)
            k += 1
            if num is not None:
                units.append([(str(num), bold, fs - 2.5, BRAND, "pill"), (word, body, fs, INK, None)])
                continue
        units.append([(word, body, fs, INK, None)])
    inner = flow.col_w - pad * 2
    sp = c.stringWidth(" ", body, fs)
    lines = _flow_units(c, units, inner, sp)
    last = first_num + len(qs) - 1
    head = (c.t["range"] if last > first_num else c.t["one"]).format(a=first_num, b=last)
    head_h = 16

    at, cont = 0, False
    while at < len(lines):
        fit = int((flow.room - pad * 2 - head_h - gap) // lh)
        if fit < min(3, len(lines) - at) and not flow.fresh:
            flow.next()
            continue
        take = max(1, min(fit, len(lines) - at))
        ch = pad * 2 + head_h + take * lh - (lh - fs)
        x, top = flow.x, flow.y
        _card(c, x, top - ch, flow.col_w, ch, r=8)
        c.setFillColor(BRAND); c.setFont(bold, 8.5)
        c.drawString(x + pad, top - pad - 7, head + (c.t["cont"] if cont else ""))
        c.setFillColor(MUTED); c.setFont(body, 8)
        if not cont:
            c.drawString(x + pad + c.stringWidth(head, bold, 8.5) + 8, top - pad - 7, c.t["fill"])
        b = top - pad - head_h - fs
        for ln in lines[at:at + take]:
            _draw_units(c, x + pad, b, ln, sp)
            b -= lh
        flow.advance(ch + gap + 4)
        at += take
        cont = True


def _draw_table(c, flow, quiz_list, fs, gap, bold, body, answers=False, numbers=True, fill=False):
    """엑셀처럼 촘촘한 표: (번호 |) 단어 | 뜻(빈칸 · 정답지는 정답). 문항 간격이 곧 행 높이.
    fill 이면 단마다 행 높이를 늘려 쪽 아래 끝까지 꽉 채운다 (마지막 쪽도)."""
    rh_min = fs + 2 + gap * 0.6      # 간격 0 이면 글자 높이 + 2pt — 가장 촘촘
    hh = max(12, fs + 6)
    hfs = min(8, fs)
    W = flow.col_w
    narrow = flow.cols >= 3
    pad = 4 if narrow else 6
    wn = (c.stringWidth(str(len(quiz_list)), body, fs - 1) + (8 if narrow else 14)) if numbers else 0
    # 단어 칸은 가장 긴 단어에 맞추고 (뜻 칸의 절반을 넘지 않게) 나머지는 전부 뜻 쓰는 칸.
    # 그래도 안 들어가면 그 칸 글자를 모두 같은 크기로 줄이고 (70% 까지, 칸마다 크기가 다르면 지저분해서) 넘치면 '…'
    longest = max(c.stringWidth(str(q.get("question", "")), body, fs) for q in quiz_list)
    ww = min(max(longest + pad * 2, (W - wn) * 0.3), (W - wn) * 0.5)
    wm = W - wn - ww

    def col_size(texts, maxw):
        size, widest = fs, max(c.stringWidth(str(t or ""), body, fs) for t in texts)
        while size > fs * 0.7 and widest * size / fs > maxw:
            size -= 0.5
        return size
    wfs = col_size([q.get("question", "") for q in quiz_list], ww - pad * 2)
    afs = col_size([q.get("answer", "") for q in quiz_list], wm - pad * 2) if answers else fs
    h_no, h_word, h_mean, h_ans = c.t["heads"]
    heads = ([(h_no if wn >= c.stringWidth(h_no, bold, hfs) + 4 else "#", wn)] if numbers else []) \
        + [(h_word, ww), (h_ans if answers else h_mean, wm)]

    def header():
        x, top = flow.x, flow.y
        c.setFillColor(BRAND_SOFT); c.setStrokeColor(LINE); c.setLineWidth(0.6)
        c.rect(x, top - hh, W, hh, stroke=1, fill=1)
        cx = x
        c.setFillColor(BRAND); c.setFont(bold, hfs)
        b = top - hh / 2 - hfs * 0.34
        for k, (lab, cw) in enumerate(heads):
            if numbers and k == 0:
                c.drawCentredString(cx + cw / 2, b, lab)
            else:
                c.drawString(cx + pad, b, lab)
            cx += cw
        flow.advance(hh)

    n, left, rh = len(quiz_list), 0, rh_min   # left = 이 단에 더 넣을 행 수
    for i, q in enumerate(quiz_list):
        if left <= 0 and not flow.fresh:
            flow.next()
        if flow.fresh:
            # 남은 행이 이 쪽의 남은 단들에 다 들어가면 단마다 고르게 나눈다 (2단인데 한쪽만 차지 않게)
            cap = max(1, int((flow.room - hh) // rh_min))
            rest_cols = flow.cols - flow.ci
            left = cap if n - i > cap * rest_cols else -(-(n - i) // rest_cols)
            rh = (flow.room - hh) / left if fill else rh_min
            header()
        left -= 1
        x, top = flow.x, flow.y
        c.setStrokeColor(LINE); c.setLineWidth(0.6)
        c.rect(x, top - rh, W, rh, stroke=1, fill=0)
        if numbers:
            c.line(x + wn, top, x + wn, top - rh)
        c.line(x + wn + ww, top, x + wn + ww, top - rh)
        base = top - rh / 2 - fs * 0.34
        if numbers:
            c.setFillColor(MUTED); c.setFont(body, fs - 1)
            c.drawCentredString(x + wn / 2, base, str(i + 1))
        c.setFillColor(INK); c.setFont(body, wfs)
        c.drawString(x + wn + pad, base, _fit(c, q.get("question", ""), body, wfs, ww - pad * 2))
        if answers:
            c.setFillColor(BRAND); c.setFont(body, afs)
            c.drawString(x + wn + ww + pad, base, _fit(c, q.get("answer", ""), body, afs, wm - pad * 2))
        flow.advance(rh)


def _answer_label(q):
    """객관식 정답의 보기 기호 (A~E). 주관식이면 ''."""
    if q.get("type") == "written":
        return ""
    for idx, opt in enumerate(q.get("options", [])):
        if opt == q.get("answer") and idx < len(LABELS):
            return LABELS[idx]
    return ""


def _draw_answer_key(c, flow, quiz_list, fs, bold, body):
    """정답지 맨 위 '빠른 정답' 칸 (객관식만): 1 B · 2 D … — 채점할 때 한눈에."""
    marks = [_answer_label(q) for q in quiz_list]
    if not any(marks):
        return
    cell_w, cell_h, pad = 46, 20, 10
    per = int((flow.col_w - pad * 2) // cell_w)
    rows = -(-len(marks) // per)
    ch = pad * 2 + 14 + rows * cell_h
    flow.need(ch + 14)
    x, top = flow.x, flow.y
    _card(c, x, top - ch, flow.col_w, ch)
    c.setFillColor(MUTED); c.setFont(bold, 8.5); c.drawString(x + pad, top - pad - 7, c.t["key"])
    for i, mk in enumerate(marks):
        r, k = divmod(i, per)
        cx = x + pad + k * cell_w
        cy = top - pad - 14 - (r + 1) * cell_h + 6
        c.setFillColor(MUTED); c.setFont(body, 8.5); c.drawRightString(cx + 16, cy, str(i + 1))
        c.setFillColor(BRAND); c.setFont(bold, 10); c.drawString(cx + 22, cy, mk or "—")
    flow.advance(ch + 14)


def _draw_answer(c, flow, q, num, fs, gap, bold, body, num_w, ind):
    """정답 · 해설 한 문항: 번호 · (짧은 문제 →) (보기 기호) 정답 · 해설은 아래 회색."""
    lh = fs * 1.5
    efs = max(8, fs - 1)
    avail = flow.col_w - ind
    mark = _answer_label(q)
    question = str(q.get("question", ""))
    short_q = "\n" not in question and not q.get("passage") and len(question) <= 60
    units = []
    if short_q:   # 단어/뜻 문제는 "문제 → 정답" 한 줄로
        units += [[(question, bold, fs, INK, None)], [("→", body, fs, MUTED, None)]]
    if mark:
        units.append([(mark, bold, fs - 2.5, BRAND, "pill")])
    units += [[(wd, bold, fs, BRAND if short_q else INK, None)] for wd in str(q.get("answer", "")).split()]
    sp = c.stringWidth(" ", body, fs) * 1.6
    alines = _flow_units(c, units, avail, sp)
    exp = str(q.get("explanation", "") or "")
    elines = _wrap_w(c, exp, body, efs, avail - 10) if exp.strip() else []
    hgt = len(alines) * lh + (len(elines) * efs * 1.5 + 4 if elines else 0)
    flow.need(hgt + gap)

    x, top = flow.x, flow.y
    base = top - fs
    _num_badge(c, x, base, num, bold, fs, num_w)
    for ln in alines:
        _draw_units(c, x + ind, base, ln, sp)
        base -= lh
    if elines:
        ey = base + lh - efs * 1.5 - 4
        c.setStrokeColor(LINE); c.setLineWidth(1.6)
        c.line(x + ind + 1, ey + efs, x + ind + 1, ey - (len(elines) - 1) * efs * 1.5 - 2)
        c.setFillColor(MUTED); c.setFont(body, efs)
        for ln in elines:
            c.drawString(x + ind + 10, ey, ln)
            ey -= efs * 1.5
    flow.advance(hgt + gap)


# ------------------------------------------------------------------
# 응시 결과 리포트 (시험 한 번)
# ------------------------------------------------------------------
def _donut(c, cx, cy, r, pct, bold, body, label="점수"):
    c.saveState()
    c.setLineWidth(8.5); c.setLineCap(1)
    c.setStrokeColor(LINE); c.circle(cx, cy, r, stroke=1, fill=0)
    if pct > 0:
        c.setStrokeColor(BRAND)
        if pct >= 100:
            c.circle(cx, cy, r, stroke=1, fill=0)
        else:
            c.arc(cx - r, cy - r, cx + r, cy + r, startAng=90, extent=-3.6 * pct)
    c.setFillColor(INK); c.setFont(bold, 19); c.drawCentredString(cx, cy - 2, f"{pct}%")
    c.setFillColor(MUTED); c.setFont(body, 7.5); c.drawCentredString(cx, cy - 14, label)
    c.restoreState()


def create_report_pdf(data, filename, lang="ko"):
    """응시 한 번의 결과 PDF (앱의 결과 화면과 같은 구성).
    data = {score, correct, total, results:[{idx, question, user_ans, correct_ans, correct, feedback}],
            exam_name?, format?, created_at?, time_taken?}
    lang = 문구 언어 (ko | en | zh)"""
    lang = report_lang(lang)
    T = REPORT_TEXT[lang]
    bold, body = _pick_fonts("round")
    name = data.get("exam_name") or T["result"]
    c = _Canvas(filename, label=T["result_label"], footer=T["result_footer"].format(name=name), fonts=(bold, body))
    w, h = A4
    CW = w - ML - MR
    results = [r for r in data.get("results", []) if r]
    total = data.get("total") or len(results)
    correct = data.get("correct", 0)
    blank = sum(1 for r in results if str(r.get("user_ans", "")).strip() in ("", "(미응답)"))
    wrong = max(0, total - correct - blank)

    # ---- 제목 ----
    y = c.content_top()
    for ln in _clip_lines(_wrap_w(c, name, bold, 19, CW), 2):
        y -= 21
        c.setFillColor(INK); c.setFont(bold, 19); c.drawString(ML, y, ln)
    took = _fmt_secs(data.get("time_taken"), lang)
    fmt = data.get("format") or ""
    fmt_label = FORMAT_LABELS.get(fmt, "") if lang == "ko" else (QUIZ_TEXT[lang]["fmt"].get(fmt) or FORMAT_LABELS.get(fmt, ""))
    meta = [m for m in (T["taken"].format(d=_fmt_date(data.get("created_at"))) if data.get("created_at") else "",
                        T["took"].format(t=took) if took else "",
                        fmt_label) if m]
    y -= 17
    c.setFillColor(MUTED); c.setFont(body, 9); c.drawString(ML, y, "  ·  ".join(meta))
    y -= 16

    # ---- 요약 카드: 점수 도넛 + 정답 / 오답 / 미응답 ----
    ch = 104
    y -= ch
    _card(c, ML, y, CW, ch, r=12)
    _donut(c, ML + 62, y + ch / 2, 34, int(data.get("score", 0)), bold, body, label=T["score"])
    tiles = [(T["correct"], correct, GREEN, GREEN_SOFT), (T["wrong"], wrong, RED, RED_SOFT), (T["blank"], blank, MUTED, white)]
    tx0, tg = ML + 128, 10
    tw = (ML + CW - 16 - tx0 - tg * 2) / 3
    for i, (lab, val, fg, bg) in enumerate(tiles):
        tx = tx0 + i * (tw + tg)
        c.setFillColor(bg); c.setStrokeColor(LINE); c.setLineWidth(0.8)
        c.roundRect(tx, y + 18, tw, ch - 36, 8, stroke=1, fill=1)
        c.setFillColor(fg); c.setFont(bold, 22); c.drawString(tx + 12, y + 44, str(val))
        c.setFont(body, 8.5); c.setFillColor(MUTED)
        c.drawString(tx + 12, y + 28, T["of_total"].format(lab=lab, n=total))
    y -= 26

    # ---- 문항별 결과 ----
    c.setFillColor(INK); c.setFont(bold, 13); c.drawString(ML, y, T["by_q"])
    y -= 14
    flow = _Flow(c, y)
    fs, pad = 10, 10
    inner = CW - pad * 2 - 26
    lab_w = 34
    for r in results:
        ok = bool(r.get("correct"))
        qlines = _clip_lines(_wrap_w(c, f"{r.get('question', '')}", bold, fs, inner - 26), 4)
        your = r.get("user_ans", "")
        if str(your).strip() == "(미응답)":
            your = T["no_ans"]
        rows = [(T["your"], your, INK if ok else RED)]
        if not ok:
            rows.append((T["answer"], r.get("correct_ans", ""), GREEN))
        rlines = [(lab, _wrap_w(c, val, body, 9.5, inner - lab_w), col) for lab, val, col in rows]
        fb = report_feedback(r.get("feedback", ""), lang).strip()
        flines = _wrap_w(c, fb, body, 8.5, inner - lab_w) if fb else []
        nr = sum(len(ls) for _, ls, _ in rlines)
        # 첫 글줄 바닥선까지 + 문제 줄 + 답 줄 + 해설 줄 (아래 여백은 위 여백과 눈으로 같게)
        hgt = pad * 2 - 3 + fs - 1 + (len(qlines) - 1) * fs * 1.45 + 17.5 + (nr - 1) * 13.5 \
            + (12.5 * len(flines) if flines else 0)
        flow.need(hgt + 8)
        x, top = flow.x, flow.y
        _card(c, x, top - hgt, CW, hgt, fill=white, r=8)
        c.setFillColor(GREEN if ok else RED)
        c.roundRect(x, top - hgt, 3.2, hgt, 1.6, stroke=0, fill=1)
        _status_dot(c, x + pad + 9, top - pad - 6, ok)
        tx = x + pad + 26
        b = top - pad - fs + 1
        c.setFillColor(MUTED); c.setFont(bold, fs); c.drawString(tx, b, f"Q{r.get('idx', '')}")
        qx = tx + 26
        c.setFillColor(INK)
        for ln in qlines:
            c.setFont(bold, fs); c.drawString(qx, b, ln)
            b -= fs * 1.45
        b -= 4 - fs * 1.45 + 13.5
        for lab, ls, col in rlines:
            c.setFillColor(MUTED); c.setFont(body, 8); c.drawString(tx, b, lab)
            c.setFillColor(col); c.setFont(body, 9.5)
            for ln in ls:
                c.drawString(tx + lab_w, b, ln)
                b -= 13.5
        if flines:
            c.setFillColor(MUTED); c.setFont(body, 8); c.drawString(tx, b + 1, T["expl"])
            c.setFont(body, 8.5)
            for ln in flines:
                c.drawString(tx + lab_w, b + 1, ln)
                b -= 12.5
        flow.advance(hgt + 8)
    if not results:
        c.setFillColor(MUTED); c.setFont(body, 10); c.drawString(ML, flow.y - 14, T["no_q"])
    c.save()


# ------------------------------------------------------------------
# 학습 진도 리포트 (전체)
# ------------------------------------------------------------------
def create_progress_pdf(data, filename, lang="ko"):
    """웹 리포트(report.html, 라이트 모드)처럼 디자인한 학습 진도 리포트 PDF.
    data = _build_report() 형태:
      {nickname, generated_at, totals{wordbooks,words,exams,attempts}, avg_score, best_score,
       trend[{score,created_at}], recent[{score,correct,total,created_at,exam_name}]}
    lang = 문구 언어 (ko | en | zh)"""
    lang = report_lang(lang)
    T = REPORT_TEXT[lang]
    bold, body = _pick_fonts("round")
    nick = data.get("nickname") or T["learner"]
    c = _Canvas(filename, label=T["progress_label"], footer=T["progress_title"].format(nick=nick), fonts=(bold, body))
    w, h = A4
    CW = w - ML - MR

    # ---- 제목 ----
    y = c.content_top() - 22
    c.setFillColor(INK); c.setFont(bold, 20); c.drawString(ML, y, T["progress_title"].format(nick=nick))
    c.setFont(body, 9); c.setFillColor(MUTED)
    c.drawString(ML, y - 17, T["generated"].format(d=_fmt_date(data.get('generated_at', ''))))
    y -= 40

    # ---- KPI 카드 6개 (2행 x 3열) ----
    t = data.get("totals", {})
    kpis = [
        (T["wordbooks"], str(t.get("wordbooks", 0)), False),
        (T["words"], str(t.get("words", 0)), False),
        (T["exams"], str(t.get("exams", 0)), False),
        (T["attempts"], str(t.get("attempts", 0)), False),
        (T["avg"], f"{data.get('avg_score', 0)}%", True),
        (T["best"], f"{data.get('best_score', 0)}%", True),
    ]
    cols, gap, cardh = 3, 10, 58
    cardw = (CW - gap * (cols - 1)) / cols
    for i, (label, val, accent) in enumerate(kpis):
        r, ci = divmod(i, cols)
        cx = ML + (cardw + gap) * ci
        cy = y - (cardh + gap) * r - cardh
        _card(c, cx, cy, cardw, cardh, fill=BRAND_SOFT if accent else CARD2, stroke=None if accent else LINE, r=10)
        c.setFillColor(MUTED); c.setFont(body, 8.5); c.drawString(cx + 14, cy + cardh - 18, label)
        c.setFillColor(BRAND if accent else INK); c.setFont(bold, 20); c.drawString(cx + 14, cy + 14, val)
    y -= (cardh + gap) * 2 + 18

    # ---- 점수 추이 (라인 차트) ----
    trend = data.get("trend", [])
    c.setFillColor(INK); c.setFont(bold, 13); c.drawString(ML, y, T["trend"])
    c.setFillColor(MUTED); c.setFont(body, 8.5)
    c.drawRightString(w - MR, y, T["last_n"].format(n=len(trend)) if trend else "")
    y -= 10
    chart_h = 150
    bx, by = ML, y - chart_h
    _card(c, bx, by, CW, chart_h, fill=white, r=10)
    if trend:
        pad = 20
        ix, iy, iw, ih = bx + pad + 14, by + pad, CW - 2 * pad - 20, chart_h - 2 * pad - 8
        n = len(trend)
        c.setFont(body, 7)
        for v in (0, 50, 100):
            gy = iy + ih * v / 100
            c.setStrokeColor(LINE); c.setLineWidth(0.6); c.setDash(2, 2) if v else c.setDash()
            c.line(ix, gy, ix + iw, gy)
            c.setFillColor(MUTED); c.drawRightString(ix - 6, gy - 2.5, str(v))
        c.setDash()
        pts = [(ix + (iw * i / (n - 1) if n > 1 else iw / 2), iy + ih * (tr["score"] / 100))
               for i, tr in enumerate(trend)]
        if n > 1:
            p = c.beginPath()
            p.moveTo(pts[0][0], iy)
            for px, py in pts:
                p.lineTo(px, py)
            p.lineTo(pts[-1][0], iy); p.close()
            c.setFillColor(Color(BRAND.red, BRAND.green, BRAND.blue, alpha=0.10))
            c.drawPath(p, stroke=0, fill=1)
            c.setStrokeColor(BRAND); c.setLineWidth(2); c.setLineJoin(1); c.setLineCap(1)
            p = c.beginPath(); p.moveTo(*pts[0])
            for pt in pts[1:]:
                p.lineTo(*pt)
            c.drawPath(p, stroke=1, fill=0)
        for (px, py), tr in zip(pts, trend):
            c.setFillColor(white); c.setStrokeColor(BRAND); c.setLineWidth(1.6)
            c.circle(px, py, 2.8, stroke=1, fill=1)
            if n <= 12:
                c.setFillColor(INK); c.setFont(bold, 7); c.drawCentredString(px, py + 6, str(tr["score"]))
    else:
        c.setFillColor(MUTED); c.setFont(body, 10)
        c.drawCentredString(bx + CW / 2, by + chart_h / 2, T["no_attempts"])
    y = by - 26

    # ---- 최근 응시 ----
    c.setFillColor(INK); c.setFont(bold, 13); c.drawString(ML, y, T["recent"])
    y -= 12
    recent = data.get("recent", [])[:8]
    flow = _Flow(c, y)
    if not recent:
        c.setFillColor(MUTED); c.setFont(body, 10); c.drawString(ML, y - 14, T["no_recent"])
    rh = 42
    for i, r in enumerate(recent):
        flow.need(rh)
        x, top = flow.x, flow.y
        score = r.get("score", 0)
        fg, bg = (GREEN, GREEN_SOFT) if score >= 80 else ((BRAND, BRAND_SOFT) if score >= 50 else (RED, RED_SOFT))
        if i == 0 or flow.fresh:
            c.setStrokeColor(LINE); c.setLineWidth(0.7); c.line(x, top, x + CW, top)
        c.setFillColor(INK); c.setFont(bold, 10.5)
        c.drawString(x + 2, top - 17, _fit(c, r.get("exam_name", ""), bold, 10.5, CW - 90))
        c.setFillColor(MUTED); c.setFont(body, 8)
        c.drawString(x + 2, top - 31, f"{_fmt_date(r.get('created_at', ''))}  ·  {r.get('correct', 0)}/{r.get('total', 0)}")
        pw = c.stringWidth(f"{score}%", bold, 10) + 18
        _pill(c, x + CW - pw, top - rh / 2 - 9, f"{score}%", bold, 10, fg, bg, pad=9, h=18)
        c.setStrokeColor(LINE); c.setLineWidth(0.7); c.line(x, top - rh, x + CW, top - rh)
        flow.advance(rh)

    c.save()
