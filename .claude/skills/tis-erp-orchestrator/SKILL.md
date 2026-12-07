---
name: tis-erp-orchestrator
description: TIS 사내 ERP(InventorySystemV2) 풀스택 작업 오케스트레이터. 백엔드(Spring Boot)·프론트(React)·인프라 변경을 에이전트 팀으로 조율하고, DTO↔타입 경계 동기화와 빌드 검증을 푸시 전에 보장한다. TIS/ERP/재고/제품/A/S/엔터프라이즈 자산/마이그레이션 관련 기능 추가·수정·디버그·리뷰 요청 시 사용. "다시 실행", "재실행", "업데이트", "수정", "보완", "이전 결과 기반으로", "OO만 다시" 같은 후속 요청에도 사용. 단순 단일 질문은 직접 응답 가능.
---

# tis-erp-orchestrator — TIS ERP 풀스택 오케스트레이터

TIS(사내 ERP, `tera.inventorysystemv2`)의 풀스택 작업을 **에이전트 팀**으로 조율한다. 전형적 작업은 **수직 슬라이스**(엔티티+마이그레이션+DTO+서비스+컨트롤러 → 프론트 타입+API+화면)이며, 최대 리스크는 **DTO↔타입 경계의 조용한 불일치**다. CI에 검증 게이트가 없어 **푸시 전 검증**도 팀이 책임진다.

## 실행 모드: 에이전트 팀 (생성-검증 + 파이프라인 하이브리드)

**팀원(모두 opus, `.claude/agents/`에 정의):**
- `backend-engineer` — Spring Boot/JPA/Flyway/Security (스킬: `tis-backend`, `tis-flyway-migration`)
- `frontend-engineer` — React 19/fetch-API/타입 (스킬: `tis-frontend`)
- `infra-engineer` — compose/nginx/모니터링/CI (스킬: `tis-infra`)
- `qa-verifier` (general-purpose) — 경계 동기화 + 빌드 검증 (스킬: `tis-contract-sync`, `tis-build-verify`)

> 모든 `Agent`/팀원 호출에 `model: "opus"`를 명시한다.

## Phase 0: 컨텍스트 확인 (초기/후속/부분 재실행 판별)

작업 디렉토리는 `/Users/USERNAME/source/InventorySystemV2`. 시작 시:
- `_workspace/` **미존재** → **초기 실행** (전체 워크플로우)
- `_workspace/` 존재 + 사용자가 **부분 수정** 요청("프론트만 다시", "마이그레이션 보완") → **부분 재실행** (해당 에이전트만 재호출, 이전 산출물 읽어 개선)
- `_workspace/` 존재 + **새 입력** → 기존 `_workspace/`를 `_workspace_prev/`로 이동 후 **새 실행**

## Phase 1: 작업 분해 및 영향 분석

1. 요청을 도메인으로 매핑(제품/마스터/A/S/엔터프라이즈/인증/대시보드/인프라).
2. **경계 영향 사전 식별:** 이 변경이 DTO를 건드리는가? → 그렇다면 backend→frontend 경계 동기화가 핵심 경로. 엔티티를 건드리는가? → Flyway 마이그레이션 필수. 인가를 건드리는가? → 백엔드+프론트 게이팅 양쪽.
3. 작업이 단일 영역(예: 프론트 스타일만)이면 팀을 만들지 않고 단일 에이전트(서브)로 처리 — 오버헤드 회피.
4. 2개 이상 영역이 얽히면 팀 구성.

## Phase 2: 팀 구성 및 작업 할당

`TeamCreate`로 필요한 팀원만 구성(작업에 인프라가 없으면 infra-engineer 제외). `TaskCreate`로 의존성 있는 작업을 등록:

```
[리더(오케스트레이터)]
  ├── TeamCreate(team_name="tis", members=[필요한 에이전트])
  ├── TaskCreate(의존성 포함)
  │     예) T1 backend: 엔티티+V###+DTO   (선행)
  │         T2 frontend: 타입 미러+API+화면 (T1의 DTO 시그니처 의존)
  │         T3 infra: (해당 시)
  │         T4 qa: 경계 동기화+빌드 검증   (점진적, T1 끝나면 즉시 시작)
  ├── 팀원 자체 조율 (SendMessage)
  ├── 진행 모니터링 + 결과 종합
  └── 팀 정리 (TeamDelete)
```

