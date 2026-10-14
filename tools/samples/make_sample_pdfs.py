"""
시험용 단어장 PDF 2개를 만든다 (samples/ 폴더).
  wordlist_text.pdf    글자 층이 있는 PDF  → ocr.js 가 글자 층을 바로 읽는 길 (method: 'text')
  wordlist_scan.pdf    그림만 있는 PDF     → ocr.js 가 Tesseract 로 OCR 하는 길 (method: 'ocr')
내용은 samples/words_sample.json 의 앞 20개 (단어 · 뜻). 일부러 정의·예문은 안 넣는다 → AI 가 채울 몫.

사용법:  venv/bin/python tools/samples/make_sample_pdfs.py
"""

import json
import os

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "samples")
FONT = os.path.join(ROOT, "fonts", "NanumGothic-Regular.ttf")
words = json.load(open(os.path.join(OUT, "words_sample.json"), encoding="utf-8"))[:20]


def text_pdf(path):
    pdfmetrics.registerFont(TTFont("Nanum", FONT))
    c = canvas.Canvas(path, pagesize=A4)
    w, h = A4
    for page in range(2):  # 10개씩 2쪽
        c.setFont("Nanum", 18)
        c.drawString(60, h - 70, f"Day {page + 1} Vocabulary")
        c.setFont("Nanum", 13)
        y = h - 120
        for i, wd in enumerate(words[page * 10:(page + 1) * 10], start=page * 10 + 1):
            c.drawString(60, y, f"{i}. {wd['word']}")
            c.drawString(260, y, wd["meaning"])
            y -= 36
        c.showPage()
    c.save()


def scan_pdf(path):
    font_t = ImageFont.truetype(FONT, 46)
    font = ImageFont.truetype(FONT, 34)
    pages = []
    for page in range(2):
        img = Image.new("RGB", (1240, 1754), "white")  # A4 150dpi
        d = ImageDraw.Draw(img)
        d.text((120, 110), f"Day {page + 1} Vocabulary", fill="black", font=font_t)
        y = 230
        for i, wd in enumerate(words[page * 10:(page + 1) * 10], start=page * 10 + 1):
            d.text((120, y), f"{i}. {wd['word']}", fill="black", font=font)
            d.text((560, y), wd["meaning"], fill="black", font=font)
            y += 92
        img = img.rotate(0.6, fillcolor="white")  # 스캔처럼 살짝 기울이기
        pages.append(img)
    pages[0].save(path, save_all=True, append_images=pages[1:], resolution=150)


if __name__ == "__main__":
    text_pdf(os.path.join(OUT, "wordlist_text.pdf"))
    scan_pdf(os.path.join(OUT, "wordlist_scan.pdf"))
    print("✅ samples/wordlist_text.pdf, samples/wordlist_scan.pdf")
