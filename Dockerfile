# VoQuiz v2 (FastAPI + SQLite). AI 는 브라우저 안에서 돌고, 서버는 저장 · PDF · 모델 배달만 한다
FROM python:3.12-slim

WORKDIR /app

# 의존성 먼저 설치 (코드보다 앞에 둬야 다시 빌드할 때 빠르다)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 앱 코드 복사 (data · uploads · venv · model 은 .dockerignore 로 뺀다)
COPY . .

# 회원 데이터와 모델은 /data 볼륨에 둔다 → 다시 배포해도 안 지워진다
ENV DATA_DIR=/data \
    UPLOAD_DIR=/data/uploads \
    PORT=8080 \
    PYTHONUNBUFFERED=1 \
    MODEL_DIR=/data/model
RUN mkdir -p /data/uploads /data/model

EXPOSE 8080

# DB 가 SQLite 파일 하나라서 프로세스는 1개로 돌린다
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]
