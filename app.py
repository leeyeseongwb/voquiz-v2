"""
app.py
------
VoQuiz 백엔드 (FastAPI).

기능 흐름:
  회원가입/이메일 인증/로그인  →  단어장 PDF 업로드 & OCR 추출(진행바)
  →  단어장 저장(이름/설명)  →  단어 범위 선택 & 시험지 생성(진행바)
  →  시험지 저장  →  시험 응시(시간 제한 옵션)  →  AI 채점 & 결과 저장(이력)

모든 데이터는 SQLite(database.py)에 사용자별로 저장된다.
"""

import os
import re
import json
import secrets
from datetime import datetime, timezone, timedelta as _timedelta

from fastapi import FastAPI, Request, Response, HTTPException, Depends
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import database as db
import auth
import pdf_export

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
# 배포(도커) 시 UPLOAD_DIR 환경변수(/data/uploads 볼륨)를 우선 사용, 로컬은 프로젝트 uploads 폴더.
UPLOAD_DIR = os.getenv("UPLOAD_DIR") or os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# 관리자 이메일 (파일럿 콘솔 접근). 서버 .env의 ADMIN_EMAILS(콤마구분)로만 설정 — 코드에 하드코딩하지 않음.
ADMIN_EMAILS = {e.strip().lower() for e in
                os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}


def _is_admin_email(email):
    return (email or "").lower() in ADMIN_EMAILS

# HTTPS 배포 시 .env에 SESSION_SECURE=1 → 세션 쿠키를 HTTPS에서만 전송(보안)
SESSION_SECURE = os.getenv("SESSION_SECURE", "0") == "1"

# 시험지 형식 → 화면에 보여줄 이름 (프론트 선택지와 1:1)
FORMAT_LABELS = {
    "toefl": "TOEFL Style",
    "sat": "SAT Style",
    "word_to_meaning": "단어 보고 뜻 선택",
    "meaning_to_word": "뜻 보고 단어 선택",
    "fill_meaning": "단어 보고 뜻 채워넣기 (주관식)",
}

app = FastAPI(title="VoQuiz")


@app.middleware("http")
async def _no_cache_static(request: Request, call_next):
    """정적 파일(HTML/JS/CSS)은 항상 재검증하도록 no-cache 헤더 부여.
    (배포 후 브라우저가 옛 app.js/index.html 을 캐시해 쓰는 문제 방지)"""
    resp = await call_next(request)
    path = request.url.path
    # "/app/" 처럼 / 로 끝나는 주소도 index.html 이다 (빠지면 옛 HTML + 새 app.js 가 섞여 화면이 멈춤)
    if path.endswith(("/", ".html", ".js", ".css")):
        resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    return resp


@app.on_event("startup")
def _startup():
    db.init_db()
    if auth.DEV_MODE:          # 테스트 계정은 개발 모드(DEV_MODE=1)에서만 시드 (운영 서버엔 만들지 않음)
        auth.ensure_test_account()
        _seed_dev_wordbook()
    auth.ensure_admin_account()  # 관리자 계정(.env의 ADMIN_SEED_EMAIL/PW) 보장 — 통계 열람 전용
    print("✅ VoQuiz 서버 준비 완료. http://127.0.0.1:8000")


DEV_WORDBOOK_NAME = "[개발용] 샘플 단어장 20"


def _seed_dev_wordbook():
    """개발 모드: 테스트 계정에 샘플 단어장(samples/words_sample.json)을 한 번 넣어 둔다.
    단어 추출(extractWords)을 만들기 전에도 문제 만들기·채점을 시험할 수 있게 하려는 것."""
    path = os.path.join(BASE_DIR, "samples", "words_sample.json")
    user = auth.get_user_by_email("test@vocashot.com")
    if not user or not os.path.exists(path):
        return
    if db.query_one("SELECT id FROM wordbooks WHERE user_id=? AND name=?", (user["id"], DEV_WORDBOOK_NAME)):
        return
    words = json.load(open(path, encoding="utf-8"))
    wb_id = db.execute(
        "INSERT INTO wordbooks (user_id, name, description, source_name, created_at, language, meaning_lang) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user["id"], DEV_WORDBOOK_NAME, "문제 만들기·채점 시험용 (일부 정의·예문은 일부러 비어 있음)",
         "words_sample.json", _now(), "en", "ko"),
        commit=True,
    )
    db.executemany(
        "INSERT INTO words (wordbook_id, seq, word, reading, meaning, definition, example, page) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [(wb_id, i + 1, w["word"], "", w.get("meaning", ""), w.get("definition", ""), w.get("example", ""), 1)
         for i, w in enumerate(words)],
    )
    print(f"[SEED] 샘플 단어장 {len(words)}개 단어 → test@vocashot.com")


def _now():
    return datetime.now(timezone.utc).isoformat()


# ==================================================================
# 인증 의존성
# ==================================================================
def current_user(request: Request):
    """세션 쿠키로 로그인 사용자 확인. 없으면 401."""
    token = request.cookies.get("session")
    user = auth.get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    return user


# ==================================================================
# 인증 API
# ==================================================================
class SignupBody(BaseModel):
    email: str
    password: str


class VerifyBody(BaseModel):
    email: str
    code: str


class LoginBody(BaseModel):
    email: str
    password: str


@app.post("/api/signup")
def signup(body: SignupBody):
    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(400, "올바른 이메일 형식이 아닙니다.")
    pw_err = auth.validate_password(body.password)
    if pw_err:
        raise HTTPException(400, pw_err)

    existing = auth.get_user_by_email(email)
    if existing and existing["is_verified"]:
        raise HTTPException(400, "이미 가입된 이메일입니다.")

    # 미인증 상태로 계정 생성 후 인증 코드 발송
    if not existing:
        auth.create_user(email, body.password, verified=False)
    code = auth.issue_verification_code(email)
    auth.send_verification_email(email, code)

    resp = {"status": "success", "message": "인증 코드를 이메일로 보냈습니다."}
    if auth.DEV_MODE:
        # 개발 모드: 테스트 편의를 위해 코드 노출 (운영에서는 DEV_MODE=0)
        resp["dev_code"] = code
    return resp


@app.post("/api/verify")
def verify(body: VerifyBody, response: Response):
    email = body.email.strip().lower()
    if not auth.check_verification_code(email, body.code):
        raise HTTPException(400, "인증 코드가 올바르지 않거나 만료되었습니다.")
    auth.mark_verified(email)
    user = auth.get_user_by_email(email)
    token = auth.create_session(user["id"])
    response.set_cookie("session", token, httponly=True, samesite="lax", secure=SESSION_SECURE, max_age=60 * 60 * 24 * 30)
    return {"status": "success", "email": email}


