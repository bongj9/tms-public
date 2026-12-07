---
name: tis-contract-sync
description: TIS 백엔드 DTO ↔ 프론트 types/inventory.ts 경계면 교차 비교 검증 방법론. 풀스택 변경 후 필드 단위로 shape을 대조해 조용히 깨지는 계약 불일치를 잡는다. "경계 동기화 검증", "DTO 타입 일치 확인", "프론트-백엔드 계약 검증", 풀스택 작업 검증 시 반드시 사용할 것. qa-verifier 전용.
---

# tis-contract-sync — 경계면 교차 비교 검증

TIS는 백엔드 DTO(`backend/.../dto/*.java`)와 프론트 타입(`frontend-web/src/types/inventory.ts`, 823줄)을 **손으로 미러링**한다. 자동 생성기가 없어 불일치가 **컴파일 에러 없이** 런타임에 화면을 깨뜨린다. 이 스킬은 그 불일치를 푸시 전에 잡는다.

## 핵심 원리 — 존재 확인이 아니라 교차 비교

"타입이 있다"가 아니라 **양쪽을 동시에 열어 필드 단위로 대조**한다. 한쪽만 읽으면 의미가 없다.

## 검증 절차

### 1. 변경 범위 식별
- 이번 작업에서 추가/변경된 백엔드 DTO 목록을 입력으로 받는다(backend-engineer 보고). 없으면 git diff로 `dto/` 변경을 추출:
  ```
  git -C backend diff --name-only | grep dto/
  ```

### 2. 양쪽 동시 읽기
- 각 변경 DTO의 Java 파일과 `types/inventory.ts`의 대응 인터페이스를 **함께** 읽는다(병렬 Read).
- 대응 관계는 이름으로 찾는다: `ProductDto` ↔ `ProductDto`, `AsRequestCreateRequest` ↔ `AsRequestCreateRequest` 등(양쪽 네이밍 정렬됨).

### 3. 필드 단위 대조 체크리스트

각 필드에 대해:

| 점검 | Java(백엔드) | TS(프론트) | 불일치 예 |
|------|-------------|-----------|----------|
| 필드 존재 | 모든 필드가 | 모두 미러됨 | 백엔드에 추가된 필드가 TS에 없음 |
| 이름 | `deliveryType` | `deliveryType` | camelCase 철자 불일치 |
| 옵셔널 | `@Nullable`/Optional/null 가능 | `field?:` | 백엔드 nullable인데 TS 필수 |
| 타입 | `Long`/`Integer`/`BigDecimal` | `number` | OK / `String`→`string` |
| enum | `AsStatus` enum 값 | 리터럴 유니온 | 백엔드에 추가된 enum 값이 TS 유니온에 없음 |
| 날짜 | `LocalDateTime`/`LocalDate` | `string`(ISO) | 보통 string 직렬화 — 컨벤션 확인 |
| 중첩 | 중첩 DTO | 중첩 인터페이스 | 중첩 구조 누락 |
| 페이지 | `PageResponse<T>` | `PageResponse<T>` | 래퍼 누락 |

### 4. API 계약 교차 확인 (선택)
- 컨트롤러 응답 타입(`ResponseEntity<XxxDto>`)과 프론트 api 함수의 반환 타입 주석이 일치하는지.
- 엔드포인트 경로(`/api/...`)가 프론트 api 함수의 path와 일치하는지.

### 5. 인가 게이팅 거울 확인
- 백엔드 `SecurityConfig` 인가 규칙 변경이 있으면 프론트 `config/tabs.ts` 탭 게이팅과 일치하는지(예: ADMIN 전용 기능).

## 보고 형식

불일치는 **양쪽 출처를 병기**해 담당 에이전트가 바로 고치게 한다:

```
[불일치] ProductDto.warrantyMonths
  백엔드: backend/.../dto/ProductDto.java:42  → Integer warrantyMonths (nullable)
  프론트: types/inventory.ts:310             → 필드 없음
  조치: frontend-engineer가 `warrantyMonths?: number` 추가
```

- 일치 항목은 간단히 요약("ProductDto 12필드 일치"), 불일치는 위 형식으로 상세.
- 불일치를 **자동 수정하지 않는다** — 담당 빌더에게 반려한다(작성/검증 레인 분리).

## 점진적 적용

전체 완성 후 1회가 아니라, **backend-engineer가 DTO를 끝낸 즉시** 경계 비교를 시작해 frontend 작업과 병행한다. 늦게 잡을수록 재작업이 커진다.
