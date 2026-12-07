# InventorySystemV2 (TIS — 사내 ERP / Teratec ERP)

모노레포: `backend/`(Spring Boot 4 · Java 21 · JPA · Flyway · Spring Security+JWT · MariaDB) + `frontend-web/`(React 19 · Vite · TS, fetch 기반) + 루트 인프라(docker-compose 7서비스 · nginx · Prometheus/Grafana/Uptime-Kuma/Telegraf · self-hosted CI).

## 하네스: TIS ERP 풀스택

**목표:** 백엔드·프론트·인프라 변경을 에이전트 팀으로 조율하고, DTO↔타입 경계 동기화와 빌드 검증을 푸시 전에 보장한다.

**트리거:** TIS/ERP/재고/제품/A/S/엔터프라이즈 자산/마이그레이션/배포 관련 기능 추가·수정·디버그·리뷰 요청 시 `tis-erp-orchestrator` 스킬을 사용하라. "다시 실행/재실행/업데이트/보완" 등 후속 요청도 동일. 단순 단일 질문은 직접 응답 가능.

**핵심 제약(하네스가 강제):**
- 엔티티 변경 시 Flyway 마이그레이션 필수(prod `ddl-auto: validate`) — 기존 마이그레이션 수정 금지, 새 V### append-only.
- DTO 변경 시 프론트 `types/inventory.ts` 수동 미러 — 경계 동기화 검증 필수.
- 테스트 게이트는 **이미지 빌드 안**에 있음(backend `Dockerfile` 이 `./gradlew test bootJar`, frontend 가 `tsc --noEmit && vite build`).
  깨지면 배포가 실패할 뿐 PR 단계에서 안 잡히므로, 푸시 전 빌드/타입/테스트 검증은 qa-verifier 책임. 큰 변경은 `docker compose build`로 CI 환경 재현.
- 커밋 메시지는 한글로 자세하게.

## 행동 규칙 저장소: `.claude/rules/`

- 사용자가 새 행동 규칙·작업 양식을 정해주면("앞으로 ~해줘", "~할 땐 이렇게") `.claude/rules/<주제>.md` 에 저장한다. 메모리·CLAUDE.md 에 쓰지 않는다.
- 한 파일 = 한 주제. 같은 주제가 이미 있으면 그 파일을 고친다.
- 특정 경로 작업에서만 필요한 규칙은 파일 맨 위에 `paths:` frontmatter 를 단다.
- 폴더 안 `.md` 는 세션 시작 시 자동으로 읽힌다(`paths:` 가 있으면 해당 파일을 다룰 때만).

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
|------|----------|------|------|
| 2026-05-30 | 초기 구성 (에이전트 4 + 스킬 7) | 전체 | 신규 하네스 구축 |