@app.post("/api/resend-code")
def resend_code(body: SignupBody):
    email = body.email.strip().lower()
    if not auth.get_user_by_email(email):
        raise HTTPException(400, "먼저 회원가입을 해주세요.")
    code = auth.issue_verification_code(email)
    auth.send_verification_email(email, code)
    resp = {"status": "success"}
    if auth.DEV_MODE:
        resp["dev_code"] = code
    return resp


@app.post("/api/login")
def login(body: LoginBody, response: Response):
    email = body.email.strip().lower()
    user = auth.get_user_by_email(email)
    if not user or not auth.verify_password(body.password, user["password_hash"]):
        raise HTTPException(400, "이메일 또는 비밀번호가 올바르지 않습니다.")
    if not user["is_verified"]:
        raise HTTPException(403, "이메일 인증이 필요합니다.")
    token = auth.create_session(user["id"])
    response.set_cookie("session", token, httponly=True, samesite="lax", secure=SESSION_SECURE, max_age=60 * 60 * 24 * 30)
    return {"status": "success", "email": email}


@app.post("/api/logout")
def logout(request: Request, response: Response):
    auth.delete_session(request.cookies.get("session"))
    response.delete_cookie("session")
    return {"status": "success"}


@app.get("/api/me")
def me(user=Depends(current_user)):
    full = auth.get_user_full(user["id"])
    return {
        "id": full["id"],
        "email": full["email"],
        "nickname": full.get("nickname") or full["email"].split("@")[0],
        "avatar": full.get("avatar") or "",
        "explain_lang": full.get("explain_lang") or "ko",
        "is_admin": _is_admin_email(full["email"]),
    }


class ProfileBody(BaseModel):
    nickname: str


@app.post("/api/profile")
def update_profile(body: ProfileBody, user=Depends(current_user)):
    nickname = body.nickname.strip()
    if not (1 <= len(nickname) <= 20):
        raise HTTPException(400, "닉네임은 1~20자여야 합니다.")
    auth.update_profile(user["id"], nickname=nickname)
    return {"status": "success", "nickname": nickname}


class AvatarDataBody(BaseModel):
    avatar: str  # data:image/...;base64,... (클라이언트에서 크롭/리사이즈된 이미지)


@app.post("/api/profile/avatar-crop")
def save_cropped_avatar(body: AvatarDataBody, user=Depends(current_user)):
    """클라이언트에서 크롭·리사이즈한 이미지(data URL)를 그대로 저장."""
    data = body.avatar
    if not data.startswith("data:image/"):
        raise HTTPException(400, "올바른 이미지 데이터가 아닙니다.")
    if len(data) > 700_000:  # 256px 정사각형이면 넉넉한 상한
        raise HTTPException(400, "이미지 용량이 너무 큽니다.")
    auth.update_profile(user["id"], avatar=data)
    return {"status": "success", "avatar": data}


class PasswordBody(BaseModel):
    current: str
    new: str


@app.post("/api/profile/password")
def change_password(body: PasswordBody, user=Depends(current_user)):
    """비밀번호 변경: 현재 비밀번호 확인 후 새 비밀번호로 교체."""
    full = db.query_one("SELECT password_hash FROM users WHERE id=?", (user["id"],))
    if not full or not auth.verify_password(body.current, full["password_hash"]):
        raise HTTPException(400, "현재 비밀번호가 올바르지 않습니다.")
    pw_err = auth.validate_password(body.new)
    if pw_err:
        raise HTTPException(400, pw_err)
    if body.current == body.new:
        raise HTTPException(400, "새 비밀번호가 기존과 동일합니다.")
    auth.update_password(user["id"], body.new)
    return {"status": "success"}


@app.get("/api/stats")
def get_stats(user=Depends(current_user)):
    """대시보드용 학습 통계 집계."""
    uid = user["id"]
    wb = db.query_one("SELECT COUNT(*) c FROM wordbooks WHERE user_id=?", (uid,))["c"]
    words = db.query_one(
        "SELECT COUNT(*) c FROM words w JOIN wordbooks wb ON wb.id=w.wordbook_id WHERE wb.user_id=?",
        (uid,))["c"]
    ex = db.query_one("SELECT COUNT(*) c FROM exams WHERE user_id=?", (uid,))["c"]
    agg = db.query_one(
        "SELECT COUNT(*) c, COALESCE(ROUND(AVG(score)),0) avg, COALESCE(MAX(score),0) best "
        "FROM attempts WHERE user_id=?", (uid,))
    # 시험지별 성적 (최고/평균/응시횟수) — 대시보드 위젯용
    exam_scores = db.query_all(
        "SELECT e.id AS exam_id, e.name, COUNT(a.id) AS attempts, "
        "  MAX(a.score) AS best, ROUND(AVG(a.score)) AS avg "
        "FROM exams e JOIN attempts a ON a.exam_id=e.id AND a.user_id=? "
        "WHERE e.user_id=? GROUP BY e.id ORDER BY MAX(a.created_at) DESC LIMIT 8", (uid, uid))

    # 이번 주 학습 요약 (최근 7일 응시 수)
    week_ago = (datetime.now(timezone.utc) - _timedelta(days=7)).isoformat()
    week_attempts = db.query_one(
        "SELECT COUNT(*) c FROM attempts WHERE user_id=? AND created_at >= ?", (uid, week_ago))["c"]
    # 최근 응시 기록 (최신순 6개)
    recent = db.query_all(
        "SELECT a.id, a.score, a.correct, a.total, a.created_at, e.name AS exam_name "
        "FROM attempts a JOIN exams e ON e.id=a.exam_id WHERE a.user_id=? "
        "ORDER BY a.created_at DESC LIMIT 6", (uid,))
    return {
        "totals": {"wordbooks": wb, "words": words, "exams": ex, "attempts": agg["c"]},
        "avg_score": agg["avg"],
        "best_score": agg["best"],
        "exam_scores": exam_scores,
        "week_attempts": week_attempts,
        "recent": recent,
    }


@app.post("/api/stats/reset")
def reset_stats(user=Depends(current_user)):
    """학습 통계 초기화: 응시 기록 + 단어 숙련도를 모두 삭제(단어장·시험지는 유지)."""
    uid = user["id"]
    db.execute("DELETE FROM attempts WHERE user_id=?", (uid,), commit=True)
    return {"status": "success"}


# ==================================================================
# 진행 상황 폴링
# ==================================================================
# ==================================================================
# 단어장
#   PDF/이미지 → 단어 추출은 브라우저(온디바이스 AI)에서 처리하므로
#   서버는 추출된 단어를 저장만 한다.
# ==================================================================
class SaveWordbookBody(BaseModel):
    name: str
    description: str = ""
    source_name: str = ""
    words: list
    language: str = "en"
    meaning_lang: str = "ko"


