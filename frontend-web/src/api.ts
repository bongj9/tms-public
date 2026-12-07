import type {
  ActivityLogDto,
  AppUserDto,
  AsRequestAttachmentDto,
  AsRequestCreateRequest,
  AsRequestDto,
  AsRequestModificationLogDto,
  AsRequestUpdateRequest,
  ComponentCategory,
  CustomerContactDto,
  BroadcastRefDto,
  CalendarMemoDto,
  CustomerDto,
  CustomerSummaryDto,
  DashboardSummaryDto,
  EngineerDashboardSummary,
  HardwareSerialsRequest,
  EnterpriseAssetDto,
  EnterpriseAssetImportPreviewResponse,
  EnterpriseAssetRevisionLogDto,
  EnterpriseAsRequestAttachmentDto,
  EnterpriseAsRequestCreateRequest,
  EnterpriseAsRequestDto,
  EnterpriseAsRequestModificationLogDto,
  EnterpriseAsRequestUpdateRequest,
  EnterpriseSupportTicketCreateRequest,
  EnterpriseSupportTicketDto,
  EnterpriseSupportTicketStatus,
  EnterpriseSupportTicketSummaryDto,
  SupportTicketDto,
  SupportTicketSummaryDto,
  SupportTicketUpdateRequest,
  AttachmentPreviewDto,
  EnterpriseAssetFieldValuesDto,
  EnterpriseDashboardSummaryDto,
  EnterpriseImportSheetDto,
  InventoryBundle,
  IssueRequestAttachmentDto,
  IssueRequestCreateRequest,
  IssueRequestDto,
  IssueRequestModificationLogDto,
  IssueRequestUpdateRequest,
  LoginLogDto,
  LoginUserSummary,
  LoginResponseDto,
  NotificationDto,
  PageResponse,
  PartDto,
  ProductGroupAdditionalAssigneesRequest,
  ProductDeliveryScheduledDateBatchRequest,
  ProductDeliveryScheduledDateBatchResponse,
  ProductGroupAssembleUserRequest,
  ProductDto,
  ProductRevisionCreateRequest,
  ProductSpecTemplateDto,
  ProductSpecTemplateUpsertRequest,
  ProductTxtImportPreviewDto,
  ProductLabelPreviewDto,
  QcPendingGroup,
  SiteContactDto,
  SiteDeliveryCount,
  SiteDto,
  TimeTreeScheduleDto,
  WeeklyBoardGroup,
} from './types/inventory';
import {
  deleteJson,
  deleteJsonReturning,
  requestResponse,
  getJson,
  normalizeApiBaseUrl,
  patchJson,
  postJson,
  postFormData,
  setAuthToken,
  putJson,
} from './services/liveInventoryApi';

export type ComponentPayload = Record<string, string | number | null>;

// ─── Part Categories (부품 카테고리 마스터) ───────────────────────────────────

export type PartCategoryPayload = {
  code: string;
  label: string;
  displayOrder: number;
  colorToken: string | null;
  cableSubtype: boolean;
};

export async function createPartCategory(apiBaseUrl: string, payload: PartCategoryPayload) {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/part-categories`, payload);
}

export async function updatePartCategory(
  apiBaseUrl: string,
  id: number,
  payload: PartCategoryPayload,
) {
  return putJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/part-categories/${id}`, payload);
}

export async function deletePartCategory(apiBaseUrl: string, id: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/part-categories/${id}`);
}

export async function restorePartCategory(apiBaseUrl: string, id: number) {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/part-categories/${id}/restore`, {});
}

// 카드 드래그-드롭 결과를 백엔드에 일괄 반영. 배열 순서대로 display_order=0,1,2,...
export async function reorderPartCategories(apiBaseUrl: string, orderedIds: number[]) {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/part-categories/reorder`, { orderedIds });
}

// V019 이후 카테고리는 자유 문자열 (마스터 part_category.code) — ComponentCategory union 외
// 동적 추가된 카테고리도 그대로 통과.
export async function createComponentRecord(
  apiBaseUrl: string,
  category: ComponentCategory | string,
  payload: ComponentPayload,
) {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/parts`, {
    ...payload,
    category,
  });
}

// 부품 마스터 수정 — PartController(AbstractCrudController) 의 PUT /{id} 와 매핑.
export async function updateComponentRecord(
  apiBaseUrl: string,
  partId: number,
  category: ComponentCategory | string,
  payload: ComponentPayload,
) {
  return putJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/parts/${partId}`, {
    ...payload,
    category,
  });
}

export async function loginInventoryUser(apiBaseUrl: string, loginId: string, password: string) {
  const response = await postJson<LoginResponseDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/auth/login`, {
    loginId,
    password,
  });
  setAuthToken(response.token);
  return response;
}

export async function fetchCurrentUser(apiBaseUrl: string) {
  return getJson<AppUserDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/auth/me`);
}

export function logoutInventoryUser() {
  setAuthToken(null);
}

// 본인 비밀번호 변경. 현재 비밀번호가 틀리면 백엔드가 400(한글 메시지)을 던진다 → 호출부 catch 에서 표시.
export async function changeMyPassword(
  apiBaseUrl: string,
  currentPassword: string,
  newPassword: string,
) {
  return patchJson<void>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/auth/password`, {
    currentPassword,
    newPassword,
  });
}

export async function createAppUser(apiBaseUrl: string, payload: AppUserDto) {
  return postJson<AppUserDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/users`, payload);
}

export async function updateAppUser(apiBaseUrl: string, userId: number, payload: AppUserDto) {
  return putJson<AppUserDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/users/${userId}`, payload);
}

export async function deleteAppUser(apiBaseUrl: string, userId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/users/${userId}`);
}

// 로그인 이력 조회. 백엔드가 login_at 내림차순(최근순)으로 정렬해 PageResponse 로 내려준다.
// userId 를 주면 해당 사용자 이력만, 없으면 전체(하위호환). 백엔드 GET /api/login-logs?userId&page&size 미러.
export async function fetchLoginLogs(
  apiBaseUrl: string,
  options: { userId?: number; page?: number; size?: number } = {},
) {
  const { userId, page = 0, size = 20 } = options;
  const searchParams = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  if (userId != null) {
    searchParams.set('userId', String(userId));
  }
  return getJson<PageResponse<LoginLogDto>>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/login-logs?${searchParams.toString()}`,
  );
}

