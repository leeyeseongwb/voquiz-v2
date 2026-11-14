#!/bin/bash
# VocaShot 실행 스크립트
# 사용법: ./run.sh
set -e
cd "$(dirname "$0")"

# 가상환경이 없으면 생성 후 의존성 설치
if [ ! -d "venv" ]; then
    echo "🔧 가상환경 생성 중..."
    python3 -m venv venv
    ./venv/bin/pip install -q -r requirements.txt
fi

# 로컬 개발용 계정 (운영 서버는 /root/voquiz.env 를 쓰고 이 파일과 상관없음)
# - DEV_MODE=1 → 테스트 계정 test@vocashot.com / test1234 + 샘플 단어장 20개
# - ADMIN_* → 관리자 계정 (서버가 켜질 때 자동 생성, 비밀번호도 이 값으로 다시 맞춤)
# 다른 값을 쓰려면 앞에 붙여 실행: ADMIN_SEED_PW='다른비번1!' ./run.sh
export DEV_MODE="${DEV_MODE:-1}"
export ADMIN_SEED_EMAIL="${ADMIN_SEED_EMAIL:-admin@vocashot.com}"
export ADMIN_SEED_PW="${ADMIN_SEED_PW:-Admin1234!}"
export ADMIN_EMAILS="${ADMIN_EMAILS:-$ADMIN_SEED_EMAIL}"

# 기존 8000 포트 프로세스 정리
lsof -ti :8000 | xargs kill -9 2>/dev/null || true

echo "🚀 VocaShot 서버 시작 → http://127.0.0.1:8000/app/"
echo "   테스트 계정: test@vocashot.com / test1234"
echo "   관리자 계정: $ADMIN_SEED_EMAIL / $ADMIN_SEED_PW"
./venv/bin/uvicorn app:app --reload --port 8000