@app.post("/api/wordbooks")
def save_wordbook(body: SaveWordbookBody, user=Depends(current_user)):
    """추출된 단어를 단어장으로 저장."""
    if not body.name.strip():
        raise HTTPException(400, "단어장 이름을 입력해주세요.")
    if not body.words:
        raise HTTPException(400, "저장할 단어가 없습니다.")

    lang = body.language if body.language in ("en", "zh", "ja", "es", "fr", "de") else "en"
    mlang = body.meaning_lang if body.meaning_lang in ("ko", "en", "ja", "zh", "es", "fr", "de") else "ko"
    wb_id = db.execute(
        "INSERT INTO wordbooks (user_id, name, description, source_name, created_at, language, meaning_lang) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user["id"], body.name.strip(), body.description.strip(), body.source_name, _now(), lang, mlang),
        commit=True,
    )
    rows = [
        (wb_id, i + 1, w.get("word", ""), w.get("reading", ""), w.get("meaning", ""),
         w.get("definition", ""), w.get("example", ""), int(w.get("page", 1) or 1))
        for i, w in enumerate(body.words)
    ]
    db.executemany(
        "INSERT INTO words (wordbook_id, seq, word, reading, meaning, definition, example, page) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        rows,
    )
    return {"status": "success", "wordbook_id": wb_id, "word_count": len(rows)}


@app.get("/api/wordbooks")
def list_wordbooks(user=Depends(current_user)):
    return {"wordbooks": db.query_all(
        "SELECT wb.id, wb.name, wb.description, wb.source_name, wb.created_at, wb.language, "
        "  (SELECT COUNT(*) FROM words w WHERE w.wordbook_id = wb.id) AS word_count, "
        "  (SELECT COUNT(*) FROM exams e WHERE e.wordbook_id = wb.id) AS exam_count "
        "FROM wordbooks wb WHERE wb.user_id = ? ORDER BY wb.created_at DESC",
        (user["id"],),
    )}


@app.get("/api/wordbooks/{wb_id}")
def get_wordbook(wb_id: int, user=Depends(current_user)):
    wb = db.query_one("SELECT * FROM wordbooks WHERE id=? AND user_id=?", (wb_id, user["id"]))
    if not wb:
        raise HTTPException(404, "단어장을 찾을 수 없습니다.")
    words = db.query_all("SELECT * FROM words WHERE wordbook_id=? ORDER BY seq", (wb_id,))
    src = wb.get("source_name") or ""
    wb["has_source"] = bool(src) and os.path.exists(os.path.join(UPLOAD_DIR, os.path.basename(src)))
    return {"wordbook": wb, "words": words}


@app.get("/api/wordbooks/{wb_id}/source")
def download_wordbook_source(wb_id: int, user=Depends(current_user)):
    """단어장의 원본 업로드 파일(PDF/이미지) 다운로드."""
    wb = db.query_one("SELECT name, source_name FROM wordbooks WHERE id=? AND user_id=?", (wb_id, user["id"]))
    if not wb:
        raise HTTPException(404, "단어장을 찾을 수 없습니다.")
    src = os.path.basename(wb.get("source_name") or "")
    path = os.path.join(UPLOAD_DIR, src)
    if not src or not os.path.exists(path):
        raise HTTPException(404, "원본 파일이 없습니다.")
    ext = os.path.splitext(src)[1] or ".pdf"
    mime = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg"}.get(ext.lower(), "application/octet-stream")
    return FileResponse(path, filename=f"{wb['name']}_원본{ext}", media_type=mime)


@app.delete("/api/wordbooks/{wb_id}")
def delete_wordbook(wb_id: int, user=Depends(current_user)):
    wb = db.query_one("SELECT id FROM wordbooks WHERE id=? AND user_id=?", (wb_id, user["id"]))
    if not wb:
        raise HTTPException(404, "단어장을 찾을 수 없습니다.")
    # 이 단어장으로 만든 시험지도 함께 삭제 (FK 는 SET NULL 이라 명시적으로 제거)
    exams = db.query_all("SELECT id FROM exams WHERE wordbook_id=? AND user_id=?", (wb_id, user["id"]))
    for e in exams:
        db.execute("DELETE FROM exams WHERE id=?", (e["id"],), commit=True)
    db.execute("DELETE FROM wordbooks WHERE id=?", (wb_id,), commit=True)
    return {"status": "success", "deleted_exams": len(exams)}


class WordbookEditBody(BaseModel):
    name: str = None
    description: str = None


@app.patch("/api/wordbooks/{wb_id}")
def edit_wordbook(wb_id: int, body: WordbookEditBody, user=Depends(current_user)):
    """단어장 이름/설명 수정."""
    wb = db.query_one("SELECT id FROM wordbooks WHERE id=? AND user_id=?", (wb_id, user["id"]))
    if not wb:
        raise HTTPException(404, "단어장을 찾을 수 없습니다.")
    if body.name is not None:
        name = body.name.strip()
        if not name:
            raise HTTPException(400, "이름을 입력해주세요.")
        db.execute("UPDATE wordbooks SET name=? WHERE id=?", (name, wb_id), commit=True)
    if body.description is not None:
        db.execute("UPDATE wordbooks SET description=? WHERE id=?", (body.description.strip(), wb_id), commit=True)
    return {"status": "success"}


@app.get("/api/wordbooks/{wb_id}/exam-count")
def wordbook_exam_count(wb_id: int, user=Depends(current_user)):
    """단어장 삭제 확인용: 함께 삭제될 시험지 개수."""
    c = db.query_one("SELECT COUNT(*) c FROM exams WHERE wordbook_id=? AND user_id=?", (wb_id, user["id"]))["c"]
    return {"exam_count": c}


# ==================================================================
# 시험지: 저장 (문제 생성은 브라우저 온디바이스 AI가 담당)
# ==================================================================
class SaveExamBody(BaseModel):
    name: str
    format: str
    questions: list
    wordbook_id: int | None = None


@app.post("/api/exams")
def save_exam(body: SaveExamBody, user=Depends(current_user)):
    if not body.name.strip() or not body.questions:
        raise HTTPException(400, "시험지 이름과 문제가 필요합니다.")

    exam_id = db.execute(
        "INSERT INTO exams (user_id, wordbook_id, name, format, questions, question_count, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user["id"], body.wordbook_id, body.name.strip(), body.format,
         json.dumps(body.questions, ensure_ascii=False), len(body.questions), _now()),
        commit=True,
    )
    return {"status": "success", "exam_id": exam_id}


@app.get("/api/exams")
def list_exams(user=Depends(current_user)):
    # attempt_count / best_score 는 '현재 사용자 본인'의 응시 기준 (내 시험지 = 내 결과)
    rows = db.query_all(
        "SELECT e.id, e.name, e.format, e.question_count, e.created_at, wb.name AS wordbook_name, "
        "  (SELECT COUNT(*) FROM attempts a WHERE a.exam_id = e.id AND a.user_id = ?) AS attempt_count, "
        "  (SELECT MAX(a.score) FROM attempts a WHERE a.exam_id = e.id AND a.user_id = ?) AS best_score "
        "FROM exams e LEFT JOIN wordbooks wb ON wb.id = e.wordbook_id "
        "WHERE e.user_id = ? ORDER BY e.created_at DESC",
        (user["id"], user["id"], user["id"]),
    )
    for r in rows:
        r["format_label"] = FORMAT_LABELS.get(r["format"], r["format"])
    return {"exams": rows}


