---
name: tis-backend
description: TIS 백엔드(Spring Boot 4 / Java 21 / JPA / Spring Security) 작업 컨벤션. 엔티티·서비스·컨트롤러·DTO·리포지토리·보안 규칙을 작성/수정할 때 반드시 사용. tera.inventorysystemv2 패키지 구조, AbstractCrud 스캐폴드, DTO 패턴, JWT/인가 규칙, 예외 처리, 업로드 검증을 다룬다. 백엔드 코드를 추가·수정·리뷰하거나 "엔티티/컨트롤러/서비스/DTO/마이그레이션 추가" 요청 시 사용할 것.
---

# tis-backend — TIS 백엔드 작업 컨벤션

루트 패키지: `tera.inventorysystemv2`. Spring Boot **4.0.4**, Java **21**, JPA + MariaDB, Flyway, Spring Security + JWT.

## 패키지 구조

```
backend/src/main/java/tera/inventorysystemv2/
├── config/      SecurityConfig, OpenApiConfig, AppUserBootstrapConfig, AnthropicConfig
├── controller/  REST 컨트롤러 (도메인별)
├── domain/      JPA 엔티티 + enum
├── dto/         요청/응답 DTO (55개) — 프론트 types/inventory.ts 와 거울
├── repository/  Spring Data JPA 리포지토리
├── security/    JwtAuthenticationFilter, JwtService, AppUserDetailsService, UserPermissionPolicy
├── service/     비즈니스 로직
├── exception/   GlobalExceptionHandler, ApiError, ResourceNotFoundException
└── util/        ImageMagicByteValidator, PdfMagicByteValidator
```

## 도메인 지도 (작업 영역)

| 영역 | 컨트롤러 | 비고 |
|------|----------|------|
| 인증 | `AuthController` `/api/auth` | JWT 발급 |
| 사용자 | `AppUserController` `/api/users` | ADMIN 게이트 |
| 마스터 | Customer/Site/SiteContact/Part/PartCategoryDef Controller | AbstractCrud 스캐폴드 |
| 제품(최대) | `ProductController` `/api/products`, `ProductQueryController`, `ProductSpecTemplateController` | CRUD·PDF·리비전·취소·검색·BOM, import 파이프라인(PDF/TXT/OCR/POI) |
| A/S | `AsController` `/api/as-requests` | 첨부 이미지, `as-images` 볼륨 |
| 엔터프라이즈 | `EnterpriseAssetController`, `EnterpriseAsController` | Excel import/preview |
| 대시보드 | `DashboardController` `/api/dashboard` | 집계 |
| 관리자 | `AdminMigrationController` `/api/admin/migrate` | ADMIN, 데이터 마이그레이션 |

## 핵심 컨벤션

### CRUD 스캐폴드
단순 마스터 CRUD는 `AbstractCrudController` + `service/AbstractSimpleCrudService` + `service/CrudFacade`를 재사용한다. 새 마스터 엔티티를 추가할 때 이 패턴을 따르면 보일러플레이트를 줄이고 기존 코드와 일관된다. 먼저 기존 `CustomerController`/`CustomerService`를 읽고 같은 모양으로 작성하라.

### DTO 패턴 (경계면 — 가장 중요)
- 요청/응답은 항상 DTO로 주고받는다. 엔티티를 직접 노출하지 않는다.
- 페이지네이션은 `dto/PageResponse<T>`를 쓴다(프론트 `PageResponse<T>`와 거울).
- **DTO를 추가/변경하면 프론트 `frontend-web/src/types/inventory.ts`가 손으로 미러링되어 있다.** 컴파일러가 잡아주지 않으므로, 변경한 DTO의 필드 시그니처를 산출물에 명시해 frontend-engineer/qa-verifier가 동기화하게 하라. 이것이 TIS 최대의 조용한 버그 원천이다.

### 보안 / 인가 (`config/SecurityConfig`)
- Stateless JWT, CSRF 비활성, BCrypt. `JwtAuthenticationFilter`가 매 요청 토큰을 검증하고 Caffeine 60초 캐시로 DB 조회를 줄인다.
- 역할: `ADMIN`, `ENGINEER`(`domain/UserRole`). 추가로 `UserPermissionPolicy`의 직급 화이트리스트(실장/상무/부장/차장; ADMIN은 항상 통과).
- 기본 인가 규칙(변경 시 신중히):
  - Public: `/api/auth/login`, swagger, `/actuator/health*`, `/actuator/info`, `/actuator/prometheus`
  - `/api/users/**`, `/api/admin/**`: `ADMIN` (사용자 GET은 인증만)
  - 마스터/자산/AS의 `DELETE`: `ADMIN` 전용
  - parts/part-categories/enterprise import의 `POST/PUT`: `ADMIN`+`ENGINEER`
  - 그 외: 인증 필요
- CORS: localhost + RFC1918 사설 대역만 허용(172.16–172.31 명시 패턴 포함).
- **인가 경로를 바꾸면 프론트 탭 게이팅(`config/tabs.ts`)과 거울이 되어야 한다.** 한쪽만 바꾸면 권한 버그가 생긴다.

### 예외 처리
- 컨트롤러에서 try/catch 남발 대신 `GlobalExceptionHandler`에 위임. 없는 리소스는 `ResourceNotFoundException`을 던진다(→ 404 + `ApiError`).

### 업로드 검증
- 이미지/PDF 업로드는 확장자가 아니라 매직 바이트로 검증한다: `util/ImageMagicByteValidator`, `util/PdfMagicByteValidator`.

### 영속성 프로파일
- dev(`application.yaml`): `ddl-auto: update`.
- **prod(`application-prod.yaml`): `ddl-auto: validate`** — 스키마는 Flyway가 소유한다. 엔티티를 바꾸면 반드시 마이그레이션을 함께 추가해야 prod 부팅이 깨지지 않는다.

## 엔티티 변경 시 필수 절차

1. 엔티티(`domain/`) 수정
2. **Flyway 마이그레이션 추가** — `tis-flyway-migration` 스킬을 읽고 새 `V###` 작성
3. 필요한 DTO(`dto/`) 추가/수정 → **변경 필드 시그니처 보고**
4. 서비스/컨트롤러 반영
5. qa-verifier에 빌드 검증 요청(엔티티/마이그레이션 변경은 반드시)

## 작성 원칙

- 추측 금지: 항상 같은 도메인의 기존 컨트롤러/서비스를 먼저 읽고 그 idiom·네이밍·주석 밀도에 맞춘다.
- Lombok 사용 코드베이스다(`@Getter` 등). 기존 스타일을 따른다.
- OCR/POI/PDFBox import는 제품 서브시스템에 집중되어 있다(`ProductPdfImportService` 등). 무거운 변경 전 기존 파이프라인을 읽어라.