// 활동 기록 조회(ADMIN 전용). 백엔드가 created_at 내림차순(최신순)으로 PageResponse 를 내려준다.
// actorId 는 행동 주체 필터, from/to 는 ISO yyyy-MM-dd(to 는 내부적으로 +1일 반열린 구간). 백엔드 GET /api/activity-logs 미러.
export async function fetchActivityLogs(
  apiBaseUrl: string,
  options: {
    actorId?: number;
    from?: string;
    to?: string;
    // 동작 종류 필터(ActivityAction enum 이름). 비우면 전체.
    actions?: readonly string[];
    page?: number;
    size?: number;
  } = {},
) {
  const { actorId, from, to, actions, page = 0, size = 20 } = options;
  const searchParams = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  if (actorId != null) searchParams.set('actorId', String(actorId));
  if (from) searchParams.set('from', from);
  if (to) searchParams.set('to', to);
  // 백엔드는 ?action=A&action=B 반복 파라미터로 받는다(List<ActivityAction>).
  actions?.forEach(a => searchParams.append('action', a));
  return getJson<PageResponse<ActivityLogDto>>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/activity-logs?${searchParams.toString()}`,
  );
}

// 사용자별 로그인 요약 목록. 백엔드 GET /api/login-logs/users 는 배열(PageResponse 아님)을 반환하며
// 이미 정렬됨(마지막 로그인 내림차순, 미로그인 맨 아래, 동률 userName 오름차순) → 프론트 재정렬 불필요.
export async function fetchLoginUsers(apiBaseUrl: string) {
  return getJson<LoginUserSummary[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/login-logs/users`,
  );
}

export async function createServerProduct(apiBaseUrl: string, payload: Partial<ProductDto>) {
  return postJson<ProductDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products`, payload);
}

export async function updateServerProduct(
  apiBaseUrl: string,
  productId: number,
  payload: Partial<ProductDto>,
) {
  return putJson<ProductDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}`, payload);
}

export type ProductGroupUpdatePayload = {
  productIds: number[];
  productName?: string;
  manufacturerName?: string | null;
  customerId?: number | null;
  siteId?: number | null;
  shipDate?: string | null; // 생산일
  deliveryScheduledDate?: string | null; // 납품일(비우면 백엔드가 shipDate fallback)
  // dirty 플래그: true 일 때만 deliveryScheduledDate 를 실제 반영(null=비우기 포함). false/생략이면 기존 값 유지 —
  // 모달이 스테일 값으로 캘린더 분할 이동을 원복하는 버그 방지. 백엔드 ProductGroupUpdateRequest.updateDeliveryScheduledDate 미러.
  updateDeliveryScheduledDate?: boolean;
  productQty?: number;
  notes?: string | null;
  // dirty 플래그: true 일 때만 notes 반영. 백엔드 ProductGroupUpdateRequest.updateNotes 미러.
  updateNotes?: boolean;
  status?: ProductDto['status'];
  salesOwnerUserId?: number | null;
  qcUserId?: number | null;
  deliveredByUserId?: number | null;
  deliveryType?: ProductDto['deliveryType'];
  // 직접납품 — true 면 백엔드가 그룹 각 행의 product_code·system_serial_no 를 NULL 처리.
  isDirectDelivery?: boolean | null;
  // 완본체 여부. null 이면 기존 값 유지, non-null 이면 그룹 전체 일괄 적용. BOM 은 삭제하지 않고 표시만 전환.
  isFinishedUnit?: boolean | null;
  replaceParts: boolean;
  parts?: Array<{ partId: number; category: string; requiredQty: number }> | null;
  // 수량 증가로 새로 생기는 유닛들의 product_code — (신규 수량 - 기존 행 수) 개수만큼 순서대로.
  // 중복 시 백엔드가 409(ProductCodeConflictError)로 응답하며 전체 롤백된다.
  newUnitCodes?: string[];
};

/**
 * 라벨 그룹(=같은 customer/shipDate/productName 묶음) 의 N개 시스템을 단일 트랜잭션으로 일괄 수정한다.
 * 이전엔 N번 PUT /api/products/{id} 를 직렬 호출했으나, 중간 실패 시 절반만 적용되는 문제가 있어
 * 단일 endpoint(PUT /api/products/group) 로 묶었다 — 한 건이라도 실패하면 전체 롤백.
 */
export async function updateServerProductGroup(
  apiBaseUrl: string,
  payload: ProductGroupUpdatePayload,
) {
  return putJson<ProductDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/group`, payload);
}

export type FinishedUnitPdfInfo = {
  id: number;
  originalFileName: string;
  fileSize: number;
  contentUrl: string;
};

/**
 * 완본체 시스템의 사양서 PDF 한 장을 라벨 그룹(customer/shipDate/productName/site)
 * 전체에 일괄 첨부한다. 같은 그룹에 두 번째 PDF 가 올라오면 기존 파일은 자동 정리됨.
 */
export async function uploadFinishedUnitPdf(
  apiBaseUrl: string,
  params: {
    customerId: number;
    shipDate: string;
    productName: string;
    siteId?: number | null;
  },
  file: File,
) {
  const formData = new FormData();
  formData.append('customerId', String(params.customerId));
  formData.append('shipDate', params.shipDate);
  formData.append('productName', params.productName);
  if (params.siteId != null) {
    formData.append('siteId', String(params.siteId));
  }
  formData.append('file', file);
  return postFormData<FinishedUnitPdfInfo>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/group/pdf`,
    formData,
  );
}

/**
 * 완본체 PDF 의 실제 파일을 Blob 으로 받아온다. 받은 Blob 은 URL.createObjectURL 로
 * 변환해서 iframe.src 또는 window.open() 에 넘기면 미리보기/새 창 표시 가능.
 *
 * 직접 URL 을 iframe src 에 박으면 인증 헤더가 안 가서 401 — 그래서 fetch 로 우회.
 */