def _exam_visible_to(user_id: int, exam_id: int):
    """본인이 소유한 시험지면 접근 허용."""
    return db.query_one("SELECT * FROM exams WHERE id=? AND user_id=?", (exam_id, user_id))


@app.get("/api/exams/{exam_id}")
def get_exam(exam_id: int, user=Depends(current_user)):
    exam = _exam_visible_to(user["id"], exam_id)
    if not exam:
        raise HTTPException(404, "시험지를 찾을 수 없습니다.")
    exam["questions"] = json.loads(exam["questions"])
    exam["format_label"] = FORMAT_LABELS.get(exam["format"], exam["format"])
    return {"exam": exam}


@app.delete("/api/exams/{exam_id}")
def delete_exam(exam_id: int, user=Depends(current_user)):
    exam = db.query_one("SELECT id FROM exams WHERE id=? AND user_id=?", (exam_id, user["id"]))
    if not exam:
        raise HTTPException(404, "시험지를 찾을 수 없습니다.")
    db.execute("DELETE FROM exams WHERE id=?", (exam_id,), commit=True)
    return {"status": "success"}


class ExamEditBody(BaseModel):
    name: str


@app.patch("/api/exams/{exam_id}")
def edit_exam(exam_id: int, body: ExamEditBody, user=Depends(current_user)):
    """시험지 이름 수정."""
    ex = db.query_one("SELECT id FROM exams WHERE id=? AND user_id=?", (exam_id, user["id"]))
    if not ex:
        raise HTTPException(404, "시험지를 찾을 수 없습니다.")
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "이름을 입력해주세요.")
    db.execute("UPDATE exams SET name=? WHERE id=?", (name, exam_id), commit=True)
    return {"status": "success"}


# ==================================================================
# 응시 결과 저장
# ==================================================================
class SaveAttemptBody(BaseModel):
    exam_id: int
    score: int
    correct: int
    total: int
    time_taken: int = 0
    results: list            # 브라우저가 채점한 문항별 결과
    graded_by: str = "ondevice"


@app.post("/api/attempts")
def save_attempt(body: SaveAttemptBody, user=Depends(current_user)):
    """브라우저에서 채점이 끝난 응시 결과를 저장한다. (채점 자체는 서버가 하지 않음)"""
    if not _exam_visible_to(user["id"], body.exam_id):
        raise HTTPException(404, "시험지를 찾을 수 없습니다.")
    now = _now()
    attempt_id = db.execute(
        "INSERT INTO attempts (exam_id, user_id, score, correct, total, time_taken, results, graded_by, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (body.exam_id, user["id"], body.score, body.correct, body.total, body.time_taken,
         json.dumps(body.results, ensure_ascii=False), body.graded_by, now),
        commit=True,
    )
    return {"status": "success", "attempt_id": attempt_id, "created_at": now}


class RegradeAttemptBody(BaseModel):
    score: int
    correct: int
    total: int
    results: list
    graded_by: str


@app.post("/api/attempts/{attempt_id}/regrade")
def regrade_attempt(attempt_id: int, body: RegradeAttemptBody, user=Depends(current_user)):
    """글자 비교로 채점된 응시를 브라우저 AI 로 다시 채점한 결과로 덮어쓴다. (응시 시간·날짜는 그대로)"""
    att = db.query_one("SELECT id FROM attempts WHERE id=? AND user_id=?", (attempt_id, user["id"]))
    if not att:
        raise HTTPException(404, "응시 기록을 찾을 수 없습니다.")
    db.execute(
        "UPDATE attempts SET score=?, correct=?, total=?, results=?, graded_by=? WHERE id=?",
        (body.score, body.correct, body.total,
         json.dumps(body.results, ensure_ascii=False), body.graded_by, attempt_id),
        commit=True,
    )
    return {"status": "success"}


# ==================================================================
# 학부모 리포트 (읽기전용 공유 링크)
# ==================================================================
def _build_report(uid: int):
    """공유용 진도 리포트 데이터 집계."""
    u = auth.get_user_full(uid)
    if not u:
        return None
    wb = db.query_one("SELECT COUNT(*) c FROM wordbooks WHERE user_id=?", (uid,))["c"]
    words = db.query_one(
        "SELECT COUNT(*) c FROM words w JOIN wordbooks wb ON wb.id=w.wordbook_id WHERE wb.user_id=?",
        (uid,))["c"]
    ex = db.query_one("SELECT COUNT(*) c FROM exams WHERE user_id=?", (uid,))["c"]
    agg = db.query_one(
        "SELECT COUNT(*) c, COALESCE(ROUND(AVG(score)),0) avg, COALESCE(MAX(score),0) best "
        "FROM attempts WHERE user_id=?", (uid,))
    trend = list(reversed(db.query_all(
        "SELECT score, created_at FROM attempts WHERE user_id=? ORDER BY created_at DESC LIMIT 20", (uid,))))
    recent = db.query_all(
        "SELECT a.id, a.score, a.correct, a.total, a.created_at, e.name AS exam_name "
        "FROM attempts a JOIN exams e ON e.id=a.exam_id WHERE a.user_id=? "
        "ORDER BY a.created_at DESC LIMIT 8", (uid,))
    return {
        "nickname": u.get("nickname") or u["email"].split("@")[0],
        "generated_at": _now(),
        "totals": {"wordbooks": wb, "words": words, "exams": ex, "attempts": agg["c"]},
        "avg_score": agg["avg"], "best_score": agg["best"],
        "trend": trend, "recent": recent,
    }


@app.post("/api/report/share")
def create_share(user=Depends(current_user)):
    """공유 토큰 발급(이미 있으면 재사용)."""
    row = db.query_one("SELECT token FROM report_shares WHERE user_id=?", (user["id"],))
    if row:
        token = row["token"]
    else:
        token = secrets.token_urlsafe(12)
        db.execute("INSERT INTO report_shares (token, user_id, created_at) VALUES (?, ?, ?)",
                   (token, user["id"], _now()), commit=True)
    return {"token": token, "path": f"/app/report.html?t={token}"}


@app.get("/api/report/share")
def get_share(user=Depends(current_user)):
    row = db.query_one("SELECT token FROM report_shares WHERE user_id=?", (user["id"],))
    return {"token": row["token"] if row else None,
            "path": f"/app/report.html?t={row['token']}" if row else None}


@app.delete("/api/report/share")
def revoke_share(user=Depends(current_user)):
    db.execute("DELETE FROM report_shares WHERE user_id=?", (user["id"],), commit=True)
    return {"status": "success"}


