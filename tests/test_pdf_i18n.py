"""PDF 화면 언어 테스트 (pytest 없이): venv/bin/python tests/test_pdf_i18n.py
응시 결과 · 학습 리포트 PDF 의 고정 문구가 lang(ko | en | zh)을 따르는지 본다."""
import os, re, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import pdf_export  # noqa: E402

HANGUL = re.compile("[가-힣]")
SAMPLE_REPORT = {"score": 50, "correct": 1, "total": 2, "exam_name": "Unit 1", "format": "fill_meaning",
                 "created_at": "2026-11-13T10:00:00", "time_taken": 75,
                 "results": [{"idx": 1, "question": "apple", "user_ans": "apple fruit", "correct_ans": "a fruit", "correct": True, "feedback": "정확해요!"},
                             {"idx": 2, "question": "pear", "user_ans": "(미응답)", "correct_ans": "a fruit", "correct": False, "feedback": "답안을 작성하지 않았습니다."}]}
SAMPLE_PROGRESS = {"nickname": "Sam", "generated_at": "2026-11-13T10:00:00",
                   "totals": {"wordbooks": 1, "words": 20, "exams": 2, "attempts": 3}, "avg_score": 60, "best_score": 90,
                   "trend": [{"score": 40, "created_at": "2026-11-01"}, {"score": 90, "created_at": "2026-11-02"}],
                   "recent": [{"score": 90, "correct": 9, "total": 10, "created_at": "2026-11-02", "exam_name": "Unit 1"}]}


def test_text_tables_have_same_keys_and_no_hangul():
    ko = pdf_export.REPORT_TEXT["ko"]
    for lang in ("en", "zh"):
        t = pdf_export.REPORT_TEXT[lang]
        assert set(t) == set(ko), f"{lang} 키가 ko 와 다름: {set(ko) ^ set(t)}"
        bad = [k for k, v in t.items() if HANGUL.search(str(v))]
        assert not bad, f"{lang} 에 한글이 남은 문구: {bad}"


def test_feedback_is_translated():
    assert pdf_export.report_feedback("정확해요!", "en") == "Correct!"
    assert pdf_export.report_feedback("정답은 abandon (to leave)", "zh") == "正确答案：abandon (to leave)"
    assert pdf_export.report_feedback("정확해요!", "ko") == "정확해요!"
    assert pdf_export.report_feedback("Nice work", "en") == "Nice work"


def test_pdfs_build_in_every_language():
    with tempfile.TemporaryDirectory() as d:
        for lang in ("ko", "en", "zh"):
            a = os.path.join(d, f"r_{lang}.pdf"); b = os.path.join(d, f"p_{lang}.pdf")
            pdf_export.create_report_pdf(SAMPLE_REPORT, a, lang=lang)
            pdf_export.create_progress_pdf(SAMPLE_PROGRESS, b, lang=lang)
            assert os.path.getsize(a) > 1000 and os.path.getsize(b) > 1000


def test_unknown_lang_falls_back_to_korean():
    assert pdf_export.report_lang("fr") == "ko"
    assert pdf_export.report_lang(None) == "ko"
    assert pdf_export.report_lang("zh") == "zh"


if __name__ == "__main__":
    failed = 0
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn(); print("ok  ", name)
            except Exception as e:  # noqa: BLE001
                failed += 1; print("FAIL", name, "-", repr(e))
    print(f"{failed} failed")
    sys.exit(1 if failed else 0)