export async function fetchFinishedUnitPdfBlob(
  apiBaseUrl: string,
  pdfId: number,
): Promise<Blob> {
  const response = await requestResponse(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/pdf/${pdfId}/content`);
  return response.blob();
}

/**
 * 완본체/첨부 PDF 한 장을 삭제한다. is_finished_unit 플래그는 백엔드가 건드리지 않음(업로드와 대칭).
 * 응답 본문 없음(void).
 */
export async function deleteFinishedUnitPdf(apiBaseUrl: string, pdfId: number): Promise<void> {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/pdf/${pdfId}`);
}

export async function fetchServerProduct(apiBaseUrl: string, productId: number) {
  return getJson<ProductDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}`);
}

/**
 * 취소(soft delete) 처리된 시스템 목록을 최근 취소순으로 조회.
 * 백엔드 권한 정책(ADMIN OR 실장·상무·부장·차장)을 통과한 사용자만 호출 가능 — 외에는 403.
 */
export async function fetchCanceledProducts(apiBaseUrl: string) {
  return getJson<ProductDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/canceled`);
}

/**
 * 이번 주 QC 확인할 묶음 목록(생산팀 대시보드 박스).
 * status=PENDING & 이번 주 shipDate 인 QC대기 묶음들을 반환한다.
 */
export async function fetchQcPending(apiBaseUrl: string): Promise<QcPendingGroup[]> {
  return getJson<QcPendingGroup[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/qc-pending`);
}

/**
 * QC완료 처리(시리얼 입력 없이) — 확인자=나/날짜 기록(상태 무관), QC대기 건만 배정 대기로 전이.
 * 응답 { updated: n } = 실제로 QC 기록이 찍힌 건 수. 이미 기록됨/취소 건은 스킵돼 n 에서 빠진다.
 */
export async function completeQc(
  apiBaseUrl: string,
  productIds: number[],
): Promise<{ updated: number }> {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/qc-complete`, { productIds });
}

/**
 * 이번 주 조립할 묶음 목록(생산팀 "내 업무" 조립 셀프 클레임 박스).
 * qc-pending 과 동일 shape(QcPendingGroup[]) — 이번 주 shipDate & 조립자 미지정 묶음들.
 * assembleUserName(미지정 건만 조회되므로)은 항상 null 로 내려온다.
 */
export async function fetchAssemblePending(apiBaseUrl: string): Promise<QcPendingGroup[]> {
  return getJson<QcPendingGroup[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/assemble-pending`);
}

/**
 * 조립자 셀프 클레임 — 해당 productIds 중 조립자 미지정 건을 로그인 사용자로 기록(상태 전이 없음).
 * 응답 { updated: n } = 실제로 본인으로 기록된 건 수.
 */
export async function claimAssemble(
  apiBaseUrl: string,
  productIds: number[],
): Promise<{ updated: number }> {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/assemble-claim`, { productIds });
}

/**
 * 주간 작업 보드(생산팀 — SN 단위 조립/QC 마일스톤).
 * weekStart('YYYY-MM-DD') 를 주면 그 날짜가 속한 주를, 생략하면 이번 주를 반환한다(이전/다음 주 이동 지원).
 * 체크 액션은 신규 엔드포인트 없이 claimAssemble / completeQc 를 재사용한다.
 */
export async function fetchWeeklyBoard(
  apiBaseUrl: string,
  weekStart?: string,
): Promise<WeeklyBoardGroup[]> {
  const query = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : '';
  return getJson<WeeklyBoardGroup[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/weekly-board${query}`,
  );
}

export async function deleteComponentRecord(apiBaseUrl: string, partId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/parts/${partId}`);
}

/**
 * 제품 소프트 삭제 (백엔드에서는 status=CANCELED + cancel_reason 기록).
 * UI 라벨은 "제품 삭제" 로 노출하지만, 실제 row 는 DB 에 보존되어 감사 추적이 가능하다.
 */
export async function cancelServerProduct(
  apiBaseUrl: string,
  productId: number,
  cancelReason: string,
) {
  return patchJson<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}/cancel`,
    { cancelReason },
  );
}

/**
 * 납품 담당자(건당 1명) 지정/해제.
 * deliveredByUserId === null 이면 해제, 값이 있으면 지정. 응답은 갱신된 ProductDto.
 */
export async function patchProductDeliveredBy(
  apiBaseUrl: string,
  productId: number,
  deliveredByUserId: number | null,
) {
  return patchJson<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}/delivered-by`,
    { deliveredByUserId },
  );
}

/**
 * 납품 담당자(기술지원팀) — 묶음(그룹) 전체 일괄 지정/해제.
 * 동일 그룹 키(customerId + shipDate + productName + siteId)에 속한 모든 제품의
 * deliveredBy 를 한 번에 지정하고, 배정대기↔납품중 전이를 일괄 적용한다.
 * deliveredByUserId === null 이면 해제. 응답은 갱신된 ProductDto 목록.
 * (단일 patchProductDeliveredBy 는 대표 SN 한 대만 전이시키는 한계가 있어, 묶음 지정용으로 분리.)
 */
export async function patchGroupDeliveredBy(
  apiBaseUrl: string,
  payload: {
    customerId: number | null;
    shipDate: string | null;
    productName: string;
    siteId: number | null;
    deliveredByUserId: number | null;
    // 지정 시 이 예정일 SN 들만 대상(캘린더 분할분 스코프). 미지정=그룹 전체. 백엔드 ProductGroupDeliveredByRequest.deliveryScheduledDate 미러.
    deliveryScheduledDate?: string | null;
  },
) {
  return patchJson<ProductDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/group/delivered-by`,
    payload,
  );
}

/**
 * 배송 처리 — 묶음(그룹) 전체를 기술지원팀 방문 없이 바로 납품완료(DELIVERED)로 전이.
 * 동일 그룹 키(customerId + shipDate + productName + siteId)에 속한 납품대기/납품중 제품을
 * 일괄 전이하며 deliveredByShipping=true 로 표시. 담당자 본인 제약이 없다. 응답은 갱신된 ProductDto 목록.
 */
export async function patchGroupShipDelivered(
  apiBaseUrl: string,
  payload: {
    customerId: number | null;
    shipDate: string | null;
    productName: string;
    siteId: number | null;
    // 지정 시 이 예정일 SN 들만 대상(캘린더 분할분 스코프). 미지정=그룹 전체. 백엔드 ProductGroupDeliveredByRequest.deliveryScheduledDate 미러(ship-delivered 도 동일 DTO).
    deliveryScheduledDate?: string | null;
  },
) {
  return patchJson<ProductDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/group/ship-delivered`,
    payload,
  );
}