@app.get("/api/public/report/{token}")
def public_report(token: str):
    """토큰만 있으면 로그인 없이 볼 수 있는 리포트 (학부모용)."""
    row = db.query_one("SELECT user_id FROM report_shares WHERE token=?", (token,))
    if not row:
        raise HTTPException(404, "리포트를 찾을 수 없습니다.")
    data = _build_report(row["user_id"])
    if not data:
        raise HTTPException(404, "리포트를 찾을 수 없습니다.")
    return data


@app.get("/api/public/report/{token}/attempt/{attempt_id}")
def public_report_attempt(token: str, attempt_id: int):
    """공유 토큰으로 특정 응시의 문항별 결과 보기 (로그인 불필요, 해당 토큰 소유자의 응시만)."""
    row = db.query_one("SELECT user_id FROM report_shares WHERE token=?", (token,))
    if not row:
        raise HTTPException(404, "리포트를 찾을 수 없습니다.")
    att = db.query_one("SELECT * FROM attempts WHERE id=? AND user_id=?",
                       (attempt_id, row["user_id"]))
    if not att:
        raise HTTPException(404, "응시 기록을 찾을 수 없습니다.")
    exam = db.query_one("SELECT name FROM exams WHERE id=?", (att["exam_id"],))
    return {
        "exam_name": exam["name"] if exam else "시험",
        "score": att["score"], "correct": att["correct"], "total": att["total"],
        "created_at": att["created_at"],
        "results": json.loads(att["results"]),
    }


@app.get("/api/exams/{exam_id}/attempts")
def list_attempts(exam_id: int, user=Depends(current_user)):
    # 본인 소유 시험지만 접근 허용
    if not _exam_visible_to(user["id"], exam_id):
        raise HTTPException(404, "시험지를 찾을 수 없습니다.")
    return {"attempts": db.query_all(
        "SELECT id, score, correct, total, time_taken, created_at "
        "FROM attempts WHERE exam_id=? AND user_id=? ORDER BY created_at DESC", (exam_id, user["id"]),
    )}


@app.get("/api/attempts/{attempt_id}")
def get_attempt(attempt_id: int, user=Depends(current_user)):
    att = db.query_one("SELECT * FROM attempts WHERE id=? AND user_id=?", (attempt_id, user["id"]))
    if not att:
        raise HTTPException(404, "응시 기록을 찾을 수 없습니다.")
    att["results"] = json.loads(att["results"])
    return {"attempt": att}


class PilotDeviceBody(BaseModel):
    webgpu: bool | None = None
    model_loaded: bool | None = None
    load_ms: int | None = None


@app.post("/api/pilot/device")
def pilot_device(body: PilotDeviceBody, request: Request, user=Depends(current_user)):
    """참가자 기기/접근성 기록(WebGPU·모델로딩·로딩시간). 필드별 upsert."""
    ua = (request.headers.get("user-agent") or "")[:300]
    wb = None if body.webgpu is None else (1 if body.webgpu else 0)
    ml = None if body.model_loaded is None else (1 if body.model_loaded else 0)
    db.execute(
        "INSERT INTO pilot_devices (user_id, webgpu, model_loaded, load_ms, user_agent, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?) "
        "ON CONFLICT(user_id) DO UPDATE SET "
        "webgpu=COALESCE(excluded.webgpu, webgpu), "
        "model_loaded=COALESCE(excluded.model_loaded, model_loaded), "
        "load_ms=COALESCE(excluded.load_ms, load_ms), "
        "user_agent=COALESCE(excluded.user_agent, user_agent), "
        "updated_at=excluded.updated_at",
        (user["id"], wb, ml, body.load_ms, ua, _now()), commit=True)
    return {"status": "success"}


def admin_user(user=Depends(current_user)):
    """관리자만 통과. 관리자 = .env 의 ADMIN_EMAILS 에 있는 이메일."""
    full = auth.get_user_full(user["id"])
    if not full or not _is_admin_email(full["email"]):
        raise HTTPException(403, "관리자만 접근할 수 있습니다.")
    return user


# ==================================================================
# 공지 (관리자가 쓰고, 대시보드에 작게 보인다)
# ==================================================================
ANNOUNCE_LEVELS = ("info", "update", "important")
ANNOUNCE_PEEK_MODES = ("title", "first", "custom")   # 접힌 줄: 제목만 / 제목+본문 첫 줄 / 제목+직접 쓴 한 줄


def _with_i18n(rows):
    """공지 행의 i18n 칸(JSON 글) → dict. 비었거나 깨졌으면 {} (그 언어 화면엔 한국어 원문이 보인다)."""
    out = []
    for r in rows:
        r = dict(r)
        try:
            r["i18n"] = json.loads(r.get("i18n") or "{}")
        except ValueError:
            r["i18n"] = {}
        out.append(r)
    return out


@app.get("/api/announcements")
def list_announcements(user=Depends(current_user)):
    """대시보드용: 게시 중인 공지 최신 3개 (번역 포함)."""
    return {"announcements": _with_i18n(db.query_all(
        "SELECT id, title, body, level, peek_mode, peek, i18n, created_at FROM announcements "
        "WHERE active=1 ORDER BY created_at DESC LIMIT 3"))}


class AnnouncementBody(BaseModel):
    title: str | None = None
    body: str | None = None
    level: str | None = None
    peek_mode: str | None = None
    peek: str | None = None
    active: bool | None = None
    i18n: dict | None = None   # {"en": {"title", "peek", "body"}, "zh": {...}}. {} 이면 번역 지우기


def _clean_announcement(body: AnnouncementBody):
    """입력 검사 후 바꿀 칸만 dict 로."""
    out = {}
    if body.title is not None:
        t = body.title.strip()
        if not (1 <= len(t) <= 80):
            raise HTTPException(400, "제목은 1~80자여야 합니다.")
        out["title"] = t
    if body.body is not None:
        b = body.body.strip()
        if len(b) > 5000:
            raise HTTPException(400, "내용은 5000자 이하여야 합니다.")
        out["body"] = b
    if body.level is not None:
        if body.level not in ANNOUNCE_LEVELS:
            raise HTTPException(400, "알 수 없는 공지 종류입니다.")
        out["level"] = body.level
    if body.peek_mode is not None:
        if body.peek_mode not in ANNOUNCE_PEEK_MODES:
            raise HTTPException(400, "알 수 없는 표시 방식입니다.")
        out["peek_mode"] = body.peek_mode
    if body.peek is not None:
        p = " ".join(body.peek.split())   # 한 줄로
        if len(p) > 120:
            raise HTTPException(400, "접힌 줄 문구는 120자 이하여야 합니다.")
        out["peek"] = p
    if body.active is not None:
        out["active"] = 1 if body.active else 0
    if body.i18n is not None:
        clean = {}
        for lang, tr in body.i18n.items():
            if lang not in ("en", "zh") or not isinstance(tr, dict):
                raise HTTPException(400, "번역 형식이 잘못되었습니다.")
            fields = {k: str(tr.get(k) or "").strip() for k in ("title", "peek", "body")}
            if not fields["title"]:
                continue   # 제목 없는 번역은 버린다
            fields["title"] = fields["title"][:200]
            fields["peek"] = " ".join(fields["peek"].split())[:300]
            fields["body"] = fields["body"][:10000]
            clean[lang] = fields
        out["i18n"] = json.dumps(clean, ensure_ascii=False)
    return out


