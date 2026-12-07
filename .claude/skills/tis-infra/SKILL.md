---
name: tis-infra
description: TIS 인프라/배포/모니터링 작업 컨벤션. docker-compose 8개 서비스, Dockerfile, nginx /api 프록시 + 자체서명 SSL, Prometheus/Grafana/Uptime-Kuma/Telegraf 스택, self-hosted runner CI(deploy.yml), 환경변수/.env를 다룬다. docker-compose·nginx·monitoring·Dockerfile·CI·.env 를 수정하거나 "배포", "모니터링", "프록시", "컨테이너", "CI" 작업 요청 시 반드시 사용할 것.
---

# tis-infra — TIS 인프라 작업 컨벤션

배포: self-hosted runner(운영 서버 `/opt/TIS`)에서 `main` push 시 `ops/deploy-bluegreen.sh`로 블루그린 배포(쉬는 색 backend-blue/green 에 새 버전 → readiness 통과 → nginx upstream 전환·reload → 옛 색 우아한 종료). 전체 `docker compose up -d` 금지(두 색이 다 뜬다). 앱은 "Teratec ERP"로 배포된다.

## docker-compose 7개 서비스 (+ 볼륨 4개)

| 서비스 | 이미지/빌드 | 포트 | 핵심 |
|--------|------------|------|------|
| `db` | mariadb:11 | 127.0.0.1:3307→3306 (서버 안에서만) | `inventory_db`, 헬스체크, `db-data` 볼륨 |
| `backend-blue`/`backend-green` | `backend/Dockerfile` | (호스트 포트 없음) | `SPRING_PROFILES_ACTIVE=prod`, `as-images`·`uploads` 볼륨 마운트(두 색 공용), 4g mem / `-Xmx3g` G1GC, actuator 헬스체크 |
| `frontend` | `nginx:alpine` (배포 때 다시 만들지 않음) | 80/443/8080 | `./ssl`·`./nginx`(설정)·`ops/bluegreen`(지금 색)·`ops/bluegreen/web`(화면) 폴더 마운트 |
| `prometheus` | v2.55.0 | 127.0.0.1:9090 | 30d 보존, backend `/actuator/prometheus` 스크레이프 |
| `grafana` | 11.3.0 | 127.0.0.1:3000 (볼 때는 SSH 터널) | 대시보드 |
| `uptime-kuma` | louislam/uptime-kuma:1 | 3001 | 외부 관찰자, `/actuator/health/readiness` 1분 폴링 |
| `telegraf` | 1.32 | 127.0.0.1:9273 | docker.sock 컨테이너 메트릭 |

## 운영 검증된 제약 (함부로 단순화 금지 — 이유 이해 먼저)

- **telegraf**: `privileged: true` + `security_opt: [label:disable]` + `group_add: ["980"]`. 이유: telegraf 프로세스가 uid 999로 떨어지는데 docker.sock은 root:docker(GID 980) 소유라 접근 불가 → docker 그룹(980)에 넣어 socket group rw로 접근. **GID 980은 운영 호스트의 docker 그룹 GID**. cAdvisor가 Docker 29+RHEL9와 비호환이라 telegraf로 대체된 것. 이 조합을 임의로 제거하면 컨테이너 메트릭이 끊긴다.
- **db.sock는 rw 마운트** 필요(ro면 일부 환경에서 connect 거부).
- **backend mem_limit 4g / `-Xmx3g`**: 컨테이너 한계보다 힙을 작게 둔 의도적 마진.

## nginx (`nginx/default.conf`)

- SPA를 80/443에 서빙, HTTP→HTTPS 리다이렉트, `/etc/nginx/ssl`의 자체서명 인증서 사용.
- **`location /api/` → `http://tms_backend/api/` 프록시** (upstream 은 `ops/bluegreen/upstream.conf`, 배포 스크립트가 지금 색을 적는다. 240:8080 도 nginx 가 받아 넘긴다). HTTP/2 의도적 비활성, gzip on, `client_max_body_size 100m`, 프록시 타임아웃 300s(대용량 import 응답 대비).
- **프록시 경로/포트를 바꾸면 프론트 `config/apiBaseUrl.ts`의 same-origin 추론과 어긋날 수 있다** — 경계면 확인 필수.

## SSL

자체서명 인증서는 `deploy.yml`이 배포 시 자동 생성(openssl, 10년, 호스트 IP를 SAN에 자동 감지). 키는 호스트 `./ssl`에만 보관, git/이미지에 미포함(.gitignore).

## Dockerfile

- backend: 멀티스테이지 `eclipse-temurin:21-jdk-alpine`(gradle `bootJar -x test`) → `21-jre-alpine` + curl, `ENTRYPOINT java $JAVA_OPTS -jar app.jar`. **테스트는 빌드에서 스킵된다**(`-x test`).
- frontend: `node:22-alpine`(`npm ci && npm run build`) → `dist` 스테이지(scratch). 배포 스크립트가 `docker build --target dist --output type=local` 로 꺼내 `ops/bluegreen/web` 에 넣고, 계속 떠 있는 nginx 가 서빙한다.

## 환경변수 / .env

compose의 `${...}`는 `.env`(운영, 비공개)와 `.env.example`(템플릿)이 짝. 주요: `DB_*`, `JWT_SECRET`, `JWT_EXPIRATION_HOURS`, `BOOTSTRAP_ADMIN_*`, `GRAFANA_ADMIN_*`. **새 변수 추가 시 `.env.example`도 반드시 갱신**(운영자가 채울 수 있도록).

## CI/CD (`.github/workflows/deploy.yml` — "서버 자동 배포")

- 트리거: `main` push, self-hosted runner(운영 박스).
- 단계: 환경 진단 → **force-sync**(`git reset --hard origin/main` + `git clean -fd backend/ frontend-web/`) → SSL 보장 → 베이스 이미지 pre-pull(재시도) → **`ops/deploy-bluegreen.sh`**(블루그린, 실패 시 옛 색 유지·되돌림) → 실패 시 `compose ps` + 로그 덤프.
- **CI에 테스트/린트/마이그레이션 게이트가 없다.** 테스트는 Docker 빌드에서 스킵, Flyway는 기동 시 자동 적용. → 검증은 qa-verifier가 푸시 전에 책임진다.

## 작성 원칙

- 변경 후 `docker compose config`로 문법 검증.
- 운영 검증된 조합을 바꿔야 하면 변경 전후를 명시하고 되돌리기 쉬운 형태로.
- 포트/프록시/헬스체크/환경변수 변경은 backend/frontend 경계에 통지.