/**
 * 선택 SN 들의 납품예정일(deliveryScheduledDate)을 newDate 로 일괄 이동한다 — 캘린더 드래그앤드롭 분할 이동.
 * shipDate(생산일)는 불변. 납품완료(DELIVERED)/완료(DONE) 건은 백엔드가 제외하고 skippedCount 로 알려준다.
 */
export async function patchProductsDeliveryScheduledDate(
  apiBaseUrl: string,
  req: ProductDeliveryScheduledDateBatchRequest,
) {
  return patchJson<ProductDeliveryScheduledDateBatchResponse>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/delivery-scheduled-date`,
    req,
  );
}

/**
 * 그룹(customerId + shipDate + productName + siteId)의 추가 담당자(여러 명) set 을 교체한다.
 * 주 담당자(deliveredByUser)는 건드리지 않으며, 주 담당자와 겹치는 id 는 백엔드가 제외한다.
 * assigneeUserIds 가 빈 배열이면 그룹 전체 추가 담당자 해제. 응답은 갱신된 그룹 ProductDto 목록.
 * 권한: 부장·상무·소장·실장 또는 ADMIN 만 호출 가능 — 위반 시 백엔드 403.
 */
export async function patchGroupAdditionalAssignees(
  apiBaseUrl: string,
  req: ProductGroupAdditionalAssigneesRequest,
) {
  return patchJson<ProductDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/group/additional-assignees`,
    req,
  );
}

/**
 * 그룹(customerId + shipDate + productName + siteId) 전체의 조립 담당자(생산팀)를 한 번에 지정/변경/해제.
 * 조립자는 "누가 조립했는지" 사실(fact)일 뿐 5단계 상태머신과 무관 — 단계 전이/알림 없음.
 * assembleUserId === null 이면 그룹 전체 조립자 해제. 응답은 갱신된 그룹 ProductDto 목록.
 * 권한 게이트 없음(인증만) — 모두 호출 가능.
 */
export async function patchGroupAssembleUser(
  apiBaseUrl: string,
  request: ProductGroupAssembleUserRequest,
) {
  return patchJson<ProductDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/group/assemble-user`,
    request,
  );
}

/**
 * 서버 등록 5단계 전이 2 — 납품완료 확정 (DELIVERY_PENDING → DELIVERED).
 * 납품 예정 담당자 본인 또는 부장급만 호출 가능 — 위반 시 백엔드 403. 본문 없음.
 */
export async function confirmProductDelivered(apiBaseUrl: string, productId: number) {
  return patchJson<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}/confirm-delivered`,
    {},
  );
}

/**
 * "내가 아니에요" — 자동 배정 오배정 정정. 로그인 사용자를 이 납품 건 담당(정/부)에서 제외.
 * 본문 없음. 갱신된 ProductDto 반환. 담당이 아니어도 백엔드는 멱등 no-op(예외 없음).
 */
export async function removeSelfFromDelivery(apiBaseUrl: string, productId: number) {
  return deleteJsonReturning<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}/delivery-assignees/me`,
  );
}

/**
 * 서버 등록 5단계 전이 3 — 최종 완료 (DELIVERED → DONE).
 * 납품 예정 담당자 본인 또는 ADMIN 만 호출 가능 — 위반 시 백엔드 403. 본문 없음.
 */
export async function completeProduct(apiBaseUrl: string, productId: number) {
  return patchJson<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}/complete`,
    {},
  );
}

/**
 * 엔지니어 대시보드 요약 조회. year/month 미지정 시 백엔드가 현재 연/월 사용.
 * 월간 달력은 monthlySchedule(예정일별 납품 카드)로 그린다.
 */
// ── 주간 캘린더 메모 (백엔드 병렬 구현 계약) ─────────────────────────────
export async function fetchCalendarMemos(apiBaseUrl: string, startDate: string, endDate: string) {
  const params = new URLSearchParams({ startDate, endDate });
  return getJson<CalendarMemoDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/calendar-memos?${params}`,
  );
}

export async function createCalendarMemo(
  apiBaseUrl: string,
  payload: { memoDate: string; content: string },
) {
  return postJson<CalendarMemoDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/calendar-memos`, payload);
}

export async function deleteCalendarMemo(apiBaseUrl: string, id: number): Promise<void> {
  await deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/calendar-memos/${id}`);
}

export async function fetchEngineerDashboard(
  apiBaseUrl: string,
  year?: number,
  month?: number,
) {
  const searchParams = new URLSearchParams();
  if (year != null) searchParams.set('year', String(year));
  if (month != null) searchParams.set('month', String(month));
  const query = searchParams.toString();
  return getJson<EngineerDashboardSummary>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/dashboard/engineer${query ? `?${query}` : ''}`,
  );
}

/**
 * 제품 SN(productCode) 변경. 성공 시 갱신된 ProductDto 반환.
 *
 * 이미 그 번호를 쓰는 다른 제품이 있으면 백엔드가 409 + 한글 완성 message
 * ("이미 사용 중인 번호입니다 — …") 를 내려준다. patchJson(requestJson) 이 4xx 응답의
 * body.message 를 그대로 Error 로 던지므로, 호출 측은 catch 한 e.message 를 그대로
 * 사용자에게 보여주면 "그 번호는 누가 쓰는지" 안내가 그대로 노출된다.
 */
export async function changeProductCode(
  apiBaseUrl: string,
  productId: number,
  productCode: string,
) {
  return patchJson<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${productId}/code`,
    { productCode },
  );
}

/**
 * 개별 서버 1대의 하드웨어 시리얼/식별키를 채운다(멱등).
 *
 * QC 스펙 txt 를 파싱해 만든 payload 를 PATCH 로 보낸다. 상태는 바뀌지 않으며
 * 같은 txt 를 재드롭해도 안전하다. 성공 시 갱신된 ProductDto 를 반환한다.
 */
export async function applyHardwareSerials(
  apiBaseUrl: string,
  productCode: string,
  payload: HardwareSerialsRequest,
) {
  return patchJson<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${encodeURIComponent(productCode)}/hardware-serials`,
    payload,
  );
}