@app.get("/api/admin/announcements")
def admin_list_announcements(user=Depends(admin_user)):
    return {"announcements": _with_i18n(db.query_all(
        "SELECT id, title, body, level, peek_mode, peek, i18n, active, created_at, updated_at FROM announcements "
        "ORDER BY created_at DESC"))}


@app.post("/api/admin/announcements")
def admin_create_announcement(body: AnnouncementBody, user=Depends(admin_user)):
    f = _clean_announcement(body)
    if "title" not in f:
        raise HTTPException(400, "제목을 입력해주세요.")
    new_id = db.execute(
        "INSERT INTO announcements (title, body, level, peek_mode, peek, i18n, active, created_by, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (f["title"], f.get("body", ""), f.get("level", "info"), f.get("peek_mode", "first"), f.get("peek", ""),
         f.get("i18n", ""), f.get("active", 1), user["id"], _now()),
        commit=True)
    return {"status": "success", "id": new_id}


@app.patch("/api/admin/announcements/{ann_id}")
def admin_update_announcement(ann_id: int, body: AnnouncementBody, user=Depends(admin_user)):
    if not db.query_one("SELECT id FROM announcements WHERE id=?", (ann_id,)):
        raise HTTPException(404, "공지를 찾을 수 없습니다.")
    f = _clean_announcement(body)
    if not f:
        return {"status": "success"}
    cols = ", ".join(f"{k}=?" for k in f)   # 키는 _clean_announcement 가 정한 것만 (SQL 주입 없음)
    db.execute(f"UPDATE announcements SET {cols}, updated_at=? WHERE id=?",
               (*f.values(), _now(), ann_id), commit=True)
    return {"status": "success"}


@app.delete("/api/admin/announcements/{ann_id}")
def admin_delete_announcement(ann_id: int, user=Depends(admin_user)):
    db.execute("DELETE FROM announcements WHERE id=?", (ann_id,), commit=True)
    return {"status": "success"}


# ==================================================================
# 관리자: 사용자 통계
# ==================================================================
def _days_ago(n):
    return (datetime.now(timezone.utc) - _timedelta(days=n)).isoformat()


def _daily_counts(table, days=14, where="", params=()):
    """최근 days 일 동안 날짜별(UTC) 행 수. 빈 날도 0 으로 채운다."""
    since = (datetime.now(timezone.utc) - _timedelta(days=days - 1)).date()
    rows = db.query_all(
        f"SELECT substr(created_at, 1, 10) d, COUNT(*) c FROM {table} "
        f"WHERE created_at >= ? {where} GROUP BY d", (since.isoformat(), *params))
    got = {r["d"]: r["c"] for r in rows}
    out = []
    for i in range(days):
        d = (since + _timedelta(days=i)).isoformat()
        out.append({"date": d, "count": got.get(d, 0)})
    return out


@app.get("/api/admin/overview")
def admin_overview(user=Depends(admin_user)):
    """관리자 콘솔 '개요' · '사용자' 탭: 가입·활동·콘텐츠 통계와 사용자 목록. 관리자 계정은 숫자에서 뺀다."""
    admins = sorted(ADMIN_EMAILS) or [""]
    ph = ",".join("?" * len(admins))
    not_admin = f"lower(email) NOT IN ({ph})"
    uid_not_admin = f"user_id NOT IN (SELECT id FROM users WHERE lower(email) IN ({ph}))"

    def one(sql, params=()):
        return db.query_one(sql, params)["c"]

    users_total = one(f"SELECT COUNT(*) c FROM users WHERE {not_admin}", admins)
    verified = one(f"SELECT COUNT(*) c FROM users WHERE is_verified=1 AND {not_admin}", admins)
    new_7 = one(f"SELECT COUNT(*) c FROM users WHERE created_at >= ? AND {not_admin}", (_days_ago(7), *admins))
    new_30 = one(f"SELECT COUNT(*) c FROM users WHERE created_at >= ? AND {not_admin}", (_days_ago(30), *admins))

    # 활동 = 로그인(세션 발급) · 응시 · 단어장 · 시험지 만들기 중 하나라도
    activity = (
        "SELECT user_id, created_at FROM sessions UNION ALL "
        "SELECT user_id, created_at FROM attempts UNION ALL "
        "SELECT user_id, created_at FROM wordbooks UNION ALL "
        "SELECT user_id, created_at FROM exams")

    def active_since(days):
        return one(f"SELECT COUNT(DISTINCT user_id) c FROM ({activity}) WHERE created_at >= ? AND {uid_not_admin}",
                   (_days_ago(days), *admins))

    agg = db.query_one(
        f"SELECT COUNT(*) c, ROUND(AVG(score)) avg FROM attempts WHERE {uid_not_admin}", admins)
    totals = {
        "wordbooks": one(f"SELECT COUNT(*) c FROM wordbooks WHERE {uid_not_admin}", admins),
        "words": one(f"SELECT COUNT(*) c FROM words w JOIN wordbooks wb ON wb.id=w.wordbook_id "
                     f"WHERE wb.{uid_not_admin}", admins),
        "exams": one(f"SELECT COUNT(*) c FROM exams WHERE {uid_not_admin}", admins),
        "attempts": agg["c"],
        "avg_score": agg["avg"],
    }

    formats = db.query_all(
        f"SELECT format k, COUNT(*) c FROM exams WHERE {uid_not_admin} GROUP BY format ORDER BY c DESC", admins)
    for f in formats:
        f["label"] = FORMAT_LABELS.get(f["k"], f["k"])
    languages = db.query_all(
        f"SELECT COALESCE(language,'en') k, COUNT(*) c FROM wordbooks WHERE {uid_not_admin} "
        "GROUP BY k ORDER BY c DESC", admins)

    users = db.query_all(
        "SELECT u.id, u.email, u.nickname, u.is_verified, u.created_at, "
        "  (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id=u.id) last_login, "
        f"  (SELECT MAX(x.created_at) FROM ({activity}) x WHERE x.user_id=u.id) last_active, "
        "  (SELECT COUNT(*) FROM wordbooks wb WHERE wb.user_id=u.id) wordbooks, "
        "  (SELECT COUNT(*) FROM words w JOIN wordbooks wb ON wb.id=w.wordbook_id WHERE wb.user_id=u.id) words, "
        "  (SELECT COUNT(*) FROM exams e WHERE e.user_id=u.id) exams, "
        "  (SELECT COUNT(*) FROM attempts a WHERE a.user_id=u.id) attempts, "
        "  (SELECT ROUND(AVG(a.score)) FROM attempts a WHERE a.user_id=u.id) avg_score, "
        "  d.webgpu, d.model_loaded "
        "FROM users u LEFT JOIN pilot_devices d ON d.user_id=u.id "
        f"WHERE lower(u.email) NOT IN ({ph}) "
        "ORDER BY u.created_at DESC", admins)

    return {
        "users": {"total": users_total, "verified": verified, "new_7d": new_7, "new_30d": new_30,
                  "active_7d": active_since(7), "active_30d": active_since(30)},
        "totals": totals,
        "signups_daily": _daily_counts("users", where=f"AND {not_admin}", params=admins),
        "attempts_daily": _daily_counts("attempts", where=f"AND {uid_not_admin}", params=admins),
        "formats": formats,
        "languages": languages,
        "user_list": users,
    }


