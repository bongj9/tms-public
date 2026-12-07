---
name: tis-build-verify
description: TIS 푸시 전 빌드/타입/테스트 검증 절차. gradlew test, npm run build(tsc --noEmit), 그리고 변경이 클 때 docker compose build로 CI 환경을 재현한다. CI에 검증 게이트가 없으므로 푸시 전 이 검증이 필수. "빌드 검증", "푸시 전 점검", "테스트 실행", "docker build 확인" 요청 시 반드시 사용할 것. qa-verifier 전용.
---

# tis-build-verify — 푸시 전 빌드 검증

TIS CI(`deploy.yml`)는 **테스트/린트 게이트가 없다**(Docker 빌드에서 `bootJar -x test`로 테스트 스킵, Flyway는 기동 시 자동 적용). 따라서 깨진 코드가 `main`에 들어가면 운영 배포(`docker compose up --build`)가 통째로 실패한다. 푸시 전 검증은 이 스킬이 책임진다.

## 검증 레벨 (변경 규모에 맞춰 선택)

### 레벨 1 — 항상
무엇을 바꿨든 최소 이만큼:
- **프론트 변경 포함 시:** `cd frontend-web && npm run build`
  - = `tsc --noEmit && vite build`. 타입 에러가 곧 안전망(테스트 프레임워크 없음).
- **백엔드 변경 포함 시:** `cd backend && ./gradlew compileJava` (빠른 컴파일 확인)

### 레벨 2 — 백엔드 로직/엔티티/서비스 변경 시
- `cd backend && ./gradlew test`
  - JUnit5 + H2. 커버리지는 제품 서브시스템 중심(ProductQuery/ProductService 등)이지만 컨텍스트 로드·매핑 정합성을 잡아준다.

### 레벨 3 — 변경이 클 때 (메모리 규칙: 푸시 전 docker build 검증)
**아래 중 하나라도 해당하면 `docker compose build`로 CI 환경 재현:**
- 엔티티/Flyway 마이그레이션 변경
- build.gradle / package.json / Dockerfile / nginx.conf / docker-compose.yml 변경
- frontend 또는 backend의 큰 변경(여러 파일, 빌드 영향)

```
docker compose build           # 백엔드 전체 (프론트는 아래 docker build 로 따로)
docker compose build backend-blue   # 백엔드만 (blue·green 은 같은 이미지)
docker build -f frontend-web/Dockerfile --target dist -o /tmp/tms-dist .  # 프론트만 (frontend 서비스는 nginx 이미지라 compose build 에 안 잡힌다)
docker compose config          # compose 문법 검증(인프라 변경 시)
```

> 이유: CI가 정확히 이 docker 빌드를 운영 서버에서 수행한다. 로컬에서 같은 빌드가 성공해야 배포 실패를 막는다. Dockerfile은 `bootJar -x test`/`npm ci && npm run build`를 그대로 재현한다.

## 실행 원칙

- **증거 기반 보고:** "통과했다"가 아니라 실제 명령과 종료 코드/핵심 출력을 제시한다.
- **플레이키 확인:** 실패 시 1회 재실행으로 비결정성 여부 확인 후 판정.
- **백그라운드 실행:** gradle test / docker build는 길다 — `run_in_background`로 돌리고 완료를 기다린다.
- 실패는 로그와 함께 담당 빌더에게 반려(자동 수정하지 않음 — 작성/검증 레인 분리).

## 푸시 가능 판정

다음을 모두 만족할 때만 "푸시 가능":
- [ ] 해당 레벨의 빌드/테스트 통과(증거 첨부)
- [ ] 경계 동기화 통과(`tis-contract-sync`)
- [ ] 레벨 3 해당 시 `docker compose build` 통과

하나라도 미충족이면 차단 사유를 명시한다.

## 보고 형식

```
[빌드 검증]
- frontend: npm run build → PASS (tsc 0 errors)
- backend:  ./gradlew test → PASS (n tests)
- docker:   docker compose build backend-blue → PASS  (엔티티+V036 변경으로 레벨3 적용)
판정: 푸시 가능
```