export async function fetchProductRevisions(apiBaseUrl: string, documentNo: string) {
  return getJson<ProductDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${encodeURIComponent(documentNo)}/revisions`,
  );
}

export async function createProductRevision(
  apiBaseUrl: string,
  documentNo: string,
  payload: ProductRevisionCreateRequest,
) {
  return postJson<ProductDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/${encodeURIComponent(documentNo)}/revisions`,
    payload,
  );
}

export async function getServerLabelPreview(
  apiBaseUrl: string,
  shipDate: string,
  quantity: number,
  startSequence?: number | null,
) {
  const searchParams = new URLSearchParams({
    shipDate,
    quantity: String(quantity),
  });
  if (startSequence && startSequence > 0) {
    searchParams.set('startSequence', String(startSequence));
  }

  return getJson<ProductLabelPreviewDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/label-preview?${searchParams.toString()}`,
  );
}

export async function fetchDashboardSummary(
  apiBaseUrl: string,
  year: number,
  recentLimit = 6,
  topCustomerLimit = 4,
) {
  const searchParams = new URLSearchParams({
    year: String(year),
    recentLimit: String(recentLimit),
    topCustomerLimit: String(topCustomerLimit),
  });

  return getJson<DashboardSummaryDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/dashboard/summary?${searchParams.toString()}`,
  );
}

export async function previewServerTxtImport(apiBaseUrl: string, file: File) {
  const formData = new FormData();
  formData.set('file', file);
  return postFormData<ProductTxtImportPreviewDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/import-txt/preview`,
    formData,
  );
}

export async function importServerTxtFile(apiBaseUrl: string, file: File) {
  const formData = new FormData();
  formData.set('file', file);
  return postFormData<ProductDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/products/import-txt`, formData);
}

export async function previewServerPdfImport(apiBaseUrl: string, file: File) {
  const formData = new FormData();
  formData.set('file', file);
  return postFormData<ProductTxtImportPreviewDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/products/import-pdf/preview`,
    formData,
  );
}

export function getComponentList(bundle: InventoryBundle, category: ComponentCategory): PartDto[] {
  return bundle.catalogs[category] ?? [];
}

// ─── Customers (고객사) ─────────────────────────────────────────────────────

export async function createCustomer(apiBaseUrl: string, payload: Partial<CustomerDto>) {
  return postJson<CustomerDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/customers`, payload);
}

export async function updateCustomer(apiBaseUrl: string, customerId: number, payload: Partial<CustomerDto>) {
  return putJson<CustomerDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/customers/${customerId}`, payload);
}

export async function deleteCustomer(apiBaseUrl: string, customerId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/customers/${customerId}`);
}

export async function fetchCustomerSummaries(
  apiBaseUrl: string,
  params: { q?: string; owner?: string; loc?: string; page?: number; size?: number } = {},
) {
  const query = new URLSearchParams();
  if (params.q?.trim()) query.set('q', params.q.trim());
  if (params.owner) query.set('owner', params.owner);
  if (params.loc) query.set('loc', params.loc);
  query.set('page', String(params.page ?? 0));
  query.set('size', String(params.size ?? 20));
  return getJson<PageResponse<CustomerSummaryDto>>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/customers/summary?${query.toString()}`,
  );
}

// ─── Customer Contacts (고객사 담당자) ──────────────────────────────────────

export async function fetchCustomerContacts(apiBaseUrl: string, customerId: number) {
  return getJson<CustomerContactDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/customers/${customerId}/contacts`,
  );
}

export async function createCustomerContact(
  apiBaseUrl: string,
  customerId: number,
  payload: CustomerContactDto,
) {
  return postJson<CustomerContactDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/customers/${customerId}/contacts`,
    payload,
  );
}

export async function updateCustomerContact(
  apiBaseUrl: string,
  id: number,
  payload: CustomerContactDto,
) {
  return putJson<CustomerContactDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/customer-contacts/${id}`,
    payload,
  );
}

export async function deleteCustomerContact(apiBaseUrl: string, id: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/customer-contacts/${id}`);
}

// ─── Enterprise assets ─────────────────────────────────────────────────────

export async function searchEnterpriseAssets(
  apiBaseUrl: string,
  params: { q?: string; owner?: string; loc?: string; page?: number; size?: number } = {},
) {
  const query = new URLSearchParams();
  if (params.q?.trim()) query.set('q', params.q.trim());
  if (params.owner) query.set('owner', params.owner);
  if (params.loc) query.set('loc', params.loc);
  query.set('page', String(params.page ?? 0));
  query.set('size', String(params.size ?? 20));
  return getJson<PageResponse<EnterpriseAssetDto>>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets?${query.toString()}`,
  );
}

export async function fetchEnterpriseAssetFieldValues(apiBaseUrl: string) {
  return getJson<EnterpriseAssetFieldValuesDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/field-values`,
  );
}

export async function fetchEnterpriseDashboard(apiBaseUrl: string) {
  return getJson<EnterpriseDashboardSummaryDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/dashboard`,
  );
}

export async function fetchEnterpriseAsset(apiBaseUrl: string, assetId: number) {
  return getJson<EnterpriseAssetDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/${assetId}`,
  );
}

export async function previewEnterpriseAssetExcel(apiBaseUrl: string, file: File) {
  const formData = new FormData();
  formData.set('file', file);
  return postFormData<EnterpriseAssetImportPreviewResponse>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/import/preview`,
    formData,
  );
}

export async function commitEnterpriseAssetImport(
  apiBaseUrl: string,
  fileName: string,
  rows: EnterpriseAssetDto[],
  importFileId?: number | null,
) {
  return postJson<EnterpriseAssetDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/import/commit`,
    { fileName, rows, importFileId: importFileId ?? null },
  );
}

/** 원본 엑셀을 표로 본다(바로 보기 새 탭). */
export async function fetchEnterpriseImportSheet(apiBaseUrl: string, fileId: number) {
  return getJson<EnterpriseImportSheetDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/import-files/${fileId}/sheet`,
  );
}

/**
 * 원본 엑셀을 내려받는다. 인증 헤더가 필요해 <a href> 직접 링크 대신
 * A/S 첨부 blob 다운로드(fetchEnterpriseAsRequestAttachmentBlob)와 같은 방식으로 fetch → blob → a[download] 클릭.
 */