@app.get("/api/admin/pilot")
def admin_pilot(user=Depends(admin_user)):
    """관리자 콘솔: 파일럿 데이터(채점 모드 분포·온디바이스 성공률·기기)."""
    modes = db.query_all(
        "SELECT COALESCE(NULLIF(graded_by,''),'(none)') m, COUNT(*) c FROM attempts GROUP BY m")
    mode_map = {m["m"]: m["c"] for m in modes}
    on, sv = mode_map.get("ondevice", 0), mode_map.get("fallback", 0)
    written = on + sv

    # 기기/접근성 (IRR '접근 격차' 실증)
    devices = db.query_all(
        "SELECT d.user_id, d.webgpu, d.model_loaded, d.load_ms, d.user_agent, u.email "
        "FROM pilot_devices d LEFT JOIN users u ON u.id=d.user_id ORDER BY d.updated_at DESC")
    load_times = [d["load_ms"] for d in devices if d["load_ms"]]
    device = {
        "total": len(devices),
        "webgpu_yes": sum(1 for d in devices if d["webgpu"]),
        "loaded_yes": sum(1 for d in devices if d["model_loaded"]),
        "avg_load_s": round(sum(load_times) / len(load_times) / 1000, 1) if load_times else None,
        "list": devices,
    }

    # 참가자별 집계
    per = db.query_all(
        "SELECT a.user_id, u.email, COUNT(*) attempts, "
        "SUM(CASE WHEN a.graded_by='ondevice' THEN 1 ELSE 0 END) ondevice, "
        "SUM(CASE WHEN a.graded_by='fallback' THEN 1 ELSE 0 END) fallback, "
        "ROUND(AVG(a.score)) avg_score "
        "FROM attempts a LEFT JOIN users u ON u.id=a.user_id GROUP BY a.user_id ORDER BY attempts DESC")
    return {
        "modes": mode_map,
        "ondevice_rate": round(on / written * 100) if written else None,
        "written_attempts": written,
        "fallback": sv,
        "total_attempts": db.query_one("SELECT COUNT(*) c FROM attempts")["c"],
        "participants": db.query_one("SELECT COUNT(DISTINCT user_id) c FROM attempts")["c"],
        "device": device,
        "per_participant": per,
    }


# ==================================================================
# PDF 다운로드
# ==================================================================
class LangBody(BaseModel):
    lang: str = "ko"   # PDF 문구 언어 = 앱 화면 언어 (ko | en | zh)


# 다운로드 파일 이름에 붙는 말 (화면 언어별)
PDF_NAMES = {
    "ko": {"progress": "학습리포트", "result": "결과", "answers": "정답", "exam": "시험"},
    "en": {"progress": "Progress_Report", "result": "Results", "answers": "Answers", "exam": "Test"},
    "zh": {"progress": "学习报告", "result": "结果", "answers": "答案", "exam": "测验"},
}


def _pdf_lang(body):
    lang = (body.lang if body else "ko") or "ko"
    return lang if lang in PDF_NAMES else "ko"


@app.post("/api/report/pdf")
def download_progress_pdf(user=Depends(current_user), body: LangBody | None = None):
    """전체 학습 진도 리포트 PDF — 웹 리포트(report.html)와 동일한 데이터·디자인."""
    uid = user["id"]
    lang = _pdf_lang(body)
    data = _build_report(uid)
    out = os.path.join(UPLOAD_DIR, f"progress_{uid}.pdf")
    pdf_export.create_progress_pdf(data, out, lang=lang)
    return FileResponse(out, filename=f"{PDF_NAMES[lang]['progress']}.pdf", media_type="application/pdf")


class PdfOptions(BaseModel):
    title: str | None = None
    font: str = "round"        # round(둥근고딕) | gothic(고딕) | myeongjo(명조)
    font_size: int = 10        # 문항 글자 크기(pt)
    columns: int = 1           # 1~4 단 (문항형은 2단까지, 표는 4단까지)
    spacing: int = 8           # 문항 간격 (표 레이아웃에서는 행 높이)
    layout: str = "list"       # list(문항형) | table(엑셀처럼 촘촘한 표 — 뜻 쓰기 시험지만)
    numbers: bool = True       # 표: 번호 칸 (끄면 단어 | 뜻 칸만)
    fill: bool = False         # 표: 행을 늘려 쪽 아래 끝까지 꽉 채우기
    show_title: bool = True    # 제목
    show_meta: bool = True     # 제목 아래 형식 · 문항 수 줄
    lang: str = "ko"           # PDF 안내 문구 언어: ko | en | zh | ja
    answer_key: bool = True     # (사용 안함) 정답지는 별도 파일로
    header_fields: bool = True  # 이름/날짜/점수 칸
    show_school: bool = True    # 상단 브랜드 문구
    kind: str = "quiz"          # quiz(문제지) | answers(정답·해설지, 별도 PDF)


@app.post("/api/exams/{exam_id}/pdf")
def download_exam_pdf(exam_id: int, user=Depends(current_user), opts: PdfOptions | None = None):
    exam = db.query_one("SELECT * FROM exams WHERE id=? AND user_id=?", (exam_id, user["id"]))
    if not exam:
        raise HTTPException(404, "시험지를 찾을 수 없습니다.")
    o = (opts or PdfOptions()).dict()
    kind = o.get("kind", "quiz")
    o["kind"] = kind
    o["watermark"] = False
    o["format"] = exam["format"]
    o["title"] = (o.get("title") or exam["name"]).strip() or exam["name"]
    suffix = "_answers" if kind == "answers" else ""
    out = os.path.join(UPLOAD_DIR, f"quiz_{exam_id}{suffix}.pdf")
    pdf_export.create_quiz_pdf(json.loads(exam["questions"]), out, options=o)
    names = PDF_NAMES.get(o.get("lang"), PDF_NAMES["ko"])
    fname = f"{o['title']}{'_' + names['answers'] if kind == 'answers' else ''}.pdf"
    return FileResponse(out, filename=fname, media_type="application/pdf")


