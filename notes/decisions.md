# decisions

형식: 상황 → 결정 → 다른 방법 → 고른 이유 → 결과 (나중에 채움)

## D1. (예시) parseModelJson 이 실패하면 null 을 돌려준다
- 상황: AI 답이 깨질 때가 많다.
- 결정: 에러를 던지지 않고 null.
- 다른 방법: 에러 던지기.
- 이유: 부르는 쪽(runPromptExpectingJson)이 "null 이면 다시 묻기" 로 단순해진다.