export async function downloadEnterpriseAssetImportFile(
  apiBaseUrl: string,
  importFileId: number,
  fallbackFileName: string,
) {
  const response = await requestResponse(`${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/import-files/${importFileId}/download`);

  const encodedName = response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  let fileName = fallbackFileName;
  if (encodedName) {
    try {
      fileName = decodeURIComponent(encodedName);
    } catch {
      // 잘못 인코딩된 헤더면 인자로 받은 이름 사용
    }
  }

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function createEnterpriseAsset(apiBaseUrl: string, payload: EnterpriseAssetDto) {
  return postJson<EnterpriseAssetDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets`,
    payload,
  );
}

export async function updateEnterpriseAsset(apiBaseUrl: string, assetId: number, payload: EnterpriseAssetDto) {
  return putJson<EnterpriseAssetDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/${assetId}`,
    payload,
  );
}

export async function deleteEnterpriseAsset(apiBaseUrl: string, assetId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/${assetId}`);
}

export async function fetchEnterpriseAssetRevisions(apiBaseUrl: string, assetId: number) {
  return getJson<EnterpriseAssetRevisionLogDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/${assetId}/revisions`,
  );
}

/**
 * 엔터프라이즈 자산의 호스트명만 부분 수정한다(PATCH). 엔터프라이즈 A/S 상세에서
 * 호스트명을 고치면 연결된 자산(EnterpriseAsset)의 host_name 까지 함께 반영된다.
 * hostName=null 이면 호스트명 해제. 응답은 갱신된 EnterpriseAssetDto.
 */
export async function patchEnterpriseAssetHostName(
  apiBaseUrl: string,
  assetId: number,
  hostName: string | null,
) {
  return patchJson<EnterpriseAssetDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-assets/${assetId}/host-name`,
    { hostName },
  );
}

// ─── Enterprise A/S ───────────────────────────────────────────────────────

export async function searchEnterpriseAsRequests(apiBaseUrl: string, query = '') {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  return getJson<EnterpriseAsRequestDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests?${params.toString()}`,
  );
}

// 리비전 무관 — 그 서버의 모든 리비전에 붙은 A/S.
export async function fetchEnterpriseAsRequestsByAsset(apiBaseUrl: string, assetId: number) {
  return getJson<EnterpriseAsRequestDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/by-asset/${assetId}`,
  );
}

// 요청 projectName 또는 연결 서버 projectName 이 name 인 A/S, 최신순.
export async function fetchEnterpriseAsRequestsByProject(apiBaseUrl: string, name: string) {
  const params = new URLSearchParams({ name });
  return getJson<EnterpriseAsRequestDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/by-project?${params.toString()}`,
  );
}

export async function createEnterpriseAsRequest(apiBaseUrl: string, payload: EnterpriseAsRequestCreateRequest) {
  return postJson<EnterpriseAsRequestDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests`,
    payload,
  );
}

export async function updateEnterpriseAsRequest(
  apiBaseUrl: string,
  id: number,
  payload: EnterpriseAsRequestUpdateRequest,
) {
  return patchJson<EnterpriseAsRequestDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/${id}`,
    payload,
  );
}

// ─── Enterprise 기술지원 티켓 ───────────────────────────────────────────────
// q: 번호('#12'·'12')·제목·사업명·조치 증상·서버 시리얼/호스트명. 정렬: OPEN 먼저 → 마지막 조치일 DESC.
export async function searchEnterpriseSupportTickets(
  apiBaseUrl: string,
  query = '',
  status?: EnterpriseSupportTicketStatus | null,
) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (status) params.set('status', status);
  return getJson<EnterpriseSupportTicketSummaryDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-support-tickets?${params.toString()}`,
  );
}

export async function fetchEnterpriseSupportTicket(apiBaseUrl: string, id: number) {
  return getJson<EnterpriseSupportTicketDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-support-tickets/${id}`,
  );
}

// 티켓 없는 기존 조치를 새 티켓으로 묶는다(레거시 이관). 날짜순으로 부르면 번호도 날짜순.
export async function createEnterpriseSupportTicket(apiBaseUrl: string, payload: EnterpriseSupportTicketCreateRequest) {
  return postJson<EnterpriseSupportTicketDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-support-tickets`,
    payload,
  );
}

// 같은 서버(리비전 무관) 또는 같은 사업의 OPEN 티켓(최대 5).
export async function fetchEnterpriseSupportTicketOpenSuggestions(
  apiBaseUrl: string,
  assetId?: number | null,
  projectName?: string | null,
) {
  const params = new URLSearchParams();
  if (assetId != null) params.set('assetId', String(assetId));
  if (projectName?.trim()) params.set('projectName', projectName.trim());
  return getJson<EnterpriseSupportTicketSummaryDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-support-tickets/open-suggestions?${params.toString()}`,
  );
}

export async function deleteEnterpriseAsRequest(apiBaseUrl: string, id: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/${id}`);
}

export async function fetchEnterpriseAsRequestModifications(apiBaseUrl: string, id: number) {
  return getJson<EnterpriseAsRequestModificationLogDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/${id}/modifications`,
  );
}

export async function fetchEnterpriseAsRequestAttachments(apiBaseUrl: string, asRequestId: number) {
  return getJson<EnterpriseAsRequestAttachmentDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/${asRequestId}/attachments`,
  );
}

export async function uploadEnterpriseAsRequestAttachment(apiBaseUrl: string, asRequestId: number, file: File) {
  const formData = new FormData();
  formData.set('file', file);
  return postFormData<EnterpriseAsRequestAttachmentDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/${asRequestId}/attachments`,
    formData,
  );
}

export async function deleteEnterpriseAsRequestAttachment(apiBaseUrl: string, attachmentId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/attachments/${attachmentId}`);
}

export async function fetchEnterpriseAsRequestAttachmentPreview(apiBaseUrl: string, attachmentId: number) {
  return getJson<AttachmentPreviewDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/attachments/${attachmentId}/preview`,
  );
}

export async function fetchEnterpriseAsRequestAttachmentBlob(apiBaseUrl: string, attachmentId: number) {
  const response = await requestResponse(`${normalizeApiBaseUrl(apiBaseUrl)}/api/enterprise-as-requests/attachments/${attachmentId}/content`);

  return response.blob();
}