**파이프라인 흐름(배리어 최소화):** backend가 DTO를 끝내는 즉시 그 시그니처를 frontend와 qa에게 통지 → frontend는 타입 미러를, qa는 경계 비교를 **병행** 시작. 전체 완성을 기다리지 않는다.

## Phase 3: 점진적 검증 (생성-검증)

- qa-verifier는 **각 모듈 완성 직후** 검증한다(전체 후 1회 아님).
  1. backend DTO 완성 → 즉시 `tis-contract-sync` 경계 비교 시작
  2. frontend 타입 미러 완성 → 경계 비교 재확인
  3. 코드 안정화 → `tis-build-verify` 빌드/테스트(레벨 1~3)
- 불일치/실패는 출처 병기해 담당 빌더에게 반려 → 빌더 수정 → 재검증 루프.
- **자기 승인 금지:** 작성한 에이전트가 자기 결과를 승인하지 않는다. qa-verifier가 별도 레인에서 검증.

## 데이터 전달 프로토콜

| 전략 | 용도 |
|------|------|
| 메시지(`SendMessage`) | DTO 시그니처 통지, 경계 불일치 반려, 실시간 조율 |
| 태스크(`TaskCreate/Update`) | 작업 의존성·진행 추적 |
| 파일(`_workspace/`) | 중간 산출물 — `{phase}_{agent}_{artifact}.{ext}` (예: `01_backend_dto_changes.md`) |

- 중간 산출물은 `_workspace/`에 보존(사후 검증·감사). 최종 코드 변경만 실제 소스 트리에.
- backend는 변경 DTO 시그니처를 `_workspace/01_backend_dto_changes.md`에 기록 → qa/frontend 입력.

## 에러 핸들링

- 빌드/검증 실패: 1회 재시도(플레이키 확인) 후 재실패하면 해당 결과 없이 진행하되 **보고서에 누락·차단 사유 명시**.
- 경계 불일치: 삭제·자동수정 금지. 출처(백엔드 파일:라인 ↔ 프론트 파일:라인) 병기해 담당자에게 반려.
- 마이그레이션 충돌: 기존 마이그레이션 수정 금지, 항상 새 V### (→ `tis-flyway-migration`).
- 상충 데이터: 삭제하지 않고 출처 병기.

## 커밋 / 푸시 (사용자 요청 시에만)

- 커밋 메시지는 **한글로, 변경 내용 자세하게**(사용자 메모리 규칙).
- 푸시 전 qa-verifier의 "푸시 가능" 판정 필수(경계 동기화 + 빌드 검증, 큰 변경은 `docker compose build`까지).
- frontend/backend 큰 변경 또는 빌드 영향 파일은 푸시 전 `docker compose build`로 CI 환경 재현.

## 후속 작업 지원

- 후속 키워드(다시 실행/재실행/업데이트/수정/보완/OO만 다시)로 트리거되면 Phase 0에서 `_workspace/` 확인 → 부분 재실행 판단.
- 각 에이전트는 이전 산출물이 있으면 읽고 피드백 부분만 수정(전체 재작성 금지).

## 테스트 시나리오

**정상 흐름 — "제품에 보증기간(warrantyMonths) 필드 추가":**
1. Phase 0: `_workspace/` 없음 → 초기 실행.
2. Phase 1: 제품 도메인, DTO+엔티티 변경 → 경계 동기화 + Flyway 필수, 인프라 무관 → 팀=backend+frontend+qa.
3. Phase 2: T1 backend(Product 엔티티 + `V036__add_product_warranty_months.sql` + ProductDto) → T2 frontend(types/inventory.ts `warrantyMonths?` + 화면) → T4 qa(경계 비교 + 빌드).
4. Phase 3: backend DTO 완료 즉시 qa가 경계 비교; frontend 미러 후 재확인; `npm run build` + `gradlew test` + (엔티티/마이그레이션 변경이므로) `docker compose build backend-blue`.
5. qa "푸시 가능" → (요청 시) 한글 커밋.

**에러 흐름 — 경계 불일치:**
- backend가 `warrantyMonths`를 Integer(nullable)로 추가했으나 frontend가 `warrantyMonths: number`(필수)로 미러 → qa가 `tis-contract-sync`로 감지, 출처 병기 반려 → frontend가 `warrantyMonths?: number`로 수정 → qa 재검증 통과.

**에러 흐름 — 마이그레이션 누락:**
- 엔티티만 바꾸고 V### 누락 → qa의 `docker compose build`/기동 검증에서 prod `validate` 실패 감지 → backend-engineer가 V036 추가 → 재검증.
