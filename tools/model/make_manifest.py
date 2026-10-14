"""
모델 파일의 이름표(manifest.json)를 만든다. 크기와 sha256 지문을 계산해서 적는다.
브라우저(hashCheck.js)는 받은 파일의 sha256 을 이 값과 비교해서 깨졌는지 확인한다.

사용법
  python3 tools/model/make_manifest.py model/gemma-4-E4B-it-web.litertlm
  python3 tools/model/make_manifest.py <모델 파일> --version gemma-4-E4B-it-web-2026-10 --expect <HuggingFace 의 sha256>

--expect 를 주면 계산한 지문과 비교해서 다르면 manifest 를 안 쓴다 (받다가 깨진 파일 걸러내기).
manifest.json 은 모델 파일과 같은 폴더(model/)에 생긴다.
"""

import argparse
import hashlib
import json
import os
import sys
import time


def sha256_of(path, chunk=8 * 1024 * 1024):
    # 3GB 를 한 번에 읽으면 메모리가 터지니까 8MB 씩 넣는다 (브라우저 sha256.js 와 같은 생각)
    h = hashlib.sha256()
    size = os.path.getsize(path)
    done = 0
    t0 = time.time()
    with open(path, "rb") as f:
        while True:
            b = f.read(chunk)
            if not b:
                break
            h.update(b)
            done += len(b)
            print(f"\r  sha256 {done * 100 // max(size, 1):3d}%", end="", flush=True)
    print(f"  ({time.time() - t0:.1f}s)")
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser(description="모델 manifest.json 만들기")
    ap.add_argument("model", help="모델 파일 경로 (.litertlm)")
    ap.add_argument("--version", help="버전 이름 (안 주면 파일 이름에서)")
    ap.add_argument("--base", default="gemma-4-E4B-it")
    ap.add_argument("--quant", default="official-web", help="양자화 방식 (공식 웹 파일이면 official-web)")
    ap.add_argument("--expect", help="기대하는 sha256 (다르면 실패)")
    a = ap.parse_args()

    path = os.path.abspath(a.model)
    if not os.path.isfile(path):
        sys.exit(f"❌ 파일이 없어요: {path}")
    name = os.path.basename(path)
    print(f"📦 {name} ({os.path.getsize(path):,} bytes)")
    digest = sha256_of(path)
    if a.expect and digest != a.expect.lower():
        sys.exit(f"❌ sha256 이 달라요 → 파일이 깨졌을 수 있어요\n  계산: {digest}\n  기대: {a.expect}")

    manifest = {
        "file": name,
        "version": a.version or os.path.splitext(name)[0],
        "size_bytes": os.path.getsize(path),
        "sha256": digest,
        "quant": a.quant,
        "base": a.base,
    }
    out = os.path.join(os.path.dirname(path), "manifest.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"✅ {out}\n{json.dumps(manifest, ensure_ascii=False, indent=2)}")


if __name__ == "__main__":
    main()
