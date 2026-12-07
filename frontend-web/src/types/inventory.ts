export type SourceKind = 'live' | 'mock';

export type ComponentCategory =
  | 'platform'
  | 'cpu'
  | 'ram'
  | 'ssd'
  | 'hdd'
  | 'raid'
  | 'nic'
  | 'gbic'
  | 'mcp'
  | 'riser'
  | 'cable'
  | 'psu'
  | 'gpu'
  | 'npu'
  | 'odd'
  | 'sw'
  | 'other';

export type CustomerDto = {
  id: number;
  customerCode?: string | null;
  industryCategory?: string | null; // 백엔드 유지(UI 에서만 숨김). 전송 시 기존 값 보존, 덮어쓰지 말 것.
  facilityCategory?: string | null; // 백엔드 유지(UI 에서만 숨김). 전송 시 기존 값 보존, 덮어쓰지 말 것.
  customerName: string;
  salesOwnerId?: number | null; // 고객사 영업담당자(우리측 AppUser) id. 요청 시 사용.
  salesOwnerName?: string | null; // 응답 전용(서버가 AppUser.userName 조회). 요청 시 무시됨.
  createdAt?: string | null;
  updatedAt?: string | null;
};

// 백엔드 dto/CustomerContactDto.java 미러 (고객사 담당자).
export type CustomerContactDto = {
  id?: number | null;
  customerId: number; // 필수
  contactName: string; // 필수, max 100
  phoneNumber?: string | null; // 선택, max 50 (SiteContact 와 달리 NOT NULL 아님 — 미상 허용)
  position?: string | null; // 선택, max 50
  email?: string | null; // 선택, max 150, @Email (V047) — 비우면 null
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type CustomerSummaryDto = CustomerDto & {
  siteCount: number;
  systemCount: number;
};

export type SiteContactDto = {
  id?: number;
  siteId: number;
  contactName: string;
  phoneNumber: string;
  position?: string | null;
  isPrimary?: 'Y' | 'N';
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type SiteDto = {
  id?: number | null;
  customerId: number;
  customerName?: string | null;
  siteName: string;
  region?: string | null;
  address?: string | null;
  memo?: string | null;
  active?: boolean | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

// 백엔드 dto/SiteDeliveryCountDto.java 미러 — GET /api/sites/delivery-counts?customerId=
// 카운트 0인 사이트는 응답 배열에 없음(행 자체가 없음) → 프론트는 없는 siteId 를 0 으로 처리.
export type SiteDeliveryCount = {
  siteId: number;
  deliveryCount: number;
};

export type AppUserRole = 'ADMIN' | 'SALES' | 'ENGINEER' | 'PRODUCTION';
export type AppUserStatus = 'ACTIVE' | 'INACTIVE';

export type AppUserDto = {
  id?: number | null;
  loginId: string;
  password?: string | null;
  userName: string;
  jobTitle?: string | null;
  role?: AppUserRole | null;
  initialCode?: string | null;
  status?: AppUserStatus | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type LoginResponseDto = {
  token: string;
  user: AppUserDto;
};

export type PartDto = {
  id: number;
  category: ComponentCategory;
  partCode?: string | null;
  partName: string;
  manufacturer?: string | null;
  stockQty?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type ProductPartDto = {
  id?: number | null;
  productId?: number | null;
  partId: number;
  category?: ComponentCategory | null;
  partName?: string | null;
  requiredQty?: number | null;
  createdAt?: string | null;
  serials?: ProductPartSerialDto[] | null;
};

export type ProductPartSerialDto = {
  id?: number | null;
  productPartId?: number | null;
  hardwareSerialNo?: string | null;
  companyAssetTag?: string | null;
  slotPosition?: string | null;
  deviceName?: string | null;
  notes?: string | null;
  createdAt?: string | null;
};

export type ProductOptionDto = {
  id?: number | null;
  productId?: number | null;
  optionName: string;
  optionValue: string;
  quantity?: number | null;
  notes?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type ProductLabelDto = {
  id?: number | null;
  productId?: number | null;
  productCode: string;
  shipDateCode: string;
  sequenceNo: number;
  createdAt?: string | null;
};

export type ProductLabelPreviewDto = {
  shipDate: string;
  quantity: number;
  startSequence: number;
  endSequence: number;
  productCode: string;
  labels: string[];
};

export type ProductImportPartPreviewDto = {
  category: ComponentCategory;
  partName: string;
  quantity: number;
  matchedPartId?: number | null;
  matchedPartCode?: string | null;
};

export type ProductTxtImportPreviewDto = {
  sourceFileName: string;
  productName: string;
  manufacturerName: string;
  customerName: string;
  customerId?: number | null;
  productCode?: string | null;
  ownerInitial?: string | null;
  qcUserId?: number | null;
  qcUserName?: string | null;
  salesOwnerUserId?: number | null;
  salesOwnerName?: string | null;
  shipDate?: string | null;
  productQty: number;
  systemSerialNo?: string | null;
  parts: ProductImportPartPreviewDto[];
  warnings: string[];
  labelPreview?: ProductLabelPreviewDto | null;
};

export type ProductDto = {
  id: number;
  productCode: string;
  productName: string;
  manufacturerName?: string | null;
  customerId?: number | null;
  customerName?: string | null;
  // 최종 실사용 고객사 (유통업자 경유 시 분리용).
  // null 이면 직거래로 간주되어 서버가 customerId 로 채워 반환함.
  endUserCustomerId?: number | null;
  endUserCustomerName?: string | null;
  siteId?: number | null;
  siteName?: string | null;
  siteRegion?: string | null;
  shipDate?: string | null;
  maintenancePeriodMonths?: number | null;
  maintenanceEndDate?: string | null;
  productQty?: number | null;
  notes?: string | null;
  status?: ProductStatus | null;
  cancelReason?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  parts?: ProductPartDto[] | null;
  options?: ProductOptionDto[] | null;
  labels?: ProductLabelDto[] | null;
  ownerInitial?: string | null;
  systemSerialNo?: string | null;
  // 직접납품 — true 면 백엔드가 저장 시 product_code 와 system_serial_no 를 NULL 처리한다.
  // 시리얼번호·라벨 없이 납품되는 건. 백엔드 ProductDto.isDirectDelivery(nullable Boolean) 거울.
  // 등록 payload(createServerProduct)·개별 수정 payload(updateServerProduct) 모두 Partial<ProductDto> 라 여기서 함께 전달됨.
  isDirectDelivery?: boolean | null;
  sourceFileName?: string | null;
  salesOwnerUserId?: number | null;
  salesOwnerName?: string | null;
  qcUserId?: number | null;
  qcUserName?: string | null;
  // Phase 3 — 조립 담당자
  assembleUserId?: number | null;
  assembleUserName?: string | null;
  // 납품 담당자(건당 1명) — PATCH /api/products/{id}/delivered-by 로 지정/해제.
  deliveredById?: number | null;
  deliveredByName?: string | null;
  // 납품완료를 실제로 누른 승인자(actor). 대리 승인 시 deliveredBy 와 달라 상세에 "OO 승인" 표시.
  deliveredConfirmedById?: number | null;
  deliveredConfirmedByName?: string | null;
  qcConfirmedAt?: string | null;
  // 서버 등록 5단계 — 납품 예정 담당자/일정 및 전이 시각 (백엔드 ProductDto append 필드 거울).
  // 주의: deliveryAssignee(납품 *예정* 담당자)와 deliveredById/Name(실제 납품 나간 사람)은 다른 개념. 둘 다 유지.
  deliveryAssigneeId?: number | null;
  deliveryAssigneeName?: string | null;
  deliveryScheduledDate?: string | null; // ISO date 'YYYY-MM-DD'
  deliveryAssignedAt?: string | null; // ISO datetime — DELIVERY_PENDING 전이 시각
  deliveredAt?: string | null; // ISO datetime — DELIVERED 전이 시각
  doneAt?: string | null; // ISO datetime — DONE 전이 시각
  // Phase 3 — 자산/개정 관리
  documentNo?: string | null;
  companyAssetTag?: string | null;
  revisionId?: number | null;
  isLatest?: 'Y' | 'N' | null;
  // Phase 2.5 — QC 스크립트 수집 핵심 3종
  mainboardSerialNo?: string | null;
  systemUuid?: string | null;
  // B안 — 수집 사양(JSON 문자열) + 수집 시각. 백엔드 ProductDto(collectedSpec, collectedSpecAt) 거울.
  // collectedSpec 은 CollectedSpec 을 JSON.stringify 한 문자열(또는 null). collectedSpecAt 은 ISO datetime.
  collectedSpec?: string | null;
  collectedSpecAt?: string | null;
  // 수집 사양 원문(드롭한 dmidecode/lspci txt 의 verbatim 텍스트). 백엔드 ProductDto.collectedSpecRaw(String) 거울.
  // "원본 txt 보기" 뷰어가 새 창에 그대로 렌더한다. 없으면 null → 버튼 미표시.
  collectedSpecRaw?: string | null;
  // (cancelReason 은 위 status 옆에 이미 선언되어 있음. 중복 선언 제거됨.)
  // 완본체(라벨 그룹 단위) PDF 첨부 — true 면 BOM 대신 PDF 한 장이 사양을 대체.
  isFinishedUnit?: boolean | null;
  finishedUnitPdfId?: number | null;
  finishedUnitPdfOriginalFileName?: string | null;
  // 추가 납품 — true 면 같은 그룹에 후속으로 SN 이 추가된 행. UI 에 "추가" 뱃지 표시.
  isAdditional?: boolean | null;
  // 배송 납품 — true 면 기술지원팀 방문 없이 배송으로 바로 납품완료된 건. UI 에 "배송" 뱃지 표시.
  deliveredByShipping?: boolean;
  // 납품 유형 & BMT 상태. deliveryType 미지정이면 서버가 SALE 로 채움.
  deliveryType?: DeliveryType | null;
  bmtStatus?: BmtStatus | null;
  bmtRecoveredDate?: string | null;
};

// PATCH /api/products/{id}/code 요청 바디.
// 백엔드 ProductCodeUpdateRequest 와 거울 (productCode: @NotBlank, max 100).
export interface ProductCodeUpdateRequest {
  productCode: string;
}

// PATCH /api/products/{id}/code 충돌(409) 응답 바디.
// 백엔드 ProductCodeConflictError 와 거울. 화면에서는 message(한글 완성문)만 써도 충분하다.
export interface ProductCodeConflictError {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
  requestedCode: string;
  conflictProductName: string | null;
  conflictCustomerName: string | null;
  conflictStatus: string; // 한글 라벨: 검수대기/완료/불량/취소/상태 미상
}

export type PurchaseOrderItemDto = {
  id?: number | null;
  purchaseOrderId: number;
  productId: number;
  orderQty?: number | null;
  unitPrice?: number | null;
  supplyAmount?: number | null;
  taxAmount?: number | null;
  totalAmount?: number | null;
  snapshotCode: string;
  snapshotName: string;
  snapshotSpec?: string | null;
  createdAt?: string | null;
};

export type PurchaseOrderDto = {
  id: number;
  orderNo: string;
  customerId: number;
  orderDate: string;
  deliveryDueDate?: string | null;
  status?: string | null;
  memo?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  items: PurchaseOrderItemDto[];
};

export type InventoryCatalogs = Record<ComponentCategory, PartDto[]>;

// V018 — 부품 카테고리 마스터. 화면에서 추가/수정/삭제 가능.
// code 는 part.category 값과 1:1 매칭. label/displayOrder/colorToken 은 자유 변경.
export type PartCategoryDefDto = {
  id: number;
  code: string;
  label: string;
  displayOrder: number;
  colorToken?: string | null;
  cableSubtype: boolean;
  deletedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type InventoryBundle = {
  source: SourceKind;
  apiBaseUrl: string;
  fetchedAt: string;
  customers: CustomerDto[];
  sites: SiteDto[];
  users: AppUserDto[];
  products: ProductDto[];
  purchaseOrders: PurchaseOrderDto[];
  catalogs: InventoryCatalogs;
  partCategories: PartCategoryDefDto[];
  errorMessage?: string;
};

// 서버 등록 단계 상태 머신 (백엔드 ProductStatus enum 거울).
// 정상 흐름: PENDING(QC대기) → COMPLETED(QC완료) → DELIVERY_PENDING(납품대기)
//           → IN_DELIVERY(납품중) → DELIVERED(납품완료, 최종). FAILED(불량)/CANCELED(취소)는 분기.
// DONE(완료)은 enum 에 잔존하나 흐름 UI 에서는 미사용.
export type ProductStatus =
  | 'PENDING'
  | 'COMPLETED'
  | 'DELIVERY_PENDING'
  | 'IN_DELIVERY'
  | 'DELIVERED'
  | 'DONE'
  | 'FAILED'
  | 'CANCELED';

// 납품 유형: 판매(SALE) / BMT(회수 대상 대여 장비)
export type DeliveryType = 'SALE' | 'BMT';
// BMT 장비 진행 상태: 납품중(DEPLOYED) / 회수(RECOVERED). SALE 이면 null.
export type BmtStatus = 'DEPLOYED' | 'RECOVERED';

export type ProductListItemDto = {
  id: number;
  productCode: string;
  productName: string;
  customerId: number;
  customerName: string;
  siteId: number | null;
  siteName: string | null;
  salesOwnerName: string | null;
  shipDate: string | null;
  productQty: number;
  status: ProductStatus;
  firstLabelCode: string | null;
  lastLabelCode: string | null;
};

export type SuggestionType = 'CUSTOMER' | 'SITE' | 'PRODUCT' | 'LABEL';

export type ProductSuggestionDto = {
  type: SuggestionType;
  id: number;
  label: string;
  subLabel: string | null;
  // PRODUCT / LABEL 타입에서만 채워짐. CUSTOMER / SITE 는 null.
  productCode?: string | null;
  // PRODUCT / LABEL 타입에서만 채워짐. CUSTOMER / SITE 는 null.
  systemSerialNo?: string | null;
};

// 백엔드 dto/UserRef.java 미러 — 경량 AppUser 참조(납품 추가 담당자 등).
export interface UserRef {
  id: number;
  name: string;
}

export type ProductGroupRow = {
  groupId: number;
  productName: string;
  customerId: number | null;
  customerName: string;
  siteId: number | null;
  siteName: string | null;
  shipDate: string | null; // 생산일
  // 납품일 — 백엔드 그룹 행(ProductGroupRow DTO)에 포함되지 않을 수 있음(미포함 시 undefined → '~' 처리).
  deliveryScheduledDate?: string | null;
  totalQty: number;
  productCount: number;
  labelStart: string | null;
  labelEnd: string | null;
  status: string | null;
  // 완본체(라벨 그룹 단위) — true 면 카드에 작은 '완본체' 배지 표시.
  isFinishedUnit?: boolean | null;
  // 납품 담당자(그룹 대표 1명) — 행 단위 필드의 그룹 집계값(MIN id / MAX userName).
  // 단일 행 그룹은 정확, 담당자가 섞인 그룹은 대표 1명만 노출.
  deliveredById?: number | null;
  deliveredByName?: string | null;
  // 납품완료 승인자(actor) 그룹 대표값. 대리 승인 시 deliveredBy 와 달라 "OO 승인" 표시.
  deliveredConfirmedById?: number | null;
  deliveredConfirmedByName?: string | null;
  // 그룹 내 is_additional=true 인 SN 개수. 0 이면 뱃지 미표시.
  additionalCount?: number | null;
  // 추가 납품 SN 범위 (별도 노출). null 이면 추가 분 없음.
  additionalLabelStart?: string | null;
  additionalLabelEnd?: string | null;
  // 납품 유형 & BMT 상태 (그룹 단위로 균일). BMT 만 bmtStatus/회수일 채워짐.
  deliveryType?: DeliveryType | null;
  bmtStatus?: BmtStatus | null;
  bmtRecoveredDate?: string | null;
  // 납품 추가 담당자 명단(그룹 대표 product 기준, 그룹 단위 균일). 없으면 빈 배열.
  additionalAssignees: UserRef[];
};

/**
 * QC 대기 묶음에 속한 SN(제품) 한 건 — 부분 QC 처리용.
 * 백엔드 QcPendingLabelDto 를 필드 단위로 미러.
 */
export type QcPendingLabel = {
  productId: number;
  productCode: string;
  systemSerialNo?: string | null;
};

/**
 * 이번 주 QC 확인할 묶음 1건 (생산팀 대시보드 박스).
 * 백엔드 QcPendingGroupDto (GET /api/products/qc-pending) 를 필드 단위로 미러.
 * status=PENDING & 이번 주 shipDate 인 QC대기 묶음.
 */
export type QcPendingGroup = {
  groupId: number;
  productName: string;
  customerId: number;
  customerName: string;
  siteId: number;
  siteName: string;
  shipDate: string;
  totalQty: number;
  productCount: number;
  qcUserId: number | null;
  qcUserName: string | null;
  assembleUserName: string | null;
  productIds: number[];
  // 이 묶음의 QC대기 SN 목록 (부분 처리용). 펼치면 SN별 체크박스로 표시.
  labels: QcPendingLabel[];
};

/**
 * 주간 작업 보드 SN(제품) 한 건 — 조립/QC 마일스톤을 독립으로 담는다.
 * 백엔드 WeeklyBoardLabelDto 를 필드 단위로 미러(순서·nullable 동일).
 * 새 상태 개념 없음: 조립전=둘 다 false, 조립완료=assembled, QC완료=qcDone.
 */
export type WeeklyBoardLabel = {
  productId: number;
  productCode: string;
  systemSerialNo: string | null;
  assembled: boolean;           // 조립완료 여부(assembleUserName != null)
  assembleUserName: string | null;
  assembledAt: string | null;   // ISO datetime
  qcDone: boolean;              // QC완료 여부(qcConfirmedAt != null)
  qcUserName: string | null;
  qcConfirmedAt: string | null; // ISO datetime
};

/**
 * 이번 주(월~일, shipDate 기준) 주간 작업 보드 묶음 1건.
 * 백엔드 WeeklyBoardGroupDto (GET /api/products/weekly-board) 를 필드 단위로 미러.
 * QcPendingGroup 과 그룹 키는 같지만, qcUser/assembleUserName/productIds 가 없고
 * 대신 labels 가 SN별 조립/QC 상태를 모두 담는다.
 */
export type WeeklyBoardGroup = {
  groupId: number;
  productName: string;
  customerId: number | null;
  customerName: string;         // 없으면 "고객사 미지정"
  siteId: number | null;
  siteName: string | null;
  shipDate: string | null;      // ISO date 'YYYY-MM-DD'
  totalQty: number;
  productCount: number;
  labels: WeeklyBoardLabel[];
};

export type BomPartInfo = {
  productPartId: number;
  partId: number;
  category: string;
  partName: string;
  quantity: number;
};

export type LabelInfo = {
  productId: number;
  productCode: string | null;
  systemSerialNo: string | null;
  specGroupNo?: number | null;
  // 추가 납품으로 들어온 행. UI 에 [추가] 마크 표시.
  isAdditional?: boolean | null;
  // 부품 직접 납품 행. productCode 가 null 이며, SN 대신 "부품 직접 납품" 배지로 표시. 백엔드 LabelInfo.isDirectDelivery(Boolean) 거울.
  isDirectDelivery?: boolean | null;
  // QC문서(수집 사양 txt)가 업로드된 행이면 true. 백엔드 LabelInfo.hasQcDocument(boolean) 거울.
  // 드롭존을 "업로드 완료" 상태로 표시하는 판정에 사용.
  hasQcDocument?: boolean;
};

export type SpecGroupSummary = {
  specGroupNo: number;
  quantity: number;
  labelStart: string | null;
  labelEnd: string | null;
  bom: BomPartInfo[];
};

// 납품 캘린더 드래그앤드롭 분할 이동 — 선택 SN 들의 납품예정일(deliveryScheduledDate)을 일괄 변경.
// shipDate(생산일)는 product_code 자동채번 기준이라 불변; 예정일만 이동. PATCH /api/products/delivery-scheduled-date 미러. newDate 는 'YYYY-MM-DD'.
export type ProductDeliveryScheduledDateBatchRequest = {
  productIds: number[];
  newDate: string;
};

// 위 요청 응답 미러. movedCount=실제 이동 대수, skippedCount=납품완료라 제외된 대수.
export type ProductDeliveryScheduledDateBatchResponse = {
  movedCount: number;
  skippedCount: number;
};

export type ProductGroupDetail = {
  productName: string;
  manufacturerName: string;
  customerId: number;
  customerName: string;
  siteId: number | null;
  siteName: string | null;
  siteRegion: string | null;
  shipDate: string | null; // 생산일
  // 납품일 — 백엔드 그룹 상세에 포함되지 않을 수 있음(미포함 시 undefined).
  deliveryScheduledDate?: string | null;
  totalQty: number;
  salesOwnerUserId: number | null;
  salesOwnerName: string | null;
  qcUserId: number | null;
  qcUserName: string | null;
  // QC 확인 시점(ISO datetime). qcUserName 과 같은 행에서 옴. 백엔드 ProductGroupDetail.qcConfirmedAt 미러.
  qcConfirmedAt?: string | null;
  // 조립자 / 납품자(기술지원팀) — 그룹 대표값. 백엔드 그룹 상세에 포함.
  // assembledAt: "가장 최근 조립된 SN" 의 조립 시점(ISO datetime). 조립자 이름과 같은 행에서 옴.
  assembleUserId?: number | null;
  assembleUserName?: string | null;
  assembledAt?: string | null;
  deliveredById?: number | null;
  deliveredByName?: string | null;
  // 납품완료 승인자(actor) 그룹 대표값. 대리 승인 시 deliveredBy 와 달라 "OO 승인" 표시.
  deliveredConfirmedById?: number | null;
  deliveredConfirmedByName?: string | null;
  // 납품 추가 담당자 명단(그룹 전체 담당자 = 주담당 + 이 리스트). 없으면 빈 배열.
  additionalAssignees: UserRef[];
  memo: string | null;
  hasMixedSpecs?: boolean | null;
  specVariantCount?: number | null;
  specGroups?: SpecGroupSummary[];
  representativeBom: BomPartInfo[];
  labels: LabelInfo[];
  // 완본체(라벨 그룹 단위) PDF 첨부. isFinishedUnit=true 면 BOM 대신 PDF 표시.
  isFinishedUnit?: boolean | null;
  finishedUnitPdfId?: number | null;
  finishedUnitPdfOriginalFileName?: string | null;
  // 배송 처리(업체 직접 발송) 여부 — 그룹 SN 이 배송으로 납품완료됐으면 true. "탁송 완료" 표기용.
  deliveredByShipping?: boolean | null;
};

export type PartSerialInfo = {
  category: string | null;
  slotName: string | null;
  partName: string | null;
  serialNo: string | null;
};

export type SystemDetail = {
  productId: number;
  productCode: string | null;
  systemSerialNo: string | null;
  partSerials: PartSerialInfo[];
  // B안 — 수집 사양. 백엔드 SystemDetail DTO(collectedSpec, collectedSpecAt) 거울.
  // system-detail 응답에 포함되면 서버 상세 펼침 영역에서 "수집 사양" 섹션을 렌더.
  // 백엔드가 아직 미반영이면 undefined → 안전하게 미표시.
  collectedSpec?: string | null;
  collectedSpecAt?: string | null;
  // 수집 사양 원문(verbatim txt). 백엔드 SystemDetail.collectedSpecRaw(String|null) 거울.
  // 있으면 "원본 txt 보기" 버튼을 노출해 새 창으로 원문을 보여준다. 없으면 버튼 미표시.
  collectedSpecRaw?: string | null;
  // 원문 파일명(드롭 시 file.name). 뷰어 창 제목/헤더 표기용. 백엔드 미반영 시 드롭 직후에만 채워질 수 있음.
  sourceFileName?: string | null;
  // 제품 단계(상태). 백엔드 SystemDetail DTO(status: ProductStatus enum 문자열, 예 "DELIVERY_PENDING") 거울.
  // 서버 상세 펼침 요약에서 단계 칩(StatusPill)으로 표시. 미반영이면 undefined → 항목 생략.
  status?: ProductStatus | null;
};

export type ProductSearchParams = {
  q?: string;
  customerId?: number;
  siteId?: number;
  productId?: number;
  startDate?: string; // 생산일(shipDate) 범위 시작
  endDate?: string; // 생산일(shipDate) 범위 끝
  deliveryStartDate?: string; // 납품일(deliveryScheduledDate) 범위 시작
  deliveryEndDate?: string; // 납품일(deliveryScheduledDate) 범위 끝
  registeredStartDate?: string; // 등록일(createdAt) 범위 시작 yyyy-MM-dd
  registeredEndDate?: string; // 등록일(createdAt) 범위 끝 yyyy-MM-dd (endDate inclusive)
  status?: ProductStatus;
  // 다중 상태 필터(OR). 지정 시 각 값을 반복 쿼리파라미터 statuses= 로 보낸다. 백엔드 ProductSearchRequest.statuses(List) 미러.
  statuses?: ProductStatus[];
  deliveryType?: DeliveryType;
  bmtStatus?: BmtStatus;
  deliveredById?: number; // 서버측 담당자(deliveredByUser) 필터 — 백엔드 ProductSearchRequest.deliveredById 미러
  page?: number;
  size?: number;
  sort?: string;
};

export type PageResponse<T> = {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

// 로그인 이력 — 백엔드 dto/LoginLogDto.java 미러.
// 모든 필드 NOT NULL(엔티티 NOT NULL). loginAt 은 오프셋 없는 ISO LocalDateTime("2026-06-25T10:00:00").
export interface LoginLogDto {
  id: number;
  userId: number;
  loginId: string;
  userName: string;
  loginAt: string;
}

// 사용자별 로그인 요약(마스터 목록) — 백엔드 dto/LoginUserSummaryDto.java 미러.
// GET /api/login-logs/users 는 PageResponse 가 아니라 LoginUserSummary[] 배열로 내려오며,
// 이미 정렬됨(lastLoginAt DESC NULLS LAST, 동률 시 userName ASC) → 프론트 재정렬 불필요.
// role/status 는 AppUserRole/AppUserStatus 유니온이 백엔드 enum 과 정확히 일치해 재사용.
// lastLoginAt 은 미로그인 사용자 시 null(이 경우 loginCount=0).
export interface LoginUserSummary {
  userId: number;
  loginId: string;
  userName: string;
  role: AppUserRole;
  status: AppUserStatus;
  lastLoginAt: string | null;
  loginCount: number;
}

// 활동 기록 — 백엔드 dto/ActivityLogDto.java 미러. ADMIN 전용 GET /api/activity-logs.
// actorId/actorName 은 비대화형(TXT import 등) 기록 시 null. action 은 ActivityAction enum 이름.
// linkType 은 클릭 대상 화면 키('my_tasks'|'as_management'|'issue_management'), linkRef 는 대상 id 문자열.
export interface ActivityLogDto {
  id: number;
  actorId: number | null;
  actorName: string | null;
  action: string;
  summary: string;
  linkType: string | null;
  linkRef: string | null;
  createdAt: string;
}

// 납품 이력 검색 전용 응답 — PageResponse + 매칭 전체 SUM(productQty).
// 카드 카운트(N건/페이지) 와는 별개로, "검색 조건 전체"의 시스템 총 대수를 한 줄 요약으로 노출.
export type ProductSearchPageResponse = PageResponse<ProductGroupRow> & {
  totalSystemCount: number;
};

export type PartLine = {
  key: string;
  label: string;
  value: string;
  quantity: number;
  category: 'core' | 'option';
};

export type DeliveryRecord = {
  key: string;
  orderId: number;
  orderNo: string;
  customerId: number;
  customerName: string;
  orderDate: string;
  deliveryDueDate?: string | null;
  status?: string | null;
  memo?: string | null;
  productId: number;
  productCode: string;
  productName: string;
  manufacturerName: string;
  orderQty: number;
  totalAmount: number;
  snapshotCode: string;
  snapshotName: string;
  snapshotSpec?: string | null;
  parts: PartLine[];
};

export type MonthlyOutboundPoint = {
  month: number;
  label: string;
  currentYear: number;
  previousYear: number;
  delta: number;
};

export type DashboardTopCustomer = {
  name: string;
  qty: number;
};

export type DashboardRecentDelivery = {
  productId: number;
  productCode: string;
  productName: string;
  customerName: string;
  manufacturerName: string;
  orderDate: string | null;
  orderQty: number;
  status?: string | null;
  siteName?: string | null;
  siteRegion?: string | null;
  // 납품 담당자(건당 1명) — null 이면 미지정.
  deliveredById?: number | null;
  deliveredByName?: string | null;
};

export type DashboardSummaryDto = {
  currentYear: number;
  currentMonth?: number;
  totalAsRequestCount?: number;
  currentMonthAsRequestCount?: number;
  asExpiringThisMonthCount?: number;
  // 미회수 BMT 장비 수 (deliveryType=BMT & bmtStatus=DEPLOYED & status<>FAILED) — 백엔드 long 미러.
  bmtPendingRecoveryCount?: number;
  monthlyPoints: MonthlyOutboundPoint[];
  topCustomers: DashboardTopCustomer[];
  monthlyTopCustomers?: DashboardTopCustomer[];
  // 최근 3달 고객사별 납품 대수 TOP — "가람정보기술/타래/나래소프트" 같은 분기 거래량 상위.
  quarterlyTopCustomers?: DashboardTopCustomer[];
  recentDeliveries: DashboardRecentDelivery[];
};

// PATCH /api/products/group/additional-assignees 요청 바디.
// 백엔드 dto/ProductGroupAdditionalAssigneesRequest.java 미러.
// 그룹(customerId/shipDate/productName/siteId)의 추가 담당자 set 을 교체.
export interface ProductGroupAdditionalAssigneesRequest {
  customerId: number;
  shipDate: string; // "yyyy-MM-dd"
  productName: string;
  siteId: number | null;
  assigneeUserIds: number[]; // null/빈 배열이면 전체 해제
}

// PATCH /api/products/group/assemble-user 요청 바디.
// 백엔드 dto/ProductGroupAssembleUserRequest.java 미러.
// 그룹(customerId/shipDate/productName/siteId) 전체의 조립 담당자(생산팀)를 한 번에 지정/변경/해제.
// assembleUserId 가 null 이면 그룹 전체 조립자 해제. 5단계 상태머신과 무관(전이/알림 없음).
export interface ProductGroupAssembleUserRequest {
  customerId: number;
  shipDate: string; // "yyyy-MM-dd"
  productName: string;
  siteId: number | null;
  assembleUserId: number | null; // null 이면 전체 해제
}

// GET /api/dashboard/engineer 응답 — 엔지니어 대시보드.
// 백엔드 EngineerDashboardSummaryDto record 거울.
export interface EngineerDashboardSummary {
  // 납품 단계 카드: *Count = 총대수(SUM(productQty)), *GroupCount = 계약건수(납품이력과 동일한 묶음 수)
  deliveryPendingCount: number; // 납품대기 총대수 — 이번 주(월~일) 납품일 기준
  deliveryPendingGroupCount: number; // 납품대기 계약건수(묶음)
  inDeliveryCount: number; // 납품중 총대수 — status=IN_DELIVERY, 이번 주
  inDeliveryGroupCount: number; // 납품중 계약건수(묶음)
  asRequestCount: number; // A/S 접수 전체 건수
  bmtPendingRecoveryCount: number; // BMT 회수 대상(미회수) 대수
  deliveredCount: number; // 납품완료 총대수 — 이번 주
  deliveredGroupCount: number; // 납품완료 계약건수(묶음)
  todayDeliveryCount: number; // 오늘 납품 총대수 = status∈(DELIVERY_PENDING,IN_DELIVERY) AND shipDate=오늘
  todayDeliveryGroupCount: number; // 오늘 납품 계약건수(묶음)
  registeredTodayCount: number; // 오늘 등록한 서버 총대수 = SUM(productQty) WHERE createdAt=오늘 (FAILED 제외)
  monthlySchedule: EngineerDeliverySchedule[];
}

// 달력 일정 카드 1건 — 백엔드 EngineerDeliveryScheduleDto record 거울.
export interface EngineerDeliverySchedule {
  productId: number;
  productCode: string;
  productName: string;
  customerName: string | null;
  siteName: string | null; // 납품처명 — 달력 칩 윗줄(거래처·지역)용
  siteRegion: string | null; // 납품처 지역
  assigneeId: number | null;
  assigneeName: string | null;
  deliveryDate: string | null; // 'YYYY-MM-DD' — 제품의 납품일(deliveryScheduledDate)
  status: ProductStatus;
  // 추가 담당자 수(주담당 제외) — 달력 칩 "첫 담당자 외 N명" 배지용.
  additionalAssigneeCount: number;
  // 추가 담당자 전체 명단 — 칩 클릭 상세에서 "누가 나갔는지" 표시.
  additionalAssignees: UserRef[];
}

// 주간 캘린더 메모 — 백엔드 dto/CalendarMemoDto.java 미러(병렬 구현 계약).
// GET /api/calendar-memos?startDate&endDate → CalendarMemoDto[]
// POST /api/calendar-memos {memoDate, content} / DELETE /api/calendar-memos/{id}
export interface CalendarMemoDto {
  id: number;
  memoDate: string; // 'YYYY-MM-DD'
  content: string;
  // 작성자 탈퇴 시 FK ON DELETE SET NULL 로 null 가능(백엔드 CalendarMemoDto 와 동일 계약).
  authorUserId?: number | null;
  authorName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AsStatus = 'RECEIVED' | 'COMPLETED';

export type AsServiceType = 'INBOUND' | 'FIELD_VISIT' | 'GENERAL';

// 백엔드 dto/HandlerRef.java 미러 — A/S 추가 담당자(AppUser) 참조.
export type HandlerRef = {
  userId: number;
  userName: string;
};

// 백엔드 dto/AsProductRef.java 미러 — 하나의 A/S 건에 연결된 납품 서버 참조.
export type AsProductRef = {
  productId: number;
  productCode?: string | null;
  productName?: string | null;
  systemSerialNo?: string | null;
  customerName?: string | null;
  siteName?: string | null;
  shipDate?: string | null;
};

export type AsRequestDto = {
  id: number;
  // 자유 텍스트 접수 건은 product 가 null → product 관련 필드가 전부 null 로 내려온다.
  productId?: number | null;
  productCode?: string | null;
  productName?: string | null;
  systemSerialNo?: string | null;
  // 동일 증상으로 묶인 전체 납품 서버. productId/productName 등은 대표 서버 하위 호환 필드.
  linkedProducts: AsProductRef[];
  // 제품 미지정(자유 접수) 시 표시할 자유 입력 정보. productId 가 null 일 때의 폴백.
  freeProductInfo?: string | null;
  customerId?: number | null;
  customerName?: string | null;
  siteId?: number | null;
  siteName?: string | null;
  siteRegion?: string | null;
  // A/S 접수 당시 저장한 작업 위치. 기존 A/S 는 null 일 수 있으며 siteName 으로 폴백 표시한다.
  deliveryLocation?: string | null;
  issueSummary: string;
  status: AsStatus;
  handledById: number;
  handledByName: string;
  resolvedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  // AS04 — 영업 정보
  salesUserId?: number | null; // AS 건 영업담당자 AppUser id
  salesUserName?: string | null; // 응답 전용(AppUser.userName)
  // Phase 3 — 처리 유형
  serviceType?: AsServiceType | null;
  siteContactId?: number | null;
  // AS04 — 접수 시 선택한 고객사 담당자 id(자유입력이면 null)
  customerContactId?: number | null;
  // 연결된 고객사 담당자(CustomerContact)에서 파생. 미연결이면 null. AsRequestDto.java 미러.
  customerContactName?: string | null;
  customerContactPhone?: string | null;
  customerContactPosition?: string | null;
  siteContactName?: string | null;
  siteContactPhone?: string | null;
  siteContactPosition?: string | null;
  inboundAt?: string | null;
  visitDate?: string | null;
  workReport?: string | null;
  // 추가 담당자(여러 명). 주 담당자(handledById/handledByName)와 별개.
  // 백엔드는 항상 배열 반환(없으면 [], null 아님).
  additionalHandlers: HandlerRef[];
  // 연결된 제품의 조립자/QC 파생 필드(자유 접수면 null). AsRequestDto.java 미러.
  assembleUserId?: number | null;
  assembleUserName?: string | null;
  qcUserId?: number | null;
  qcUserName?: string | null;
  // 연결된 제품 그룹의 생산일(shipDate). 납품 상세(GroupDetailModal) 그룹키 구성용.
  // 자유 접수/정보 부족이면 null. AsRequestDto.java 미러(LocalDate→ISO 'YYYY-MM-DD').
  shipDate?: string | null;
  // 처리자(주 담당)가 변경된 진행 중 건이면 "이전이름 → 새이름". 완료되면 null. AsRequestDto.java 미러.
  recentHandlerChange?: string | null;
  // 그 변경을 실행한 사람 이름·시각(ISO). change 가 null 이면 함께 null. AsRequestDto.java 미러.
  recentHandlerChangeBy?: string | null;
  recentHandlerChangeAt?: string | null;
  // 이 건을 등록한 사람 이름(접수 시점의 로그인 사용자). 담당자(handledByName)와 별개.
  // V076 컬럼 + 활동 기록 백필 → 그 도입(2026-07-20) 이전 건은 null(화면에서 채움). AsRequestDto.java 미러.
  createdByName?: string | null;
  // 작성자의 사용자 id — '본인 여부'를 이름 대신 id 로 판정(동명이인 대비).
  createdByUserId?: number | null;
  // 소속 기술지원 케이스 번호(enterprise_support_ticket, scope=TERATEC). AsRequestDto.java 미러.
  ticketId?: number | null;
};

export type AsRequestAttachmentDto = {
  id: number;
  asRequestId: number;
  originalFileName: string;
  contentType: string;
  fileSize: number;
  url: string;
  createdAt?: string | null;
};

// 백엔드 dto/AsRequestModificationLogDto.java 미러 (A/S 수정 이력 = 감사 로그).
export type AsRequestModificationLogDto = {
  id: number;
  modifiedByUserId: number | null;
  modifiedByUserName: string | null;
  changeSummary: string; // 여러 변경은 '\n' 로 구분된 한 문자열
  createdAt: string; // ISO LocalDateTime (다른 DTO와 동일 직렬화)
};

// 백엔드 dto/EnterpriseAsRequestModificationLogDto.java 미러 (엔터프라이즈 A/S 수정 이력 = 감사 로그).
// 일반 AsRequestModificationLogDto 와 필드 시그니처 100% 동일.
export type EnterpriseAsRequestModificationLogDto = {
  id: number;
  modifiedByUserId: number | null;
  modifiedByUserName: string | null;
  changeSummary: string; // 여러 변경은 '\n' 로 구분된 한 문자열
  createdAt: string; // ISO LocalDateTime (다른 DTO와 동일 직렬화)
};

// ── 이슈 관리(Issue Management) ──────────────────────────────────────────────
// A/S(AsRequest) 를 거울삼아 As→Issue 복제. 베이스 경로 /api/issue-requests.
// 백엔드 계약 1:1 미러. A/S 대비 차이:
//  - status 2단계(OPEN/DONE), category 신규(nullable), serviceType/inboundAt/visitDate 없음.

// 이슈 상태 — 활성(OPEN) / 해결(DONE). 백엔드 IssueStatus enum 과 1:1.
export type IssueStatus = 'OPEN' | 'DONE';

// 이슈 분류 — 하드웨어/소프트웨어/BIOS/네트워크/기타. 미지정(null) 허용.
export type IssueCategory = 'HARDWARE' | 'SOFTWARE' | 'BIOS' | 'NETWORK' | 'ETC';

// 백엔드 dto/IssueRequestDto.java 미러 — GET/POST/PATCH 응답 본문.
// HandlerRef 는 A/S 와 공유(기존 타입 재사용).
export type IssueRequestDto = {
  id: number;
  // 자유 텍스트 등록 건은 product 가 null → product 관련 필드가 전부 null.
  productId: number | null;
  productCode: string | null;
  productName: string | null;
  // 연결 제품의 생산일(shipDate) 파생. 자유 등록/정보 부족이면 null. LocalDate(yyyy-MM-dd).
  shipDate: string | null;
  systemSerialNo: string | null;
  // 제품 미지정 시 자유 입력 정보. productId 가 null 일 때 폴백.
  freeProductInfo: string | null;
  customerId: number | null;
  customerName: string | null;
  siteId: number | null;
  siteName: string | null;
  siteRegion: string | null;
  issueSummary: string;
  status: IssueStatus;
  // ★ A/S 에 없던 신규 필드. 미지정 가능(null).
  category: IssueCategory | null;
  handledById: number | null;
  handledByName: string | null;
  // ★ 사용자가 등록 시점에 설정/수정하는 등록일(YYYY-MM-DD). 미설정이면 null → 표시는 createdAt 폴백.
  issueDate: string | null; // LocalDate yyyy-MM-dd
  resolvedAt: string | null; // LocalDateTime ISO
  createdAt: string; // LocalDateTime ISO
  updatedAt: string; // LocalDateTime ISO
  salesUserId: number | null;
  salesUserName: string | null;
  // 연결 제품의 조립자/QC 파생(자유 등록이면 null).
  assembleUserId: number | null;
  assembleUserName: string | null;
  qcUserId: number | null;
  qcUserName: string | null;
  siteContactId: number | null;
  customerContactId: number | null;
  customerContactName: string | null;
  customerContactPhone: string | null;
  customerContactPosition: string | null;
  siteContactName: string | null;
  siteContactPhone: string | null;
  siteContactPosition: string | null;
  workReport: string | null;
  // 추가 담당자(여러 명). 백엔드는 항상 배열 반환(없으면 [], null 아님). HandlerRef 공유.
  additionalHandlers: HandlerRef[];
  // 이 건을 등록한 사람 이름(등록 시점의 로그인 사용자). 담당자(handledByName)와 별개 —
  // handledBy 는 등록 시 담당자를 고르면 그 사람이라 작성자와 다를 수 있다.
  // V076 컬럼 + 활동 기록 백필 → 그 도입(2026-07-20) 이전 건은 null(화면에서 채움). IssueRequestDto.java 미러.
  createdByName?: string | null;
  // 작성자의 사용자 id — '본인 여부'를 이름 대신 id 로 판정(동명이인 대비).
  createdByUserId?: number | null;
};

// 백엔드 dto/IssueRequestAttachmentDto.java 미러. ★ 부모 키는 issueRequestId(A/S 의 asRequestId 아님).
export type IssueRequestAttachmentDto = {
  id: number;
  issueRequestId: number;
  originalFileName: string;
  contentType: string;
  fileSize: number;
  url: string; // "/api/issue-requests/attachments/{id}/content"
  createdAt: string;
};

// 백엔드 dto/IssueRequestModificationLogDto.java 미러 (이슈 수정 이력 = 감사 로그).
export type IssueRequestModificationLogDto = {
  id: number;
  modifiedByUserId: number | null;
  modifiedByUserName: string | null;
  changeSummary: string; // 여러 변경은 '\n' 로 구분된 한 문자열
  createdAt: string; // ISO LocalDateTime
};

export type IssueRequestCreateRequest = {
  // 백엔드: productId 또는 freeProductInfo 중 최소 1개 필수(@AssertTrue). 둘 다 없으면 400.
  productId?: number | null;
  issueSummary: string; // @NotBlank, max 500
  freeProductInfo?: string | null; // max 255
  // ★ 신규. 생략/null = 미지정.
  category?: IssueCategory | null;
  // ★ 등록일(YYYY-MM-DD). 생략/null = 백엔드가 오늘로 처리.
  issueDate?: string | null; // LocalDate yyyy-MM-dd
  siteContactId?: number | null;
  customerContactId?: number | null;
  siteContactName?: string | null; // max 100
  siteContactPhone?: string | null; // max 50
  siteContactPosition?: string | null; // max 100
  workReport?: string | null;
  // null 이면 로그인 사용자가 처리자.
  handledById?: number | null;
  salesUserId?: number | null;
  // 추가 담당자 AppUser id 목록. 생략/빈 배열 허용(추가 담당자 없음).
  additionalHandlerUserIds?: number[] | null;
  // 백엔드 미러: @Size(max=64). TimeTree 출장 보고에서 이슈 접수 시 원본 일정 uuid.
  // 있으면 백엔드가 handled 기록 → 출장 보고 목록에서 해당 일정 제외. 생략/null = 일반 이슈.
  timetreeEventUuid?: string | null;
};

export type IssueRequestUpdateRequest = {
  // 전부 optional/부분 업데이트.
  issueSummary?: string;
  status?: IssueStatus;
  // ★ null=변경 안 함(해제 미지원, A/S serviceType 패턴). 값 = 교체.
  category?: IssueCategory;
  // ★ 등록일(YYYY-MM-DD). 생략 = 변경 안 함, 값 = 교체.
  issueDate?: string | null; // LocalDate yyyy-MM-dd
  // status 자동전환: DONE 으로 바꾸면 resolvedAt 자동 now(명시값 우선), DONE 이 아니면 resolvedAt=null.
  resolvedAt?: string; // LocalDateTime
  productId?: number; // 대상 제품 교체
  freeProductInfo?: string;
  siteContactId?: number;
  customerContactId?: number;
  siteContactName?: string;
  siteContactPhone?: string;
  siteContactPosition?: string;
  workReport?: string;
  handledById?: number;
  // ★ 영업담당자 3-state(백엔드 Jackson Optional):
  //  - 키 생략(undefined) → 변경 안 함(기존 유지)
  //  - null              → 영업담당자 해제
  //  - id                → 교체
  // 주의: 유지하려면 body 에서 키 자체를 빼야 한다(undefined 는 JSON.stringify 시 키 제거).
  salesUserId?: number | null;
  // 추가 담당자 3-state: null=유지 / []=전체 해제 / [id,...]=set replace.
  additionalHandlerUserIds?: number[] | null;
};

// 백엔드 dto/TimeTreeScheduleDto.java 미러
export interface TimeTreeScheduleDto {
  eventUuid: string; // TimeTree 이벤트 uuid (AS접수 시 되돌려 보내 처리완료 표시)
  date: string; // 'YYYY-MM-DD'
  rawTitle: string;
  customerText: string | null;
  matchedCustomerId: number | null;
  matchedCustomerName: string | null;
  workSummary: string;
  companions: string[];
}

export type AsRequestCreateRequest = {
  // 백엔드: productId 또는 freeProductInfo 중 최소 1개 필수(@AssertTrue). 둘 다 없으면 400.
  productId?: number | null;
  // 동일 증상으로 한 번에 연결할 납품 서버 id 목록. 첫 항목이 대표 서버가 된다.
  productIds?: number[] | null;
  issueSummary: string;
  // 제품을 모를 때 자유 텍스트로 접수(서버 시리얼/정보 등). max 255.
  freeProductInfo?: string | null;
  // 제품의 납품 사이트가 있으면 자동 입력, 없으면 직접 입력하는 A/S 작업 위치. max 200.
  deliveryLocation?: string | null;
  // Phase 3 (all optional; 서비스 유형별 필수 검증은 서버에서)
  serviceType?: AsServiceType | null;
  siteContactId?: number | null;
  siteContactName?: string | null;
  siteContactPhone?: string | null;
  siteContactPosition?: string | null;
  inboundAt?: string | null;
  visitDate?: string | null;
  workReport?: string | null;
  // 출장 엔지니어. null 이면 접수자가 그대로 처리자.
  handledById?: number | null;
  // 추가 담당자 AppUser id 목록. 생략/빈 배열 허용(추가 담당자 없음).
  additionalHandlerUserIds?: number[];
  // AS04 — 선택한 고객사 담당자 id. 자유입력이면 생략/null.
  // 고객사 담당자를 골랐으면 customerContactId 와 함께 스냅샷 3종(name/phone/position)도 채워 보낼 것(스냅샷이 진실).
  customerContactId?: number | null;
  // AS04 — AS 건 영업담당자 id. 생략/null = 미지정.
  salesUserId?: number | null;
  // 출처 TimeTree 이벤트 uuid. 내 일정 카드에서 접수하면 채워져 처리완료 표시용으로 저장됨.
  timetreeEventUuid?: string | null;
  // 이어서 접수할 케이스 번호. null/생략 = 새 케이스 발행. 없는 번호면 400.
  ticketId?: number | null;
};

export type AsRequestUpdateRequest = {
  issueSummary?: string | null;
  status?: AsStatus | null;
  resolvedAt?: string | null;
  // 대상 제품 교체. 주면 그 제품으로 연관 변경(없는 id → 404). null=변경 안 함.
  productId?: number | null;
  // 기존 A/S 건에 누적 추가할 납품 서버 id 목록.
  addProductIds?: number[] | null;
  // 기존 A/S 건에서 연결 해제할 납품 서버 id 목록.
  removeProductIds?: number[] | null;
  // 자유 접수 정보 갱신. null=변경 안 함.
  freeProductInfo?: string | null;
  // 작업 위치 갱신. undefined/null=변경 안 함, 빈 문자열=저장값 비움.
  deliveryLocation?: string | null;
  // Phase 3 (all optional)
  serviceType?: AsServiceType | null;
  siteContactId?: number | null;
  siteContactName?: string | null;
  siteContactPhone?: string | null;
  siteContactPosition?: string | null;
  inboundAt?: string | null;
  visitDate?: string | null;
  workReport?: string | null;
  handledById?: number | null;
  // 추가 담당자 변경(3-state):
  //  - 키 생략(undefined)/null → 변경 안 함(기존 유지)
  //  - []                     → 추가 담당자 전체 해제
  //  - [id, ...]              → 그 id 들로 집합 통째 교체(set replace)
  additionalHandlerUserIds?: number[] | null;
  // AS04 — 고객사 담당자 id. null/생략 = 변경 안 함. 값 = 교체.
  customerContactId?: number | null;
  // AS04 — AS 건 영업담당자 (3-state, 백엔드는 Jackson Optional 로 구현):
  //  - 키 생략(undefined) → 변경 안 함(기존 유지)
  //  - null              → 영업담당자 해제
  //  - id                → 그 직원으로 교체(미존재 id → 404)
  // 주의: 유지하려면 body 에서 키 자체를 빼야 한다(undefined 는 JSON.stringify 시 키 제거).
  salesUserId?: number | null;
};

// ── Phase 3 — 제품 개정 이력 & 취소 ──────────────────────────

export type ProductRevisionCreateRequest = {
  // 변경할 필드만 채워 보내면 나머지는 원본에서 승계됨
  productName?: string | null;
  manufacturerName?: string | null;
  customerId?: number | null;
  // 최종 실사용 고객사. null 이면 매출처(customer)와 동일 처리.
  endUserCustomerId?: number | null;
  siteId?: number | null;
  salesOwnerUserId?: number | null;
  qcUserId?: number | null;
  assembleUserId?: number | null;
  shipDate?: string | null;
  productQty?: number | null;
  notes?: string | null;
  status?: ProductStatus | null;
  systemSerialNo?: string | null;
  mainboardSerialNo?: string | null;
  systemUuid?: string | null;
  sourceFileName?: string | null;
  companyAssetTag?: string | null;
  // null=원본 BOM 승계, []=BOM 비움, 값=완전 교체
  parts?: ProductPartDto[] | null;
  changeReason?: string | null;
};

export type ProductCancelRequest = {
  cancelReason: string;
};

// PATCH /api/products/{productCode}/hardware-serials 요청 거울.
// 상태를 바꾸지 않고 시스템 식별키(systemSerialNo/mainboardSerialNo/systemUuid)와
// 부품 시리얼(serials[])만 채운다(멱등). QC 스펙 txt 드롭으로 호출.
export type HardwareSerialEntry = {
  category: string;
  hardwareSerialNo: string;
  slotPosition?: string | null;
  deviceName?: string | null;
  companyAssetTag?: string | null;
};

export type HardwareSerialsRequest = {
  systemSerialNo?: string | null;
  mainboardSerialNo?: string | null;
  systemUuid?: string | null;
  sourceFileName?: string | null;
  // 수집 사양(B안) — parseInventorySpec 가 만든 CollectedSpec 을 JSON.stringify 한 문자열.
  // 백엔드 QcSerialsRequest.collectedSpec(String) 거울. 값이 있으면 product.collectedSpec 에 verbatim 저장.
  collectedSpec?: string | null;
  // 수집 사양 원문(드롭한 txt 파일의 verbatim 텍스트). 백엔드 QcSerialsRequest.collectedSpecRaw(String) 거울.
  // 값이 있으면 product.collectedSpecRaw 에 verbatim 저장 → 추후 "원본 txt 보기" 뷰어 소스.
  collectedSpecRaw?: string | null;
  serials: HardwareSerialEntry[];
};

// 하드웨어 스펙 txt 에서 파싱한 "수집 사양" 구조(B안).
// 프론트가 생성 → JSON.stringify → 백엔드가 verbatim 저장(파싱 안 함). 표시 시 JSON.parse.
// 각 필드는 파싱 실패/미존재 시 null 또는 빈 배열을 허용한다.
export type CollectedSpec = {
  manufacturer: string | null;
  productName: string | null;
  cpu: { model: string; count: number } | null;
  memory: { totalGb: number; modules: { sizeGb: number; count: number }[] } | null;
  disks: { model: string; size?: string }[];
  nics: { model: string; count: number }[];
  gpus: { model: string }[];
  raids: { model: string }[];
};

export type EnterpriseComponentType = 'CPU' | 'MEM' | 'HDD' | 'RAID' | 'GPU' | 'NIC';

export type EnterpriseAssetInternalStatus = 'ACTIVE' | 'DISPOSED' | 'CANCELED';

export type EnterpriseAssetComponentDto = {
  id?: number | null;
  componentType: EnterpriseComponentType;
  slotName?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  clockValue?: string | null;
  coreCount?: number | null;
  capacityGb?: number | null;
  interfaceType?: string | null;
  quantity?: number | null;
  raidType?: string | null;
  firmwareVersion?: string | null;
  ipAddress?: string | null;
  macAddress?: string | null;
  partId?: number | null;
  sortOrder?: number | null;
};

export type EnterpriseAssetDto = {
  id?: number | null;
  originId?: number | null;
  revisionId?: number | null;
  isLatest?: string | null;
  internalStatus?: EnterpriseAssetInternalStatus | null;
  ciNumber?: string | null;
  ownerAssetNumber?: string | null;
  extAssetNumber?: string | null;
  hwType?: string | null;
  assetStatus?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  serialNumber: string;
  tomsSync?: string | null;
  hostName?: string | null;
  unitSize?: number | null;
  locationSite?: string | null;
  locationZone?: string | null;
  locationRow?: string | null;
  locationRack?: string | null;
  locationHall?: string | null;
  standardSpec?: string | null;
  maintenanceCompany?: string | null;
  maintenanceStartDate?: string | null;
  maintenanceEndDate?: string | null;
  ownerName?: string | null;
  receivedDate?: string | null;
  disposedDate?: string | null;
  serviceName?: string | null;
  serviceSubCodeName?: string | null;
  serverGroupName?: string | null;
  systemManager?: string | null;
  sam?: string | null;
  businessManager?: string | null;
  developerManager?: string | null;
  usagePurpose?: string | null;
  accessControlled?: string | null;
  virtualized?: string | null;
  vmStatus?: string | null;
  hypervisor?: string | null;
  dataStore?: string | null;
  parentCi?: string | null;
  osVersion?: string | null;
  osArchitecture?: string | null;
  oobMac?: string | null;
  notes?: string | null;
  projectName?: string | null;
  sourceFileName?: string | null;
  sourceFileId?: number | null;
  createdByUserId?: number | null;
  createdByUserName?: string | null;
  updatedByUserId?: number | null;
  updatedByUserName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  components: EnterpriseAssetComponentDto[];
  warnings?: string[];
  sourceRowNumber?: number | null;
};

export type EnterpriseAssetImportPreviewResponse = {
  fileName: string;
  importFileId?: number | null;
  totalRows: number;
  validRows: number;
  rows: EnterpriseAssetDto[];
  /** 이미 등록된 서버의 일련번호 — 저장하면 그 서버가 엑셀 내용으로 갱신된다. */
  existingSerials: string[];
};

export type EnterpriseDashboardMetricDto = {
  label: string;
  count: number;
};

export type EnterpriseLocationCountDto = {
  key: string;
  label: string;
  site: string | null;
  zone: string | null;
  rack: string | null;
  count: number;
};

export type EnterpriseCompanyDashboardDto = {
  companyName: string;
  totalAssets: number;
  activeAssets: number;
  disposedAssets: number;
  maintenanceManagedAssets: number;
  maintenanceExpiringThisMonth: number;
  maintenanceExpired: number;
  locationCount: number;
  locationBreakdown: EnterpriseDashboardMetricDto[];
  hardwareTypeBreakdown: EnterpriseDashboardMetricDto[];
  // 구버전 응답에는 없다 — 없으면 locationBreakdown(Top5)로 폴백
  locations?: EnterpriseLocationCountDto[];
};

/** GET /api/enterprise-assets/field-values — 서버 등록 입력칸 자동완성 후보. */
export type EnterpriseAssetFieldValuesDto = {
  projectNames: string[];
  sites: string[];
  zones: string[];
  owners: string[];
  maintenanceCompanies: string[];
  manufacturers: string[];
  models: string[];
};

/** GET …/attachments/{id}/preview — 엑셀·워드·PPT 첨부의 "바로 보기" 텍스트. */
export type AttachmentPreviewDto = {
  kind: 'SHEET' | 'TEXT' | 'UNSUPPORTED';
  fileName: string;
  sheets: { name: string; rows: string[][] }[];
  blocks: { title: string | null; lines: string[] }[];
  truncated: boolean;
};

export type EnterpriseDashboardSummaryDto = {
  baseDate: string;
  totalAssets: number;
  companyCount: number;
  maintenanceExpiringThisMonth: number;
  maintenanceExpired: number;
  companies: EnterpriseCompanyDashboardDto[];
};

export type EnterpriseAssetRevisionLogDto = {
  id: number;
  assetId: number;
  originId: number;
  revisionId: number;
  actionType: string;
  changedByUserId?: number | null;
  changedByUserName?: string | null;
  changeSummary?: string | null;
  createdAt?: string | null;
};

// GET /api/enterprise-assets/import-files/{id}/sheet — 원본 엑셀 표 보기
export type EnterpriseImportSheetRowDto = {
  rowNumber: number; // 엑셀 행 번호(1부터)
  serialNumber: string | null;
  cells: string[];
};

export type EnterpriseImportSheetDto = {
  fileId: number;
  fileName: string;
  sheetName: string;
  headerGroups: string[];
  headers: string[];
  rows: EnterpriseImportSheetRowDto[];
};

export type EnterpriseAsRequestDto = {
  id: number;
  assetId?: number | null;
  serialNumber?: string | null;
  hostName?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  locationSite?: string | null;
  locationZone?: string | null;
  locationRack?: string | null;
  ownerName?: string | null;
  maintenanceCompany?: string | null;
  freeAssetInfo?: string | null;
  issueSummary: string;
  status: AsStatus;
  handledById?: number | null;
  handledByName?: string | null;
  serviceType?: AsServiceType | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactPosition?: string | null;
  inboundAt?: string | null;
  visitDate?: string | null;
  resolvedAt?: string | null;
  workReport?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  // 요청 자체 project_name, 없으면 연결 서버의 projectName (백엔드가 채움).
  projectName?: string | null;
  // 소속 기술지원 티켓 번호. 티켓 도입 전 '이전 기록'은 null.
  ticketId?: number | null;
};

// 백엔드 dto/EnterpriseSupportTicketSummaryDto.java 미러. 상태는 저장값이 아니라 조치로 계산(RECEIVED 하나라도 있으면 OPEN).
export type EnterpriseSupportTicketStatus = 'OPEN' | 'CLOSED';

export type EnterpriseSupportTicketSummaryDto = {
  id: number;
  title: string;
  projectName?: string | null;
  status: EnterpriseSupportTicketStatus;
  entryCount: number;
  openEntryCount: number;
  firstDate?: string | null;        // yyyy-MM-dd (방문→입고→접수)
  lastActivityDate?: string | null; // yyyy-MM-dd
  serials: string[];
  ownerName?: string | null;
  createdByName?: string | null;
  createdAt?: string | null;
  // 이관 묶음으로 만든 티켓(V083 is_legacy).
  legacy: boolean;
  // 연결 서버 최신 리비전 locationSite(국사). 중복 제거, 등장 순. 서버 없는 조치만이면 [].
  sites: string[];
};

// POST /api/enterprise-support-tickets — 티켓 없는 기존 조치(entryIds)를 새 티켓으로 묶는다.
export type EnterpriseSupportTicketCreateRequest = {
  title: string;              // 필수, ≤500
  projectName?: string | null; // 없으면 가장 이른 조치의 사업명
  legacy?: boolean | null;
  entryIds: number[];          // 1개 이상, 모두 티켓 없음이어야 함
};

// 백엔드 dto/EnterpriseSupportTicketDto.java 미러 — summary + 조치 시간순 오름차순.
export type EnterpriseSupportTicketDto = EnterpriseSupportTicketSummaryDto & {
  entries: EnterpriseAsRequestDto[];
};

// 백엔드 dto/SupportTicketSummaryDto.java 미러 — Teratec 기술지원 케이스(scope=TERATEC). 번호는 TeraEnt 와 같은 흐름.
// 상태는 지원 건으로 계산(RECEIVED 하나라도 있으면 OPEN).
export type SupportTicketSummaryDto = {
  id: number;
  title: string;
  status: EnterpriseSupportTicketStatus;
  entryCount: number;
  openEntryCount: number;
  firstDate?: string | null;        // yyyy-MM-dd
  lastActivityDate?: string | null; // yyyy-MM-dd
  // 가장 최근 지원 건의 제품 고객사·사이트.
  customerName?: string | null;
  siteName?: string | null;
  serials: string[];
  createdByName?: string | null;
  createdAt?: string | null;
  legacy: boolean;
};

// 백엔드 dto/SupportTicketDto.java 미러 — summary + 지원 건(최근 먼저).
export type SupportTicketDto = SupportTicketSummaryDto & {
  entries: AsRequestDto[];
};

// PATCH /api/support-tickets/{id}
export type SupportTicketUpdateRequest = {
  title: string;
};

export type EnterpriseAsRequestCreateRequest = {
  assetId?: number | null;
  freeAssetInfo?: string | null;
  // 서버 없이 사업명(납품건) 단위로만 접수할 때. assetId·freeAssetInfo·projectName 중 하나는 필수.
  projectName?: string | null;
  issueSummary: string;
  serviceType?: AsServiceType | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactPosition?: string | null;
  inboundAt?: string | null;
  visitDate?: string | null;
  workReport?: string | null;
  // 처리자 지정(선택). 없으면 백엔드가 로그인 사용자로 둔다. 수정 시엔 바뀐 경우에만 보낸다.
  handledByUserId?: number | null;
  // 이어서 접수할 티켓 번호. 없으면 백엔드가 새 티켓을 발행한다.
  ticketId?: number | null;
};

export type EnterpriseAsRequestUpdateRequest = Partial<Omit<EnterpriseAsRequestCreateRequest, 'assetId' | 'ticketId'>> & {
  assetId?: number | null;
  status?: AsStatus | null;
  resolvedAt?: string | null;
};

export type EnterpriseAsRequestAttachmentDto = {
  id: number;
  asRequestId: number;
  originalFileName: string;
  contentType: string;
  fileSize: number;
  url: string;
  createdAt?: string | null;
};

// ── 사양 템플릿 ───────────────────────────────────────────────────────────────
// "MODEL-1000 표준 사양" 처럼 자주 등록되는 BOM 을 미리 묶어두는 데이터.
export type SpecTemplatePartDto = {
  id: number;
  partId: number;
  partName: string;
  category: string;
  requiredQty: number;
};

export type ProductSpecTemplateDto = {
  id: number;
  templateName: string;
  productName: string;
  manufacturerName?: string | null;
  notes?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  parts: SpecTemplatePartDto[];
};

export type ProductSpecTemplateUpsertRequest = {
  templateName: string;
  productName: string;
  manufacturerName?: string | null;
  notes?: string | null;
  parts: { partId: number; requiredQty: number }[];
};

// ─── 알림(Notification) — 백엔드 NotificationDto 미러 (NOTIF_be_contract §2) ───
// 백엔드 record NotificationDto 와 필드 단위로 1:1 대응.
export type NotificationType =
  | 'DELIVERY_ASSIGNED'
  | 'AS_ASSIGNED'
  | 'ISSUE_ASSIGNED'
  | 'DELIVERY_DUE'
  | 'TIMETREE_AS_PENDING'
  | 'AS_CREATED'
  | 'ISSUE_CREATED'
  | 'AS_STATUS_CHANGED'
  | 'ISSUE_STATUS_CHANGED';

export type NotificationDto = {
  /** 영속 알림=PK. 합성 DELIVERY_DUE 는 null → "읽음" 버튼 숨김(POST /read 대상 아님). */
  id: number | null;
  type: NotificationType;
  title: string;
  message: string;
  /** nullable. 클릭 시 이동 힌트. 현재 항상 'my_tasks'. */
  linkType: string | null;
  /** nullable. productId/asId 문자열. */
  linkRef: string | null;
  /** 합성 DELIVERY_DUE 는 항상 false. */
  isRead: boolean;
  /** ISO-8601 datetime 문자열. 정렬 키(desc). */
  createdAt: string;
};

// 백엔드 dto/BroadcastRefDto 미러 — 이번 주 안읽음 브로드캐스트 참조. 로스터 미확인 점(●)/actor 카운트용.
export type BroadcastRefDto = {
  linkType: string; // 'as_management' | 'issue_management'
  linkRef: string | null; // asId | issueId 문자열
  actorId: number; // 등록자 userId
};