// ─── Sites (납품지역) ───────────────────────────────────────────────────────

export async function fetchSites(apiBaseUrl: string, customerId?: number | null, query?: string) {
  const params = new URLSearchParams();
  if (customerId != null) params.set('customerId', String(customerId));
  if (query) params.set('q', query);
  const qs = params.toString();
  const url = qs
    ? `${normalizeApiBaseUrl(apiBaseUrl)}/api/sites?${qs}`
    : `${normalizeApiBaseUrl(apiBaseUrl)}/api/sites`;
  return getJson<SiteDto[]>(url);
}

export async function createSite(apiBaseUrl: string, payload: SiteDto) {
  return postJson<SiteDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/sites`, payload);
}

export async function deleteSite(apiBaseUrl: string, siteId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/sites/${siteId}`);
}

// 고객사별 납품지역 납품 건수. CANCELED 제외, site 미지정 product 제외(백엔드 집계).
// 건수 0 인 사이트는 응답에 없음 → 호출부에서 없는 siteId 는 0 으로 처리.
export async function fetchSiteDeliveryCounts(apiBaseUrl: string, customerId: number) {
  return getJson<SiteDeliveryCount[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/sites/delivery-counts?customerId=${customerId}`,
  );
}

// ─── Site Contacts (현장 담당자) ───────────────────────────────────────────

export async function fetchSiteContacts(apiBaseUrl: string, siteId: number) {
  return getJson<SiteContactDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/site-contacts?siteId=${siteId}`,
  );
}

export async function createSiteContact(apiBaseUrl: string, payload: SiteContactDto) {
  return postJson<SiteContactDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/site-contacts`, payload);
}

export async function updateSiteContact(apiBaseUrl: string, id: number, payload: SiteContactDto) {
  return putJson<SiteContactDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/site-contacts/${id}`, payload);
}

export async function deleteSiteContact(apiBaseUrl: string, id: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/site-contacts/${id}`);
}

// ─── A/S ───────────────────────────────────────────────────────────────────

export async function searchAsRequests(
  apiBaseUrl: string,
  query: string,
  siteId?: number | null,
  handledById?: number | null,
) {
  const params = new URLSearchParams({ q: query });
  if (siteId != null) params.set('siteId', String(siteId));
  if (handledById != null) params.set('handledById', String(handledById));
  return getJson<AsRequestDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests?${params}`);
}

// TimeTree "테라텍" 캘린더에서 현재 사용자의 미처리 업무 일정(최근 14일창, AS접수된 것 제외). 서버가 항상 14일창 처리.
export async function fetchMyPendingSchedules(apiBaseUrl: string) {
  return getJson<TimeTreeScheduleDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/timetree/my-pending`,
  );
}

// TimeTree 출장 보고 — "특이사항 없음" 처리. handled 기록되어 my-pending 에서 제외됨. 204.
export async function dismissTimetreeSchedule(apiBaseUrl: string, eventUuid: string): Promise<void> {
  await postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/timetree/dismiss`, { eventUuid });
}

export async function fetchAsRequestsByProducts(apiBaseUrl: string, productIds: number[]) {
  if (productIds.length === 0) return [];
  const params = new URLSearchParams({ productIds: productIds.join(',') });
  return getJson<AsRequestDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/by-products?${params}`,
  );
}

export async function createAsRequest(apiBaseUrl: string, payload: AsRequestCreateRequest) {
  return postJson<AsRequestDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests`, payload);
}

// Teratec 기술지원 케이스. q = '#12'·'12'(번호 정확 일치) 또는 제목·고객사·사이트·시리얼·증상.
export async function searchSupportTickets(apiBaseUrl: string, query = '', status?: EnterpriseSupportTicketStatus | null) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (status) params.set('status', status);
  return getJson<SupportTicketSummaryDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/support-tickets?${params.toString()}`);
}

export async function fetchSupportTicket(apiBaseUrl: string, id: number) {
  return getJson<SupportTicketDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/support-tickets/${id}`);
}

// 같은 제품 또는 같은 고객사의 OPEN 케이스(최대 5).
export async function fetchSupportTicketOpenSuggestions(
  apiBaseUrl: string,
  { productId, customerName }: { productId?: number | null; customerName?: string | null },
) {
  const params = new URLSearchParams();
  if (productId != null) params.set('productId', String(productId));
  if (customerName?.trim()) params.set('customerName', customerName.trim());
  return getJson<SupportTicketSummaryDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/support-tickets/open-suggestions?${params.toString()}`,
  );
}

export async function updateSupportTicket(apiBaseUrl: string, id: number, payload: SupportTicketUpdateRequest) {
  return patchJson<SupportTicketDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/support-tickets/${id}`, payload);
}

export async function updateAsRequest(apiBaseUrl: string, id: number, payload: AsRequestUpdateRequest) {
  return patchJson<AsRequestDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/${id}`, payload);
}

export async function deleteAsRequest(apiBaseUrl: string, id: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/${id}`);
}

export async function fetchAsRequestModifications(apiBaseUrl: string, id: number) {
  return getJson<AsRequestModificationLogDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/${id}/modifications`,
  );
}

export async function fetchAsRequestAttachments(apiBaseUrl: string, asRequestId: number) {
  return getJson<AsRequestAttachmentDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/${asRequestId}/attachments`,
  );
}

export async function uploadAsRequestAttachment(apiBaseUrl: string, asRequestId: number, file: File) {
  const formData = new FormData();
  formData.set('file', file);
  return postFormData<AsRequestAttachmentDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/${asRequestId}/attachments`,
    formData,
  );
}

export async function deleteAsRequestAttachment(apiBaseUrl: string, attachmentId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/attachments/${attachmentId}`);
}

export async function fetchAsRequestAttachmentPreview(apiBaseUrl: string, attachmentId: number) {
  return getJson<AttachmentPreviewDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/attachments/${attachmentId}/preview`,
  );
}

export async function fetchAsRequestAttachmentBlob(apiBaseUrl: string, attachmentId: number) {
  const response = await requestResponse(`${normalizeApiBaseUrl(apiBaseUrl)}/api/as-requests/attachments/${attachmentId}/content`);

  return response.blob();
}

// ── 사양 템플릿 ───────────────────────────────────────────────────────────────
export async function fetchSpecTemplates(apiBaseUrl: string) {
  return getJson<ProductSpecTemplateDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/spec-templates`);
}

