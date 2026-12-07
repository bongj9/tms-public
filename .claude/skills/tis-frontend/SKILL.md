---
name: tis-frontend
description: TIS 프론트엔드(React 19 / Vite / TypeScript) 작업 컨벤션. fetch 기반 API 레이어, apiBaseUrl 첫-인자 패턴, types/inventory.ts 미러링, 탭 기반 화면 구조, 인가 게이팅을 다룬다. frontend-web/ 의 화면·컴포넌트·API·타입을 추가/수정하거나 "화면 추가", "API 연동", "타입 추가", "feature 작업" 요청 시 반드시 사용할 것.
---

# tis-frontend — TIS 프론트엔드 작업 컨벤션

`frontend-web/`. React **19** · Vite **7** · TypeScript **5.9**. **라우터·Redux·React Query 없음** — `App.tsx`의 로컬 state + 탭 전환. 의존성이 의도적으로 최소(react/react-dom + 빌드 도구).

## 폴더 구조

```
frontend-web/src/
├── features/    feature 화면 (탭 단위)
├── components/  공유 UI
├── api.ts       도메인 API 함수 대부분 (~680줄)
├── api/         productQueryApi.ts (제품 검색 read model)
├── services/    liveInventoryApi.ts (HTTP 코어), inventoryRepository.ts
├── hooks/       커스텀 훅
├── types/       inventory.ts (823줄, 69 타입) — 백엔드 DTO 거울 ★
├── config/      apiBaseUrl.ts, tabs.ts, componentConfigs.ts
├── utils/  data/ assets/
├── App.tsx  main.tsx
```

## API 레이어 — fetch 기반 (axios 아님)

핵심 HTTP 클라이언트는 `services/liveInventoryApi.ts` — 네이티브 `fetch` 위에 구축:
- 헬퍼: `getJson / postJson / postFormData / putJson / patchJson / deleteJson`
- 토큰: `setAuthToken / getAuthToken`, localStorage 키 `inventory_auth_token`, `Authorization: Bearer`
- `normalizeApiBaseUrl`, `fetchInventoryBundlePayloads`

**규칙: 모든 도메인 API 함수는 `apiBaseUrl`을 첫 번째 인자로 받는다.** 새 API 함수도 이 시그니처를 따른다:
```ts
export async function createFoo(apiBaseUrl: string, payload: FooCreateRequest): Promise<FooDto> {
  return postJson(apiBaseUrl, '/api/foos', payload);
}
```
base URL 결정은 `config/apiBaseUrl.ts`의 `resolveDefaultApiBaseUrl()`이 담당: `VITE_API_BASE_URL` 우선 → 없으면 `window.location` 추론(localhost 비-8080 → `:8080`, 운영 same-origin → nginx `/api` 프록시 경유). 이 로직을 임의로 바꾸지 말 것.

## 타입 미러링 (경계면 ★ 가장 중요)

`types/inventory.ts`는 백엔드 `dto/*.java`를 **손으로 미러링**한 파일이다. 자동 생성기가 없어 컴파일러가 불일치를 잡지 못한다.

- 백엔드 DTO가 추가/변경되면(backend-engineer 통지 또는 qa-verifier 지적) 여기를 **필드 단위로** 맞춘다.
- 정확히 미러링할 것: 필드명, 옵셔널(`?`) 여부, 중첩 객체, enum 리터럴 유니온, 페이지네이션 `PageResponse<T>`.
- 이름 컨벤션은 양쪽이 정렬되어 있다: `ProductDto`, `CustomerDto`, `EnterpriseAssetDto`, `AsRequestCreateRequest`, `ProductGroupRow`, `DashboardSummaryDto` 등.
- **`any`로 우회하지 말 것.** 빌드 게이트가 `tsc --noEmit`뿐이라, 타입을 정확히 맞추는 것이 유일한 안전망이다.

## 화면(feature) 구조

탭 단위로 `features/*`에 둔다. 주요 화면:
- `dashboard/DashboardView`, `auth/LoginScreen`
- `deliveries/`(DeliveriesView + 상세/그룹/리비전 모달)
- `server-registration/`(ServerRegistrationView, ServerSpecEditor)
- `as-management/`, `bmt-management/BmtManagementView`
- `enterprise/`(EnterpriseAssetsView, EnterpriseDashboardView, EnterpriseAsManagementView)
- `registries/`(Part/PartCategory/Customer/SpecTemplate/UserRegistryView)
- `sites/SiteContactManagerModal`

탭 구성은 `config/tabs.ts`(ERP/enterprise 탭 세트). 서버 부품 카테고리(platform/cpu/ram/ssd/hdd/raid/nic/gbic/mcp/riser/cable/psu/gpu/npu/odd/sw/other)는 `config/componentConfigs.ts`.

## 인가 게이팅 (백엔드와 거울)

- `user_registry` 탭은 **ADMIN 전용** — 백엔드 `SecurityConfig`의 `/api/users/**` = ADMIN 규칙과 거울이어야 한다.
- 새 관리자 기능을 추가하면 백엔드 인가 규칙과 프론트 탭 게이팅을 **양쪽 모두** 맞춘다. 한쪽만 바꾸면 권한 버그.

## 작성 원칙

- 추측 금지: 같은 성격의 기존 feature/컴포넌트를 먼저 읽고 그 패턴(상태 관리 방식, 모달 구조, API 호출 흐름)을 따른다.
- 빌드: `npm run build`(= `tsc --noEmit && vite build`). 테스트 프레임워크 없음 — 타입 정합성이 곧 검증.
- mock 폴백(`data/mockInventory`)이 존재한다. 실제 API 연동 시 mock에 의존하지 않도록 주의.
