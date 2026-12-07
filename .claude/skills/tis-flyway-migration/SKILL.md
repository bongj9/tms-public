---
name: tis-flyway-migration
description: TIS Flyway DB 마이그레이션 작성 규율. resources/db/migration/V###__*.sql 추가, 버전 넘버링, append-only 원칙, prod baseline/validate 제약, 엔티티 결합을 다룬다. "마이그레이션 추가", "스키마 변경", "컬럼/테이블 추가", "엔티티 필드 추가" 등 DB 스키마를 바꾸는 모든 작업에서 반드시 사용할 것. 이 규율을 어기면 운영 배포가 부팅 단계에서 실패한다.
---

# tis-flyway-migration — TIS 마이그레이션 규율

위치: `backend/src/main/resources/db/migration/`. 현재 **V001 → V035** 존재. 부팅 시 Flyway가 미적용 버전을 순서대로 자동 적용한다.

## 왜 엄격해야 하나 (이유)

- **prod는 `ddl-auto: validate`** — Hibernate가 엔티티와 실제 스키마가 다르면 부팅을 거부한다. 엔티티만 바꾸고 마이그레이션을 빠뜨리면 운영 배포(블루그린)에서 새 색이 기동에 실패해 배포가 멈춘다(옛 색은 계속 돈다).
- **블루그린이라 마이그레이션은 옛 버전과도 맞아야 한다** — 새 색이 뜨며 공용 DB 를 바꾸는 동안 옛 색이 그 DB 로 계속 요청을 처리한다. 컬럼 삭제·이름 변경·타입 축소·기본값 없는 NOT NULL 추가는 한 번에 하지 말고 "추가 → 배포 → 다음 배포에서 정리"로 나눈다.
- **prod baseline = V17**(`FLYWAY_BASELINE_VERSION:17`). 운영 DB는 V17 이후만 적용된다. dev는 0부터 전체 적용.
- Flyway는 적용된 마이그레이션의 체크섬을 기록한다. **이미 적용된 파일을 수정하면 체크섬 불일치로 부팅이 실패**한다.

## 절대 규칙 (append-only)

1. **이미 존재하는 마이그레이션 파일을 절대 수정하지 않는다.** 항상 새 `V###`를 추가한다. (오타 수정조차도 새 마이그레이션으로.)
2. **버전 번호는 순차적으로 증가.** 현재 최대 버전을 먼저 확인하고 +1 한다:
   ```
   ls backend/src/main/resources/db/migration/ | sort | tail -5
   ```
   예: 최대가 `V035`면 다음은 `V036`.
3. 파일명 규칙: `V###__설명.sql` — 더블 언더스코어, 설명은 snake/명확하게. 예: `V036__add_product_warranty_months.sql`.
4. **되돌릴 수 없다고 가정하고 작성**한다. 운영에 한 번 적용되면 수정 불가. `DROP`/파괴적 변경은 데이터 손실을 명시하고 신중히.

## 엔티티 ↔ 마이그레이션 결합

엔티티 변경과 마이그레이션은 **한 작업 안에서 짝**으로 만든다:

| 엔티티 변경 | 마이그레이션 |
|------------|-------------|
| 필드 추가 | `ALTER TABLE ... ADD COLUMN ...` (NOT NULL이면 DEFAULT 또는 기존 행 backfill 동반) |
| 필드 제거 | `ALTER TABLE ... DROP COLUMN ...` (데이터 손실 경고) |
| 새 엔티티 | `CREATE TABLE ...` |
| enum 값 추가 | 보통 컬럼이 VARCHAR라 스키마 변경 불필요할 수 있음 — 엔티티 매핑 확인 |
| 관계/FK | `ADD CONSTRAINT ... FOREIGN KEY ...` |

MariaDB 11 문법을 따른다. 기존 마이그레이션(예: `V035__add_product_delivery_type_bmt.sql`, `V032__add_product_is_additional.sql`)을 먼저 읽어 컬럼 타입·네이밍·NULL 처리 컨벤션을 맞춘다.

## NOT NULL 컬럼 추가 시 (흔한 함정)

기존 행이 있는 테이블에 NOT NULL 컬럼을 그냥 추가하면 실패한다. 안전한 순서:
1. DEFAULT 값과 함께 추가하거나,
2. nullable로 추가 → `UPDATE`로 backfill → `MODIFY ... NOT NULL`.

## 검증

- 마이그레이션 추가 후 dev에서 부팅 또는 `./gradlew test`(H2지만 매핑 정합성 일부 확인)로 점검.
- 운영 영향 큰 변경은 qa-verifier가 `docker compose build` + 기동까지 확인하도록 요청.

## 산출 보고

- 추가한 버전(V###)과 SQL 요약
- 결합된 엔티티 변경
- 데이터 손실/backfill 여부
