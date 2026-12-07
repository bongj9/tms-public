<div align="center">

# 🖥️ TIS — Teratec 사내 통합 ERP

**서버 제조·납품·A/S·자산 운영을 하나의 흐름으로 묶은 사내 ERP**

흩어진 전화·메신저·엑셀 소통을 시스템 한 곳으로 모아
처리 시간을 **약 60% 단축**했습니다.

<br/>

![Java](https://img.shields.io/badge/Java-21-orange?logo=openjdk&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-4.0-6DB33F?logo=springboot&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-Flyway-003545?logo=mariadb&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-6_services-2496ED?logo=docker&logoColor=white)

</div>

---

## 📌 한눈에 보기

| | |
|---|---|
| **무엇** | 서버 제조사의 제품 등록 → 납품 → 기술지원 → 자산 운영을 통합한 풀스택 사내 ERP |
| **왜** | 진행 상황과 이력이 사람 머릿속과 개인 엑셀에 흩어져, 확인하는 데 시간을 쓰던 문제 |
| **어떻게** | 모든 상태를 한 시스템에 모으고, 각자 화면에서 직접 확인. 상태가 바뀌면 자동 알림 |
| **성과** | 같은 업무의 처리 시간 **약 60% 단축** |
| **규모** | 약 8개월 / 커밋 615개 / 컨트롤러 24·엔티티 33·DB 마이그레이션 83개(V086) / 프론트 기능 모듈 14개 |
| **역할** | 기획·백엔드·프론트엔드·인프라·배포 **단독 풀스택 개발** |

---

## 🎯 1. 문제와 해결

도입 전에는 같은 질문이 매일 반복됐습니다.

- 영업이 "그 서버 어디까지 갔어요?" 를 생산팀에 전화로 물었습니다.
- 진행 상황과 A/S 이력이 각자의 엑셀에 따로 있었습니다.
- 정보를 가진 사람이 자리를 비우면 업무가 멈췄습니다.

그래서 **"사람 대신 시스템이 답한다"** 를 원칙으로 세웠습니다.

| 원칙 | 구현 |
|------|------|
| **한 번만 입력** | 서버를 한 번 등록하면 납품·기술지원·대시보드가 같은 데이터를 씁니다 |
| **직접 확인** | 역할별 대시보드와 "내 업무" 탭에서 묻지 않고 확인합니다 |
| **자동 전파** | 상태가 바뀌면 담당자에게 알림이 가고, 열어 둔 화면에 바로 반영됩니다 |

| 업무 | 도입 전 | 도입 후 |
|------|---------|---------|
| 진행 상황 확인 | 전화·메신저로 질문 | 대시보드·내 업무 탭에서 즉시 확인 |
| 납품 이력 추적 | 개인 엑셀 수기 검색 | 기간·이름·시리얼로 조회 |
| A/S 이력 | 파일이 흩어져 누락 | 케이스 단위로 누적 |
| 담당자 간 소통 | 같은 질문 반복 | 상태 변경 시 자동 알림 |

---

## 🏗️ 2. 시스템 구조

```mermaid
flowchart TB
    U["사용자 (브라우저)"] -->|HTTPS| N
    subgraph BOX["운영 서버 (docker compose)"]
        N["nginx (frontend)<br/>정적 SPA · /api 프록시 · 자체서명 SSL"]
        B["backend blue·green (Spring Boot 4 · Java 21)<br/>JWT · REST · SSE · JPA · Flyway"]
        D[("MariaDB")]
        N -->|/api| B -->|JDBC| D
        P["Prometheus · Grafana · Telegraf"] -.-> B
    end
    K["외부 서버 Uptime-Kuma<br/>생존 감시 + 메일 알림"] -.->|바깥에서 확인| N
```

```
InventorySystemV2/
├── backend/         Spring Boot 4 · Java 21 · JPA · Flyway · Security(JWT)
├── frontend-web/    React 19 · Vite · TypeScript (fetch 기반)
├── nginx/           /api 프록시 · 실시간 스트림 · SSL 설정
├── monitoring/      Prometheus · Grafana · Telegraf 설정
├── ops/             블루그린 배포 스크립트 · 운영 DB → 로컬 동기화
├── npu/             AI 도우미(TAI)가 부르는 LLM 서버 설정 (별도 서버용)
├── docs/            README 그림 · 화면 캡처
└── docker-compose.yml
```

### 데이터 모델

업무 테이블 37개의 중심은 **`product`** 입니다.
서버 1대가 product 1행이고, 나머지는 여기에 매달립니다.

```mermaid
erDiagram
    customer ||--o{ site : ""
    customer ||--o{ product : "고객사"
    site     ||--o{ product : "설치 사이트"
    product  ||--o{ product_part : "부품 구성"
    product  ||--o{ as_request : "기술지원"
    product  ||--o{ issue_request : "이슈"
    app_user ||--o{ product : "조립·QC·납품 담당"
    app_user ||--o{ notification : "알림"
    app_user ||--o{ activity_log : "활동 기록"
    enterprise_support_ticket ||--o{ as_request : "케이스로 묶음"
    enterprise_support_ticket ||--o{ enterprise_as_request : "케이스로 묶음"
```

| 구조 | 그래서 이렇게 동작합니다 |
|------|----------------------|
| `product.status` 와 QC·조립 기록이 별도 컬럼 | 상태와 작업 기록이 따로 흐릅니다. 상태가 먼저 지나가도 QC 기록은 남습니다 |
| 삭제는 `status=CANCELED` | 행이 남는 삭제입니다. 이력이 끊기지 않습니다 |
| 케이스 테이블 하나가 Teratec·TeraEnt 지원 건을 묶음 | 케이스 번호 `#N` 을 두 쪽이 한 흐름으로 씁니다. 케이스 상태는 묶인 지원 건에서 계산합니다 |
| 자산 수정은 새 리비전 행 추가 | 덮어쓰지 않아 변경 전 모습이 남습니다 |

---

## 🖼️ 3. 화면

> 운영 화면을 찍었습니다. 고객사·제품·담당자 이름과 증상 내용은 가렸습니다.

#### 대시보드

![대시보드](docs/screenshots/dashboard-summary.png)

- 위 타일 4개는 이번 달 출고 달성률, 전년 동월 달성률, 기술지원 접수 건수, BMT 미회수 대수입니다.
- 월별 출고량은 올해(주황)와 작년(회색)을 나란히 그립니다.
- 아래는 최근 3달 거래량 상위 업체와 최근 납품 이력입니다.

#### 서버 등록

![서버 등록](docs/screenshots/server-registration.png)

- 고객사·생산일처럼 공통인 값은 위에서 한 번만 넣고, 아래에서 사양 폼을 필요한 만큼 추가합니다.
- 고객사는 한 글자만 쳐도 자동완성이 뜹니다. 목록에서 고르면 "매칭" 배지가 붙습니다.
- 오른쪽 체크리스트가 "입력 N개 남음"과 남은 할 일을 보여 줍니다. 줄을 누르면 그 입력칸으로 이동합니다.
- 부품 검색은 치는 즉시 결과가 나옵니다. ↓ 로 고르고 Enter 로 담습니다.

#### 납품 관리

![납품 관리 검색](docs/screenshots/delivery-search.png)

- 검색창 하나로 업체·사이트·제품·라벨을 찾습니다. 종류는 배지 색으로 구분합니다.
- 한 줄에서 색은 상태 하나에만 씁니다. 속성 태그와 담당자는 색 없이 둡니다.
- 행을 눌러 상세 창을 열면 단계 줄과 다음 할 일이 맨 위에 나옵니다.

#### 기술지원 이력

![기술지원 이력](docs/screenshots/as-list.png)

- 목록은 케이스별과 건별 두 가지로 봅니다.
- 여러 번 오간 지원은 케이스 `#N` 하나로 묶습니다. 접수할 때 같은 제품이나 같은 고객사의 진행중 케이스를 보여 주고, "이어서 접수"로 붙입니다.
- 담당자 이관은 내 업무 탭에서 합니다.

모바일(폭 768px 이하)에서는 전용 화면이 뜹니다.
내 일정·납품·기술지원·이슈를 조회하고, 납품완료 처리와 사진 첨부를 현장에서 합니다.

---

## 🔄 4. 업무 흐름

서버 1대가 등록부터 납품, 기술지원까지 흘러가는 과정입니다.
등록에서 한 번 넣은 데이터를 뒤 단계가 모두 다시 씁니다.

![TMS 업무 흐름](docs/tms-business-flow.svg)

```mermaid
stateDiagram-v2
    direction LR
    [*] --> PENDING : 등록
    PENDING --> DELIVERY_PENDING : QC완료 체크
    DELIVERY_PENDING --> IN_DELIVERY : 납품담당 배정
    IN_DELIVERY --> DELIVERED : 납품완료 (담당자 본인만)
    PENDING : QC대기
    DELIVERY_PENDING : 배정대기
    IN_DELIVERY : 납품중
    DELIVERED : 납품완료
```

- 담당자를 먼저 지정해 두면 QC 완료 즉시 납품중으로 넘어갑니다.
- QC·조립 담당자가 늘 같은 고객사는 등록할 때 두 칸을 자동으로 채웁니다.
- 달력과 주간 보드는 같은 데이터를 생산일 기준으로 보여 줍니다.

---

## ⚙️ 5. 어떻게 만들었나

**백엔드** — Spring Boot 4 · Java 21 · JPA · Flyway · Spring Security(JWT) · MariaDB

- 로그인하면 JWT 를 발급하고, 역할 4종(`ADMIN`·`SALES`·`ENGINEER`·`PRODUCTION`)으로 기능을 나눕니다.
- 스키마는 Flyway `V###` 파일로만 바꿉니다. 운영은 `validate` 모드라 엔티티와 스키마가 어긋나면 부팅이 막힙니다.
- 컨트롤러는 엔티티가 아니라 DTO 를 주고받습니다.
- 알림과 달력은 SSE 로 "바뀌었다"는 신호만 보냅니다. 화면이 신호를 받으면 다시 조회합니다.
- API 문서는 Swagger UI(`/swagger-ui`)로 자동 생성합니다.

**프론트엔드** — React 19 · Vite 7 · TypeScript 5

- 라우터와 상태관리 라이브러리 없이 `fetch` 와 탭 전환으로 구성했습니다.
- `types/inventory.ts` 가 백엔드 DTO 를 손으로 미러링합니다. 푸시 전에 둘을 대조합니다.
- 에러 문구는 `services/liveInventoryApi.ts` 한 곳에서 한글 안내로 바꿉니다.

<details>
<summary><b>API 컨트롤러 24개</b></summary>

| 컨트롤러 | 책임 |
|----------|------|
| `AuthController` · `AppUserController` | 로그인·JWT 발급, 계정·역할 관리 |
| `ProductController` · `ProductQueryController` | 서버 등록·수정·삭제, 조회 |
| `ProductSpecTemplateController` | 표준 구성 템플릿 |
| `PartController` · `PartCategoryDefController` | 부품·분류 |
| `CustomerController` · `CustomerContactController` | 고객사·담당자 |
| `SiteController` · `SiteContactController` | 사이트·담당자 |
| `AsController` | 기술지원 접수·이력·첨부 |
| `SupportTicketController` · `EnterpriseSupportTicketController` | 케이스 `#N` 조회·수정, 진행중 케이스 추천 |
| `IssueController` | 이슈 등록·추적 |
| `EnterpriseAssetController` · `EnterpriseAsController` | 엔터프라이즈 자산·기술지원 |
| `DashboardController` | 출고량·상위 고객사 집계, 달력 실시간 스트림 |
| `CalendarMemoController` · `TimeTreeController` | 달력 메모, 타임트리 일정을 접수 후보로 가져오기 |
| `NotificationController` | 알림 조회·읽음 처리, 실시간 스트림 |
| `LoginLogController` · `ActivityLogController` | 로그인 이력, 활동 기록 |
| `AdminMigrationController` | 관리자용 데이터 이관 |

</details>

<details>
<summary><b>화면(탭) 목록</b></summary>

| 구분 | 탭 |
|------|-----|
| 업무 | 대시보드 · 내 업무 · 서버 등록 · 납품 관리 · 기술지원 이력 · 이슈 관리 · 대여 장비 회수 (BMT) |
| 기준 정보 | 고객사·사이트 · 표준 구성 템플릿 · 부품 관리 · 부품 분류 설정 |
| 시스템 | 사용자 관리 · 로그인 이력 · 활동 기록 |
| TeraEnt | 대시보드 · 서버 등록 · 서버 조회 · 기술지원 이력 |

</details>

---

## 🧠 6. 기술적 결정

<details>
<summary><b>① 운영 스키마를 안전하게 바꾸기 — Flyway append-only</b></summary>

운영 DB 는 엔티티와 스키마가 어긋나면 부팅조차 되지 않습니다.
이것을 안전장치로 삼아, 스키마 변경은 새 마이그레이션 파일로만 쌓습니다.
약 6개월간 83개를 누적했고, 기존 파일은 고치지 않습니다.

</details>

<details>
<summary><b>② 백엔드와 프론트가 조용히 어긋나는 문제 — DTO ↔ 타입 대조</b></summary>

DTO 와 프론트 타입이 어긋나면 컴파일은 통과하는데 화면에서 값이 빕니다.
DTO 를 바꿀 때마다 프론트 타입을 맞추고, 푸시 전에 둘을 대조합니다.

</details>

<details>
<summary><b>③ 삭제해도 추적할 수 있어야 한다 — 행이 남는 삭제</b></summary>

제품과 기술지원은 지우지 않고 `status=CANCELED` 로 바꿉니다.
삭제한 뒤에도 이력을 찾을 수 있습니다.

</details>

<details>
<summary><b>④ 서버가 죽으면 감시자도 같이 죽는 문제 — 감시자를 밖으로</b></summary>

처음에는 Uptime Kuma 를 운영 서버 안에 같이 띄웠습니다.
서버가 죽는 순간 감시자도 죽어서 알림이 가지 않았습니다.
그래서 사내 OKD 클러스터로 옮겼습니다.

</details>

<details>
<summary><b>⑤ 실시간 알림이 HTTPS 에서만 안 오던 문제 — nginx 버퍼링</b></summary>

운영에서 알림 신호가 오지 않았습니다.
화면이 60초마다 따로 조회하고 있어서 드러나지 않던 문제입니다.

- 원인: 알림 스트림이 nginx 의 일반 `/api/` 블록을 탔습니다. nginx 가 작은 조각을 TLS 버퍼(16KB)에 모았다가 보내는데, 알림 스트림은 한 시간에 약 2.6KB 라 버퍼를 채우지 못했습니다.
- 로컬은 평문 HTTP 라 바로 나가서 보이지 않았습니다.
- 해결: 스트림용 블록을 `location ~ ^/api/.+/stream$` 로 넓혔습니다. 새 스트림도 경로가 `/stream` 으로 끝나면 nginx 를 고칠 필요가 없습니다.
- 결과(로컬 HTTPS 측정): 헤더 도착이 150초에서 0.001초로 줄었습니다.

</details>

---

## 🚀 7. 배포

`main` 에 머지하면 운영 서버가 스스로 배포합니다.
운영 서버의 self-hosted runner 가 `.github/workflows/deploy.yml` 을 실행합니다.

![TMS 배포 파이프라인](docs/tms-deploy-pipeline.svg)

1. **코드 동기화** — `fetch` + `reset --hard` 로 맞춥니다. 서버에서 고친 파일 때문에 배포가 막히지 않습니다.
2. **SSL 인증서 확인** — 없거나, 인증서에 지금 접속 주소가 없으면 다시 발급합니다.
3. **베이스 이미지 받기** — 네트워크가 흔들려도 되도록 3회 재시도합니다.
4. **DB 마이그레이션** — 백엔드가 뜨면서 Flyway 가 새 파일을 적용합니다.
5. **블루그린 교체** — 쉬던 색으로 새 버전을 띄우고, 정상이면 nginx 를 그쪽으로 돌립니다. 새 버전이 180초 안에 준비되지 않으면 옛 버전이 계속 받고 배포만 실패합니다.
6. **실패하면 로그 출력** — GitHub Actions 화면에서 바로 원인을 봅니다.
7. **옛 이미지·빌드 캐시 정리** — 배포가 성공한 뒤에만 지웁니다. 볼륨은 건드리지 않습니다.

**테스트는 이미지 빌드 안에 있습니다.**
백엔드는 `./gradlew test bootJar`, 프론트는 `tsc --noEmit && vite build` 입니다.
테스트나 타입이 깨지면 이미지가 만들어지지 않고, 운영에는 이전 버전이 그대로 남습니다.
다만 PR 단계에서 자동으로 돌지는 않아서, 푸시 전 검증은 작성자가 합니다.

**로컬 검증은 실제 데이터로 합니다.**
매일 17:10 에 운영 DB 를 로컬로 내려받습니다(`ops/db-sync/`).
테이블을 잠그지 않고 뜨며, 덤프가 비어 있으면 복원하지 않습니다.
데이터는 사내망 안에서만 오갑니다.

---

## 🔔 8. 모니터링

운영 서버가 멈추면 1분 안에 감지되어 담당자 메일로 알림이 갑니다.

![Uptime Kuma 대시보드](docs/screenshots/uptime-kuma.png)

- Uptime Kuma 가 백엔드·프론트·진입 주소 등 5개 대상을 60초마다 확인합니다.
- 장애와 복구 때 메일을 보냅니다.
- 인증서 만료 21일·14일·7일 전에 미리 알립니다.
- 감시자는 운영 서버 밖(사내 OKD)에 있습니다. 서버가 통째로 꺼져도 알림은 나갑니다.
- 운영 서버 안의 Prometheus·Grafana·Telegraf 는 살아 있을 때의 속도와 자원을 봅니다.

---

## 📐 9. 개발 규약

- **엔티티 변경** → 새 Flyway `V###__*.sql`. 기존 파일은 고치지 않습니다.
- **DTO 변경** → 프론트 `types/inventory.ts` 를 맞추고 대조합니다.
- **푸시 전 검증** → `./gradlew test` · `npm run build`. 큰 변경은 `docker compose build`.
- **커밋 메시지** → 한글로 자세하게.

---

## 🛠️ 10. 기술 스택

| 영역 | 사용 기술 |
|------|-----------|
| **Backend** | Spring Boot 4 · Java 21 · Spring Data JPA · Flyway · Spring Security(JWT) · SSE · MariaDB · Caffeine · springdoc-openapi · Apache POI · PDFBox · Tess4J(OCR) |
| **Frontend** | React 19 · Vite 7 · TypeScript 5 · fetch 기반 |
| **Infra** | Docker Compose · nginx(/api 프록시 + 자체서명 SSL) · self-hosted runner CI · 블루그린 배포 |
| **Observability** | Prometheus · Grafana · Telegraf · Uptime-Kuma |