@app.post("/api/attempts/{attempt_id}/pdf")
def download_report_pdf(attempt_id: int, user=Depends(current_user), body: LangBody | None = None):
    att = db.query_one("SELECT * FROM attempts WHERE id=? AND user_id=?", (attempt_id, user["id"]))
    if not att:
        raise HTTPException(404, "응시 기록을 찾을 수 없습니다.")
    exam = db.query_one("SELECT name, format FROM exams WHERE id=?", (att["exam_id"],)) or {}
    data = {"score": att["score"], "correct": att["correct"], "total": att["total"],
            "results": json.loads(att["results"]),
            "exam_name": exam.get("name") or PDF_NAMES[_pdf_lang(body)]["exam"], "format": exam.get("format"),
            "created_at": att["created_at"], "time_taken": att["time_taken"]}
    out = os.path.join(UPLOAD_DIR, f"report_{attempt_id}.pdf")
    lang = _pdf_lang(body)
    pdf_export.create_report_pdf(data, out, lang=lang)
    return FileResponse(out, filename=f"{data['exam_name']}_{PDF_NAMES[lang]['result']}.pdf", media_type="application/pdf")


# ==================================================================
# 온디바이스 모델 배달
#   model/ 폴더에 모델 파일(.litertlm)과 manifest.json(이름표)을 두면 서버가 그대로 내려준다.
#   HuggingFace 가 막힌 곳(중국 등)에서도 우리 서버에서 받을 수 있게 하려는 것.
#   받는 쪽 코드는 static/app/ondevice/modelLoader.js, 이름표 만들기는 tools/model/make_manifest.py
# ==================================================================
MODEL_DIR = os.getenv("MODEL_DIR") or os.path.join(BASE_DIR, "model")
os.makedirs(MODEL_DIR, exist_ok=True)


# 모델을 32MB 조각 파일로도 내준다 (/model/parts/{지문16자}/{번호}.bin).
# 조각 하나가 512MB 보다 작아서 Cloudflare 가 사용자 가까운 거점에 캐시한다 → 먼 곳(중국)에서도 한국까지 오지 않고 받는다.
# 파일을 실제로 나누지 않고, 큰 파일에서 그 부분만 잘라 보낸다. 주소에 지문이 들어가서 모델이 바뀌면 주소도 바뀐다 (캐시 섞임 없음).
MODEL_PART_SIZE = 32 * 1024 * 1024


def _model_manifest():
    """model/manifest.json + 모델 파일이 다 올라왔는지 확인. (manifest, 모델 파일 경로)"""
    path = os.path.join(MODEL_DIR, "manifest.json")
    if not os.path.exists(path):
        raise HTTPException(404, "모델 이름표가 없습니다. model/ 폴더에 모델과 manifest.json 을 넣어주세요.")
    with open(path, encoding="utf-8") as f:
        manifest = json.load(f)
    # 모델 파일이 덜 올라왔으면(업로드가 끊겨 크기가 다르면) 이름표를 주지 않는다.
    # 그래야 브라우저가 잘린 파일을 받아 "손상" 오류를 내는 대신, 아직 준비 중이라고 안내한다.
    model_path = os.path.join(MODEL_DIR, os.path.basename(manifest.get("file", "")))
    if not os.path.isfile(model_path) or os.path.getsize(model_path) != manifest.get("size_bytes"):
        raise HTTPException(503, "서버에 AI 모델 파일을 준비하는 중이에요. 잠시 후 다시 시도해 주세요.")
    return manifest, model_path


@app.get("/api/model/manifest")
def model_manifest():
    """지금 배달 중인 모델 정보 (파일명 · 버전 · 크기 · sha256) + 조각 받기 정보 (part_size · parts_key)."""
    manifest, _ = _model_manifest()
    sha = str(manifest.get("sha256") or "")
    if len(sha) >= 16:
        manifest = {**manifest, "part_size": MODEL_PART_SIZE, "parts_key": sha[:16]}
    return manifest


@app.get("/model/parts/{key}/{name}")
def download_model_part(key: str, name: str):
    """모델 조각 하나 (32MB, 마지막 조각은 더 작음). Cloudflare 가 캐시하도록 1년 · immutable."""
    manifest, model_path = _model_manifest()
    m = re.fullmatch(r"(\d{1,5})\.bin", name)
    if not m or key != str(manifest.get("sha256") or "")[:16]:
        raise HTTPException(404, "모델 파일을 찾을 수 없습니다.")
    size = manifest["size_bytes"]
    index = int(m.group(1))
    start = index * MODEL_PART_SIZE
    if start >= size:
        raise HTTPException(404, "모델 파일을 찾을 수 없습니다.")
    length = min(MODEL_PART_SIZE, size - start)

    def body():
        with open(model_path, "rb") as f:
            f.seek(start)
            left = length
            while left > 0:
                chunk = f.read(min(1024 * 1024, left))
                if not chunk:
                    break
                left -= len(chunk)
                yield chunk

    return StreamingResponse(body(), media_type="application/octet-stream", headers={
        "Content-Length": str(length),
        "Cache-Control": "public, max-age=31536000, immutable",
        **_MODEL_CORS,
    })


@app.get("/model/{filename}")
def download_model(filename: str):
    """모델 파일 내려주기. FileResponse 가 Range 요청(일부만 받기 · 이어받기)을 지원한다."""
    safe = os.path.basename(filename)  # ../ 경로 탈출 방지
    path = os.path.join(MODEL_DIR, safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "모델 파일을 찾을 수 없습니다.")
    resp = FileResponse(path, media_type="application/octet-stream")
    # 브라우저 HTTP 캐시에는 넣지 않는다. 저장은 modelLoader.js 가 Cache Storage 에 한 벌만 (이중 저장 방지)
    resp.headers["Cache-Control"] = "no-store"
    resp.headers.update(_MODEL_CORS)
    return resp


# 모델 파일은 model.voquiz.com(Cloudflare 를 거치지 않는 주소)에서도 받는다. 화면은 voquiz.com 이라 다른 출처 →
# CORS 허용이 필요하다. 모델은 누구나 받는 공개 파일이라 * 로 연다. 조각 받기(Range)를 위해 Range 를 허용하고
# Content-Range 등을 읽을 수 있게 내보낸다.
_MODEL_CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges",
}


@app.options("/model/{filename}")
def download_model_preflight(filename: str):
    """브라우저가 Range 요청 전에 보내는 확인 요청(preflight)에 답한다."""
    return Response(status_code=204, headers={
        **_MODEL_CORS,
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range",
        "Access-Control-Max-Age": "86400",
    })


# ==================================================================
# 정적 파일 (프론트엔드)
# ==================================================================
app.mount("/", StaticFiles(directory="static", html=True), name="static")