export async function createSpecTemplate(
  apiBaseUrl: string,
  payload: ProductSpecTemplateUpsertRequest,
) {
  return postJson<ProductSpecTemplateDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/spec-templates`,
    payload,
  );
}

export async function updateSpecTemplate(
  apiBaseUrl: string,
  id: number,
  payload: ProductSpecTemplateUpsertRequest,
) {
  return putJson<ProductSpecTemplateDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/spec-templates/${id}`,
    payload,
  );
}

export async function deleteSpecTemplate(apiBaseUrl: string, id: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/spec-templates/${id}`);
}

// ─── 알림(Notifications) — NOTIF_be_contract §1 ─────────────────────────────
// 인가: authenticated(로그인 필요). 본인 알림만. base=/api/notifications.

// 내 알림 목록(영속 최근 50 + 납품일 임박 합성). createdAt desc.
export async function getNotifications(apiBaseUrl: string): Promise<NotificationDto[]> {
  return getJson<NotificationDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications`);
}

// 배지 수 = 안읽음 영속 + DUE 건수. 응답 { count: number } 를 number 로 파싱해 반환.
export async function getUnreadCount(apiBaseUrl: string): Promise<number> {
  const res = await getJson<{ count: number }>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/unread-count`,
  );
  return res.count;
}

// 단건 읽음(본인 것만). 합성 DUE(id=null)는 호출 대상 아님 → 호출부에서 가드.
export async function markNotificationRead(apiBaseUrl: string, id: number): Promise<void> {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/${id}/read`, {});
}

// 본인 안읽음 영속 알림 전체 읽음.
export async function markAllNotificationsRead(apiBaseUrl: string): Promise<void> {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/read-all`, {});
}

// 합성(id=null) 알림 개별 해제 — {type, linkRef} 로 서버에 해제 기록. 멱등.
// 이후 재조회부터 해당 ref 는 생성/카운트에서 제외된다.
export async function dismissNotification(
  apiBaseUrl: string,
  type: string,
  linkRef: string | null,
): Promise<void> {
  return postJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/dismiss`, { type, linkRef });
}

// 탭별(A/S 관리·이슈 관리) 안읽음 브로드캐스트 알림 수. 항상 두 키를 포함해 내려옴.
export async function getUnreadCountByTab(
  apiBaseUrl: string,
): Promise<{ as_management: number; issue_management: number }> {
  return getJson<{ as_management: number; issue_management: number }>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/unread-count-by-tab`,
  );
}

// 이번 주 안읽음 브로드캐스트 참조 목록 — 로스터 미확인 점(●)/actor 카운트 산출용.
export async function getUnreadBroadcastRefs(apiBaseUrl: string): Promise<BroadcastRefDto[]> {
  return getJson<BroadcastRefDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/unread-broadcast-refs`,
  );
}

// 탭 진입 시 그 탭(linkType) 소관 브로드캐스트 알림만 읽음 처리 — 탭 배지 소거용.
export async function markTabNotificationsRead(apiBaseUrl: string, linkType: 'as_management' | 'issue_management'): Promise<void> {
  return postJson(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/notifications/read-all-by-tab?linkType=${linkType}`,
    {},
  );
}

// ─── 이슈 관리 ───────────────────────────────────────────────────────────────
// A/S 함수 복제, 경로 /api/issue-requests. 시그니처/에러 처리/인증 헤더는 A/S 와 동일 관례.

export async function searchIssueRequests(
  apiBaseUrl: string,
  query: string,
  siteId?: number | null,
  handledById?: number | null,
) {
  const params = new URLSearchParams({ q: query });
  if (siteId != null) params.set('siteId', String(siteId));
  if (handledById != null) params.set('handledById', String(handledById));
  return getJson<IssueRequestDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests?${params}`);
}

export async function fetchIssueRequestsByProduct(apiBaseUrl: string, productId: number) {
  return getJson<IssueRequestDto[]>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/by-product/${productId}`);
}

export async function fetchIssueRequestsByProducts(apiBaseUrl: string, productIds: number[]) {
  if (productIds.length === 0) return [];
  const params = new URLSearchParams({ productIds: productIds.join(',') });
  return getJson<IssueRequestDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/by-products?${params}`,
  );
}

export async function createIssueRequest(apiBaseUrl: string, payload: IssueRequestCreateRequest) {
  return postJson<IssueRequestDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests`, payload);
}

export async function updateIssueRequest(apiBaseUrl: string, id: number, payload: IssueRequestUpdateRequest) {
  return patchJson<IssueRequestDto>(`${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/${id}`, payload);
}

export async function deleteIssueRequest(apiBaseUrl: string, id: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/${id}`);
}

export async function fetchIssueRequestModifications(apiBaseUrl: string, id: number) {
  return getJson<IssueRequestModificationLogDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/${id}/modifications`,
  );
}

export async function fetchIssueRequestAttachments(apiBaseUrl: string, issueRequestId: number) {
  return getJson<IssueRequestAttachmentDto[]>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/${issueRequestId}/attachments`,
  );
}

export async function uploadIssueRequestAttachment(apiBaseUrl: string, issueRequestId: number, file: File) {
  const formData = new FormData();
  formData.set('file', file);
  return postFormData<IssueRequestAttachmentDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/${issueRequestId}/attachments`,
    formData,
  );
}

export async function deleteIssueRequestAttachment(apiBaseUrl: string, attachmentId: number) {
  return deleteJson(`${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/attachments/${attachmentId}`);
}

export async function fetchIssueRequestAttachmentPreview(apiBaseUrl: string, attachmentId: number) {
  return getJson<AttachmentPreviewDto>(
    `${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/attachments/${attachmentId}/preview`,
  );
}

export async function fetchIssueRequestAttachmentBlob(apiBaseUrl: string, attachmentId: number) {
  const response = await requestResponse(`${normalizeApiBaseUrl(apiBaseUrl)}/api/issue-requests/attachments/${attachmentId}/content`);

  return response.blob();
}
