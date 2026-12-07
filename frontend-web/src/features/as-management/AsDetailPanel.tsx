import { useEffect, useRef, useState } from 'react';
import { PhotoViewer } from '../../components/PhotoViewer';
import { ATTACHMENT_ACCEPT, ATTACHMENT_HINT, downloadBlobUrl, fileKind, isImageAttachment } from './attachmentKind';
import { attachmentViewUrl } from './AttachmentViewer';
import type { MouseEvent as ReactMouseEvent } from 'react';

import {
  deleteAsRequestAttachment,
  fetchAsRequestAttachmentBlob,
  fetchAsRequestAttachments,
  fetchAsRequestModifications,
  fetchCustomerContacts,
  fetchIssueRequestsByProduct,
  updateAsRequest,
  uploadAsRequestAttachment,
} from '../../api';
import { AS_STATUS_LABEL, AsStatusPill } from '../../components/AsStatusPill';
import { ProductSearchBox, type SearchSelection } from '../../components/ProductSearchBox';
import { useSiteContacts } from '../../hooks/useSiteContacts';
import type {
  AppUserDto,
  AsRequestAttachmentDto,
  AsRequestDto,
  AsRequestModificationLogDto,
  AsServiceType,
  AsStatus,
  CustomerContactDto,
  IssueRequestDto,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { formatPhoneNumberInput } from '../../utils/phoneFormat';
import { canEditCreatedBy } from '../../utils/permissions';
import DisabledHint from '../../components/DisabledHint';
import { IssueListRow } from '../issue-management/issueListShared';
import { AS_SERVICE_TYPE_LABEL, AS_SERVICE_TYPES, AS_SERVICE_TYPE_TAG_CLASS, dateInputToInboundAt, inboundAtLabel, inboundAtToDateInput, usesInboundAt, usesVisitDate } from './asListShared';

function toDatetimeLocalInput(value?: string | null) {
  return value ? value.slice(0, 16) : '';
}

function currentDatetimeLocalInput() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function formatDeliveryLocation(siteName?: string | null, siteRegion?: string | null) {
  const name = siteName?.trim();
  const region = siteRegion?.trim();
  if (!name) return region ?? '';
  return region ? `${name} (${region})` : name;
}

export function AsDetailPanel({
  apiBaseUrl,
  as,
  onStatusChange,
  onDelete,
  onPatched,
  onNotify,
  users,
  currentUser = null,
  index = 0,
  zIndex = 70,
  onFocus,
  onClose,
  onOpenDelivery,
  floating = false,
  caseTitle = null,
}: {
  apiBaseUrl: string;
  as: AsRequestDto;
  onStatusChange: (as: AsRequestDto, status: AsStatus) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onPatched: (updated: AsRequestDto) => void;
  onNotify: NotifyHandler;
  users: AppUserDto[];
  // 작성자 편집 권한 판정용. 안 넘기면 편집 UI 를 감춘다(안전한 기본값).
  currentUser?: AppUserDto | null;
  // floating=true 면 드래그 가능한 플로팅 창(A/S 관리 화면). false(기본)면 기존 인라인 아코디언.
  index?: number;
  zIndex?: number;
  onFocus?: () => void;
  onClose?: () => void;
  // 대상 서버 카드를 누르면 그 서버의 납품 상세(GroupDetailModal)를 부모가 띄우도록 위임한다.
  onOpenDelivery?: (productId: number) => void;
  floating?: boolean;
  // 소속 케이스 제목. 있으면 머리를 '#N 제목'으로 쓴다(케이스 목록 응답에서 부모가 찾아 넘김).
  caseTitle?: string | null;
}) {
  const [isEditing, setIsEditing] = useState(false);
  // 작성자는 귀속 정보 — 본인 / ADMIN / 부장급 이상만 바꿀 수 있다(백엔드가 최종 판정).
  const canEditAuthor = canEditCreatedBy(currentUser, as.createdByUserId);
  const [issueSummary, setIssueSummary] = useState(as.issueSummary ?? '');
  const [status, setStatus] = useState<AsStatus>(as.status);
  const [resolvedAt, setResolvedAt] = useState(toDatetimeLocalInput(as.resolvedAt));
  const [handledById, setHandledById] = useState<number | null>(as.handledById ?? null);
  // AS 건 영업담당자 편집 상태. 3-state: 변경 없으면 키 생략, null=해제, id=교체.
  const [salesUserId, setSalesUserId] = useState<number | null>(as.salesUserId ?? null);
  // 작성자 교체 — 권한자만 편집 가능. null 이면 변경 안 함.
  const [createdByUserId, setCreatedByUserId] = useState<number | null>(as.createdByUserId ?? null);
  // 추가 담당자 편집 상태 — userId 목록. 서버 응답 additionalHandlers 순서를 따른다.
  const [additionalHandlerIds, setAdditionalHandlerIds] = useState<number[]>(
    () => (as.additionalHandlers ?? []).map(h => h.userId),
  );
  const [workReport, setWorkReport] = useState(as.workReport ?? '');
  const [serviceType, setServiceType] = useState<AsServiceType | ''>(as.serviceType ?? '');
  const [inboundAt, setInboundAt] = useState(inboundAtToDateInput(as.inboundAt));
  const [visitDate, setVisitDate] = useState(as.visitDate ?? '');
  const [siteContactId, setSiteContactId] = useState<number | null>(as.siteContactId ?? null);
  const [siteContactName, setSiteContactName] = useState(as.siteContactName ?? '');
  const [siteContactPhone, setSiteContactPhone] = useState(as.siteContactPhone ?? '');
  const [siteContactPosition, setSiteContactPosition] = useState(as.siteContactPosition ?? '');
  // 고객사 영업담당자(CustomerContact) 편집 상태. 해당 as.customerId 의 담당자 목록에서 선택.
  const [customerContactId, setCustomerContactId] = useState<number | null>(as.customerContactId ?? null);
  const [customerContacts, setCustomerContacts] = useState<CustomerContactDto[]>([]);
  // 기존 A/S 건에 추가할 납품 서버 목록. 저장 시 addProductIds 로 누적한다.
  const [productsToAdd, setProductsToAdd] = useState<{ id: number; label: string }[]>([]);
  // 수정 화면에서 기존 연결을 뺀 서버 id. 저장 시 removeProductIds 로 실제 조인 연결을 해제한다.
  const [productIdsToRemove, setProductIdsToRemove] = useState<number[]>([]);
  // 시스템에 등록되지 않은 서버를 대상 목록에 카드로 추가하기 위한 자유 입력값.
  const [freeProductInfo, setFreeProductInfo] = useState(as.freeProductInfo ?? '');
  const [freeProductDraft, setFreeProductDraft] = useState('');
  // 기존 A/S 는 스냅샷이 없을 수 있으므로, 수정 칸에는 화면에 보이는 작업 위치를 그대로 시작값으로 쓴다.
  const [deliveryLocation, setDeliveryLocation] = useState(
    () => as.deliveryLocation?.trim() || formatDeliveryLocation(as.siteName, as.siteRegion),
  );
  const { contacts } = useSiteContacts({ apiBaseUrl, siteId: as.siteId ?? null });
  const [isSavingPhase2, setIsSavingPhase2] = useState(false);
  const [attachments, setAttachments] = useState<AsRequestAttachmentDto[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<number, string>>({});
  const [isAttachmentLoading, setIsAttachmentLoading] = useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [selectedAttachment, setSelectedAttachment] = useState<AsRequestAttachmentDto | null>(null);
  const previewUrlsRef = useRef<Record<number, string>>({});
  const [isModLogOpen, setIsModLogOpen] = useState(false);
  const [modLogs, setModLogs] = useState<AsRequestModificationLogDto[]>([]);
  const [isModLogLoading, setIsModLogLoading] = useState(false);
  // 납품 상세로 가기 — 이 창을 닫고 납품 상세를 연다. 창이 겹겹이 쌓이지 않게.
  const goDelivery = (productId: number) => {
    onOpenDelivery?.(productId);
    onClose?.();
  };

  // 수정 이력 접이식 — 기본 접힘.
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  // 이 A/S 제품의 이슈사항 — 활성(OPEN) 건이 있으면 안내 배너로 출장 전 확인을 유도.
  // [보기] 누르면 인라인으로 IssueListRow 목록을 펼친다(자유 등록 건은 배너 자체 생략).
  const [productIssues, setProductIssues] = useState<IssueRequestDto[]>([]);
  const [isIssueBannerOpen, setIsIssueBannerOpen] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    // 다른 A/S 건으로 전환되면 수정 이력 접이식을 기본 접힘으로 되돌린다.
    setIsHistoryOpen(false);
    setIssueSummary(as.issueSummary ?? '');
    setStatus(as.status);
    setResolvedAt(toDatetimeLocalInput(as.resolvedAt));
    setHandledById(as.handledById ?? null);
    setSalesUserId(as.salesUserId ?? null);
    setCreatedByUserId(as.createdByUserId ?? null);
    setAdditionalHandlerIds((as.additionalHandlers ?? []).map(h => h.userId));
    setWorkReport(as.workReport ?? '');
    setServiceType(as.serviceType ?? '');
    setInboundAt(inboundAtToDateInput(as.inboundAt));
    setVisitDate(as.visitDate ?? '');
    setSiteContactId(as.siteContactId ?? null);
    setSiteContactName(as.siteContactName ?? '');
    setSiteContactPhone(as.siteContactPhone ?? '');
    setSiteContactPosition(as.siteContactPosition ?? '');
    setCustomerContactId(as.customerContactId ?? null);
    setProductsToAdd([]);
    setProductIdsToRemove([]);
    setFreeProductInfo(as.freeProductInfo ?? '');
    setFreeProductDraft('');
    setDeliveryLocation(as.deliveryLocation?.trim() || formatDeliveryLocation(as.siteName, as.siteRegion));
  }, [
    as.id,
    as.issueSummary,
    as.status,
    as.resolvedAt,
    as.handledById,
    as.salesUserId,
    as.createdByUserId,
    // additionalHandlers 배열 변동도 감지(userId 시그니처).
    (as.additionalHandlers ?? []).map(h => h.userId).join(','),
    as.workReport,
    as.serviceType,
    as.inboundAt,
    as.visitDate,
    as.siteContactId,
    as.siteContactName,
    as.siteContactPhone,
    as.siteContactPosition,
    as.customerContactId,
    as.freeProductInfo,
    as.deliveryLocation,
    as.siteName,
    as.siteRegion,
  ]);

  // 편집용 고객사 담당자 목록 — as.customerId 가 있을 때만 로드(자유 접수 건은 customerId 없음).
  useEffect(() => {
    const customerId = as.customerId ?? null;
    if (customerId == null) {
      setCustomerContacts([]);
      return;
    }
    let isMounted = true;
    fetchCustomerContacts(apiBaseUrl, customerId)
      .then(list => { if (isMounted) setCustomerContacts(list); })
      .catch(() => { if (isMounted) setCustomerContacts([]); });
    return () => { isMounted = false; };
  }, [apiBaseUrl, as.customerId]);

  // 이 A/S 제품의 이슈사항 로드 — productId 가 있을 때만(자유 등록 건은 배너 생략).
  // 다른 A/S 건으로 전환되면 배너 펼침 상태도 닫는다.
  useEffect(() => {
    const productId = as.productId ?? null;
    setIsIssueBannerOpen(false);
    if (productId == null) {
      setProductIssues([]);
      return;
    }
    let isMounted = true;
    fetchIssueRequestsByProduct(apiBaseUrl, productId)
      .then(list => { if (isMounted) setProductIssues(list); })
      .catch(() => { if (isMounted) setProductIssues([]); });
    return () => { isMounted = false; };
  }, [apiBaseUrl, as.productId]);

  useEffect(() => {
    let isMounted = true;
    const objectUrls: string[] = [];

    const loadAttachments = async () => {
      setIsAttachmentLoading(true);
      try {
        const items = await fetchAsRequestAttachments(apiBaseUrl, as.id);
        if (!isMounted) return;
        setAttachments(items);

        const urlEntries = await Promise.all(
          items.map(async item => {
            const blob = await fetchAsRequestAttachmentBlob(apiBaseUrl, item.id);
            const objectUrl = URL.createObjectURL(blob);
            objectUrls.push(objectUrl);
            return [item.id, objectUrl] as const;
          }),
        );

        if (isMounted) {
          const nextUrls = Object.fromEntries(urlEntries);
          previewUrlsRef.current = nextUrls;
          setPreviewUrls(nextUrls);
        } else {
          objectUrls.forEach(url => URL.revokeObjectURL(url));
        }
      } catch (e) {
        if (isMounted) onNotify(e instanceof Error ? e.message : '기술지원 사진 조회 실패', 'error');
      } finally {
        if (isMounted) setIsAttachmentLoading(false);
      }
    };

    setSelectedAttachment(null);
    setPreviewUrls(previous => {
      Object.values(previous).forEach(url => URL.revokeObjectURL(url));
      previewUrlsRef.current = {};
      return {};
    });
    void loadAttachments();

    return () => {
      isMounted = false;
      Object.values(previewUrlsRef.current).forEach(url => URL.revokeObjectURL(url));
      previewUrlsRef.current = {};
    };
  }, [apiBaseUrl, as.id, onNotify]);

  const handleSavePhase2 = async () => {
    if (!issueSummary.trim()) {
      onNotify('증상 요약을 입력해주세요.', 'info');
      return;
    }
    if (!serviceType) {
      onNotify('지원 유형을 선택해주세요.', 'info');
      return;
    }
    if (usesInboundAt(serviceType) && !inboundAt) {
      onNotify(`${inboundAtLabel(serviceType)}을 입력해주세요.`, 'info');
      return;
    }
    // 방문일 필수는 현장지원에서만.
    if (usesVisitDate(serviceType) && !visitDate) {
      onNotify('방문일을 입력해주세요.', 'info');
      return;
    }

    setIsSavingPhase2(true);
    try {
      // freeProductInfo 는 값이 바뀌었을 때만 전송한다. 빈 문자열은 기존 자유입력 대상을 삭제한다.
      const trimmedFreeInfo = freeProductInfo.trim();
      const freeInfoChanged = trimmedFreeInfo !== (as.freeProductInfo ?? '').trim();
      // 작업 위치도 사용자가 수정한 경우에만 보낸다. 과거 A/S 의 표시용 납품처를
      // 다른 항목 저장만으로 스냅샷에 덮어쓰지 않기 위함이다.
      const trimmedDeliveryLocation = deliveryLocation.trim();
      const originalDeliveryLocation = as.deliveryLocation?.trim()
        || formatDeliveryLocation(as.siteName, as.siteRegion);
      const deliveryLocationChanged = trimmedDeliveryLocation !== originalDeliveryLocation;
      // 추가 담당자: 원본과 비교해 바뀌었을 때만 키를 보낸다(부분업데이트 규약).
      //  - 안 바뀌면 키 생략, 빈 배열이면 전체 해제로 전송.
      const originalHandlerIds = (as.additionalHandlers ?? []).map(h => h.userId);
      const handlersChanged =
        originalHandlerIds.length !== additionalHandlerIds.length ||
        originalHandlerIds.some((id, idx) => id !== additionalHandlerIds[idx]);
      const updated = await updateAsRequest(apiBaseUrl, as.id, {
        issueSummary: issueSummary.trim(),
        status,
        // 새 제품을 골랐을 때만 productId 전송(null=변경 안 함).
        ...(productsToAdd.length > 0 ? { addProductIds: productsToAdd.map(product => product.id) } : {}),
        ...(productIdsToRemove.length > 0 ? { removeProductIds: productIdsToRemove } : {}),
        ...(freeInfoChanged ? { freeProductInfo: trimmedFreeInfo } : {}),
        // 빈 문자열은 위치를 명시적으로 비움. 키를 생략하면 기존 값은 유지된다.
        ...(deliveryLocationChanged ? { deliveryLocation: trimmedDeliveryLocation } : {}),
        resolvedAt: status === 'COMPLETED' ? (resolvedAt || null) : null,
        serviceType,
        // 연락처/담당자는 두 유형 공통 저장. 등록 담당자(siteContactId)를 고르면 그 id, 아니면 직접입력 스냅샷.
        siteContactId,
        siteContactName: !siteContactId ? siteContactName.trim() : null,
        siteContactPhone: !siteContactId ? siteContactPhone.trim() : null,
        siteContactPosition: !siteContactId ? siteContactPosition.trim() : null,
        // 고객사 영업담당자 연결 — 현재 선택값 그대로 반영(단순). null=미지정.
        customerContactId,
        inboundAt: usesInboundAt(serviceType) ? dateInputToInboundAt(inboundAt) : null,
        visitDate: usesVisitDate(serviceType) && visitDate ? visitDate : null,
        workReport,
        handledById,
        // 바뀌었을 때만 키 포함(undefined 면 JSON 에서 빠져 백엔드는 '변경 안 함'으로 처리).
        ...(handlersChanged ? { additionalHandlerUserIds: additionalHandlerIds } : {}),
        // 영업담당자 3-state: 원본과 다를 때만 키 포함. null=해제, id=교체. 같으면 키 생략(유지).
        ...(createdByUserId != null && createdByUserId !== (as.createdByUserId ?? null)
          ? { createdByUserId }
          : {}),
        ...((salesUserId ?? null) !== (as.salesUserId ?? null)
          ? { salesUserId: salesUserId ?? null }
          : {}),
      });
      onPatched(updated);
      setIsEditing(false);
      onNotify('기술지원 정보 저장 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '저장 실패', 'error');
    } finally {
      setIsSavingPhase2(false);
    }
  };

  /** 수정 진입 — 담당이 교체된 진행 건이면 기존 보고서 끝에 새 담당자 구분선을 자동 삽입해,
      이전 담당자 글을 보존한 채 그 밑에 이어 쓰도록 유도한다(이미 구분선이 있으면 중복 삽입 안 함). */
  const startEdit = () => {
    const prev = as.workReport ?? '';
    if (
      as.recentHandlerChange &&
      prev.trim() &&
      as.handledByName &&
      !prev.includes(`─── ${as.handledByName}`)
    ) {
      const now = new Date();
      setWorkReport(
        `${prev.replace(/\s+$/, '')}\n\n─── ${as.handledByName} · ${now.getMonth() + 1}/${now.getDate()} ───\n`,
      );
    }
    setIsEditing(true);
  };

  const resetDraft = () => {
    setIssueSummary(as.issueSummary ?? '');
    setStatus(as.status);
    setResolvedAt(toDatetimeLocalInput(as.resolvedAt));
    setHandledById(as.handledById ?? null);
    setSalesUserId(as.salesUserId ?? null);
    setCreatedByUserId(as.createdByUserId ?? null);
    setAdditionalHandlerIds((as.additionalHandlers ?? []).map(h => h.userId));
    setWorkReport(as.workReport ?? '');
    setServiceType(as.serviceType ?? '');
    setInboundAt(inboundAtToDateInput(as.inboundAt));
    setVisitDate(as.visitDate ?? '');
    setSiteContactId(as.siteContactId ?? null);
    setSiteContactName(as.siteContactName ?? '');
    setSiteContactPhone(as.siteContactPhone ?? '');
    setSiteContactPosition(as.siteContactPosition ?? '');
    setCustomerContactId(as.customerContactId ?? null);
    setProductsToAdd([]);
    setProductIdsToRemove([]);
    setFreeProductInfo(as.freeProductInfo ?? '');
    setFreeProductDraft('');
    setDeliveryLocation(as.deliveryLocation?.trim() || formatDeliveryLocation(as.siteName, as.siteRegion));
  };

  const persistedLinkedProducts = as.linkedProducts?.length > 0
    ? as.linkedProducts
    : (as.productId != null ? [{
        productId: as.productId,
        productCode: as.productCode,
        productName: as.productName,
        systemSerialNo: as.systemSerialNo,
        customerName: as.customerName,
        siteName: as.siteName,
        shipDate: as.shipDate,
      }] : []);
  const editableLinkedProducts = persistedLinkedProducts
    .filter(product => !productIdsToRemove.includes(product.productId));
  const editableTargetCount = editableLinkedProducts.length
    + productsToAdd.length
    + (freeProductInfo.trim() ? 1 : 0);
  const viewTargetCount = (as.linkedProducts?.length ?? 0) + (as.freeProductInfo?.trim() ? 1 : 0);

  const handleFreeProductAdd = () => {
    const value = freeProductDraft.trim();
    if (!value) {
      onNotify('직접 입력할 서버 정보를 적어주세요.', 'info');
      return;
    }
    setFreeProductInfo(value);
    setFreeProductDraft('');
  };

  const handleProductSelect = (selection: SearchSelection) => {
    // 수정 화면의 검색 선택은 기존 A/S 건에 연결할 납품 서버 추가로 처리한다.
    if (selection.type === 'FREE' || selection.id == null) {
      setFreeProductInfo(selection.label);
      return;
    }
    if (persistedLinkedProducts.some(product => product.productId === selection.id)) {
      if (productIdsToRemove.includes(selection.id)) {
        setProductIdsToRemove(previous => previous.filter(id => id !== selection.id));
        return;
      }
      onNotify('이미 연결된 서버입니다.', 'info');
      return;
    }
    if (productsToAdd.some(product => product.id === selection.id)) {
      onNotify('이미 연결된 서버입니다.', 'info');
      return;
    }
    setProductsToAdd(previous => [...previous, { id: selection.id as number, label: selection.label }]);
  };

  const handleStatusDraftChange = (nextStatus: AsStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'COMPLETED' && !resolvedAt) {
      setResolvedAt(currentDatetimeLocalInput());
    }
    if (nextStatus === 'RECEIVED') {
      setResolvedAt('');
    }
  };

  const handleSiteContactSelect = (value: string) => {
    if (!value) {
      setSiteContactId(null);
      return;
    }
    const nextId = Number(value);
    const selected = contacts.find(contact => contact.id === nextId);
    setSiteContactId(nextId);
    if (selected) {
      setSiteContactName(selected.contactName);
      setSiteContactPhone(selected.phoneNumber ?? '');
      setSiteContactPosition(selected.position ?? '');
    }
  };

  // 신규 A/S 는 deliveryLocation 스냅샷을 갖고, 기존 데이터는 제품의 사이트 정보로 표시를 유지한다.
  const displayedDeliveryLocation = as.deliveryLocation?.trim()
    || formatDeliveryLocation(as.siteName, as.siteRegion) || '-';

  // 보기 모드 날짜 — 현장지원은 방문일, 입고·일반은 유형별 라벨+입고일, 없으면 접수일.
  const [viewDateLabel, viewDateValue] = usesVisitDate(as.serviceType) && as.visitDate
    ? ['방문일', as.visitDate]
    : usesInboundAt(as.serviceType) && as.inboundAt
      ? [inboundAtLabel(as.serviceType), as.inboundAt.slice(0, 10)]
      : ['접수일', as.createdAt?.slice(0, 10)];
  const contactLine = (name?: string | null, position?: string | null, phone?: string | null) =>
    name ? `${name}${position ? ` (${position})` : ''}${phone ? ` · ${phone}` : ''}` : null;
  const viewFacts: [string, string | null | undefined][] = [
    ['고객', as.customerName],
    ['작업 위치', displayedDeliveryLocation !== '-' ? displayedDeliveryLocation : null],
    ['현장 담당자', contactLine(as.siteContactName, as.siteContactPosition, as.siteContactPhone)],
    ['고객사 영업담당자', contactLine(as.customerContactName, as.customerContactPosition, as.customerContactPhone)],
    ['담당자', [as.handledByName, ...(as.additionalHandlers ?? []).map(h => h.userName)].filter(Boolean).join(', ')],
    ['영업담당', as.salesUserName],
    ['조립 · QC', as.assembleUserName || as.qcUserName ? `${as.assembleUserName ?? '-'} · ${as.qcUserName ?? '-'}` : null],
    ['작성자', as.createdByName],
    ['완료일', as.resolvedAt?.replace('T', ' ').slice(0, 16)],
  ];

  // 이슈사항 안내 배너 — 활성(OPEN) 건이 1개 이상일 때만 노출. 활성 먼저→최신순 정렬.
  const openIssueCount = productIssues.filter(issue => issue.status === 'OPEN').length;
  const sortedProductIssues = [...productIssues].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'OPEN' ? -1 : 1;
    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });

  const handlerOptions = users.filter(user => {
    if (user.id == null) return false;
    if (user.id === as.handledById) return true;
    return (user.role === 'ENGINEER' || user.role === 'ADMIN') && user.status === 'ACTIVE';
  });
  const hasCurrentHandler = handlerOptions.some(user => user.id === as.handledById);
  const selectableHandlers = hasCurrentHandler || !as.handledById
    ? handlerOptions
    : [
        {
          id: as.handledById,
          loginId: String(as.handledById),
          userName: as.handledByName || '현재 담당자(처리)',
        } as AppUserDto,
        ...handlerOptions,
      ];

  const refreshAttachments = async () => {
    const items = await fetchAsRequestAttachments(apiBaseUrl, as.id);
    const urlEntries = await Promise.all(
      items.map(async item => {
        const blob = await fetchAsRequestAttachmentBlob(apiBaseUrl, item.id);
        return [item.id, URL.createObjectURL(blob)] as const;
      }),
    );
    setPreviewUrls(previous => {
      Object.values(previous).forEach(url => URL.revokeObjectURL(url));
      const next = Object.fromEntries(urlEntries);
      previewUrlsRef.current = next;
      return next;
    });
    setAttachments(items);
  };

  const handleUploadAttachment = async (files: FileList | null) => {
    const fileList = Array.from(files ?? []);
    if (fileList.length === 0) return;

    setIsUploadingAttachment(true);
    try {
      for (const file of fileList) {
        await uploadAsRequestAttachment(apiBaseUrl, as.id, file);
      }
      await refreshAttachments();
      onNotify('첨부 파일 업로드 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '첨부 파일 업로드 실패', 'error');
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    try {
      await deleteAsRequestAttachment(apiBaseUrl, attachmentId);
      await refreshAttachments();
      setSelectedAttachment(current => (current?.id === attachmentId ? null : current));
      onNotify('기술지원 사진 삭제 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 사진 삭제 실패', 'error');
    }
  };

  const loadModLogs = async () => {
    setIsModLogLoading(true);
    try {
      const items = await fetchAsRequestModifications(apiBaseUrl, as.id);
      setModLogs(items);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 수정 이력 조회 실패', 'error');
    } finally {
      setIsModLogLoading(false);
    }
  };

  // 수정 이력 접이식 토글 — 펼칠 때 처음이면 로그를 지연 로드한다(기존 조회 로직 재사용).
  const handleToggleHistory = () => {
    setIsHistoryOpen(prev => {
      const next = !prev;
      if (next && !isModLogOpen) {
        setIsModLogOpen(true);
        void loadModLogs();
      }
      return next;
    });
  };

  // ── 드래그 이동 가능한 플로팅 창 ──────────────────────────────────────
  // 헤더를 잡고 끌어 옮긴다. 여러 개를 동시에 띄울 수 있게 모달 백드롭(차단막)을 두지 않고,
  // 처음엔 화면 가운데(+ index 만큼 계단식)로 띄운다. (납품이력 GroupDetailModal 과 동일 패턴)
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    if (!floating || pos) return;
    const w = cardRef.current?.offsetWidth ?? 1248;
    const x = Math.max(16, Math.round((window.innerWidth - w) / 2) + index * 30);
    const y = 72 + index * 30;
    setPos({ x, y });
  }, [index, pos]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const x = Math.max(8, e.clientX - dragRef.current.dx);
      const y = Math.max(8, e.clientY - dragRef.current.dy);
      setPos({ x, y });
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.classList.remove('is-dragging-window');
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const startDrag = (e: ReactMouseEvent) => {
    if (e.button !== 0) return;
    // 헤더의 버튼/입력 위에서 시작한 클릭은 드래그로 보지 않는다(닫기/편집 보호).
    if ((e.target as HTMLElement).closest('button, input, textarea, select, a, .as-detail-header-actions')) return;
    const rect = cardRef.current?.getBoundingClientRect();
    const baseX = pos?.x ?? rect?.left ?? 0;
    const baseY = pos?.y ?? rect?.top ?? 0;
    dragRef.current = { dx: e.clientX - baseX, dy: e.clientY - baseY };
    document.body.classList.add('is-dragging-window');
    onFocus?.();
    e.preventDefault();
  };

  // 이슈사항 안내 배너 — 이 서버에 활성(OPEN) 이슈사항이 있으면 출장 전 확인을 유도.
  // 연한 정보 톤(빨강 경고 금지). [보기] 로 인라인 펼쳐 IssueListRow 목록 표시.
  // productId 없는 자유 등록 기술지원은 (openIssueCount=0 이라) 자동 생략. 보기·수정 모드 공용.
  const issueBanner = openIssueCount > 0 && (
    <section className="as-issue-banner">
      <div className="as-issue-banner-head">
        <span className="as-issue-banner-text">
          📌 이 서버, 알아둘 이슈사항 {openIssueCount}개 — 출장 전에 확인해 보세요
        </span>
        <button
          type="button"
          className="as-issue-banner-action"
          onClick={() => setIsIssueBannerOpen(prev => !prev)}
          aria-expanded={isIssueBannerOpen}
        >
          {isIssueBannerOpen ? '접기' : '보기'}
        </button>
      </div>
      {isIssueBannerOpen && (
        <div className="as-issue-banner-list">
          {sortedProductIssues.map(issue => (
            <IssueListRow key={issue.id} issue={issue} onClick={() => {}} />
          ))}
        </div>
      )}
    </section>
  );

  const inner = (
    <div className="as-detail-panel">
      <div className="as-detail-header" onMouseDown={floating ? startDrag : undefined}>
        <div className="as-detail-title">
          {as.ticketId != null ? (
            <strong className="eav-head">
              <span className="eav-head-no">#{as.ticketId}</span>
              <span className="eav-head-title">{caseTitle ?? as.productName ?? as.freeProductInfo ?? ''}</span>
            </strong>
          ) : (
            <strong>{as.productName ?? as.freeProductInfo ?? '(제품 미지정)'}</strong>
          )}
          <span>
            {as.ticketId != null && caseTitle ? `${as.productName ?? as.freeProductInfo ?? '(제품 미지정)'} · ` : ''}
            {as.customerName ?? (as.productId == null ? '제품 미지정 접수' : '-')}
            {displayedDeliveryLocation !== '-' ? ` · ${displayedDeliveryLocation}` : ''}
            {viewTargetCount > 1 ? ` · 대상 서버 ${viewTargetCount}대` : ''}
          </span>
          {as.systemSerialNo && (
            <span className="as-row-serial" title="시스템 시리얼 넘버">
              SN : {as.systemSerialNo}
            </span>
          )}
        </div>
        <div className="as-detail-header-actions">
          <AsStatusPill status={as.status} />
          {floating && (
            <button className="as-detail-close" onClick={onClose} type="button" aria-label="닫기">✕</button>
          )}
        </div>
      </div>

      <div className="as-detail-body">
        {/* 보기 모드 — TeraEnt 상세(eav)와 같은 틀: 증상 크게, 핵심 정보 표, 작업 보고서 본문. */}
        {!isEditing ? (
          <div className="eav">
            <div className="eav-meta">
              {as.serviceType ? (
                <span className={`as-row-type-tag ${AS_SERVICE_TYPE_TAG_CLASS[as.serviceType]}`}>{AS_SERVICE_TYPE_LABEL[as.serviceType]}</span>
              ) : null}
              <span>{viewDateLabel} <strong>{viewDateValue || '-'}</strong></span>
            </div>
            <p className="eav-issue">{as.issueSummary || '증상 미입력'}</p>
            {issueBanner}
            {viewTargetCount > 0 && (
            <section className="as-report-block as-linked-products-view">
              <h4>대상 서버 {viewTargetCount}대</h4>
              <div className="as-linked-product-list">
                {as.linkedProducts.map(product => {
                  const cardContents = <>
                    <strong>{product.productName ?? product.productCode ?? `제품 #${product.productId}`}</strong>
                    {product.systemSerialNo ? <small>제품 S/N: {product.systemSerialNo}</small> : null}
                    {product.productCode ? <small>사내 S/N: {product.productCode}</small> : null}
                    {product.customerName ? <small className="as-linked-product-customer">고객사: {product.customerName}</small> : null}
                  </>;
                  // 카드 자체를 눌러도 납품 상세로 간다(아래 버튼과 같은 동작).
                  return onOpenDelivery ? (
                    <span
                      className="as-linked-product-chip"
                      key={product.productId}
                      role="button"
                      tabIndex={0}
                      style={{ cursor: 'pointer' }}
                      onClick={() => goDelivery(product.productId)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          goDelivery(product.productId);
                        }
                      }}
                      title={`${product.productName ?? product.productCode ?? '이 서버'} 납품 상세 보기`}
                    >
                      {cardContents}
                    </span>
                  ) : (
                    <span className="as-linked-product-chip" key={product.productId}>{cardContents}</span>
                  );
                })}
                {as.freeProductInfo?.trim() ? (
                  <span className="as-linked-product-chip">
                    <strong>{as.freeProductInfo.trim()}</strong>
                    <small>직접 입력</small>
                  </span>
                ) : null}
              </div>
            </section>
            )}
            <dl className="eav-facts">
              {viewFacts.filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className={k === '작업 위치' ? 'is-wide' : undefined}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <section className="eav-report">
              <h4>작업 보고서</h4>
              {as.workReport ? <div className="eav-report-body">{as.workReport}</div> : <p className="eav-empty">아직 적힌 작업 보고서가 없습니다.</p>}
            </section>
          </div>
        ) : issueBanner}

        {/* 증상(편집 전용) — 보기 모드 증상은 요약 헤더에 노출되므로 편집 모드에서만 입력 섹션을 둔다. */}
        {isEditing && (
          <section className="as-report-block as-report-block--issue">
            <h4>증상</h4>
            <textarea
              className="as-detail-issue-input"
              value={issueSummary}
              onChange={e => setIssueSummary(e.target.value)}
              rows={2}
              placeholder="예: RAM 불량, 부팅 불가, NIC 인식 안 됨"
            />
          </section>
        )}

        {isEditing && (
          <section className="as-report-block">
            <h4>대상 서버 추가</h4>
            <div className="as-detail-product-edit">
              <div className="as-linked-product-list">
                {editableLinkedProducts.map(product => (
                  <span
                    className={`as-linked-product-chip ${editableTargetCount > 1 ? 'is-removable' : ''}`}
                    key={product.productId}
                  >
                    <strong>{product.productName ?? product.productCode ?? `제품 #${product.productId}`}</strong>
                    {product.systemSerialNo ? <small>제품 S/N: {product.systemSerialNo}</small> : null}
                    {product.productCode ? <small>사내 S/N: {product.productCode}</small> : null}
                    {editableTargetCount > 1 && (
                      <button
                        type="button"
                        aria-label={`${product.productName ?? product.productCode ?? product.productId} 대상 서버에서 삭제`}
                        title="대상 서버에서 삭제"
                        onClick={() => setProductIdsToRemove(previous => [...previous, product.productId])}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
                {productsToAdd.map(product => (
                  <span className="as-linked-product-chip is-pending" key={`new-${product.id}`}>
                    <strong>{product.label}</strong>
                    <small>추가 예정</small>
                    <button
                      type="button"
                      aria-label={`${product.label} 추가 취소`}
                      title="대상 서버 추가 취소"
                      onClick={() => setProductsToAdd(previous => previous.filter(item => item.id !== product.id))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {freeProductInfo.trim() ? (
                  <span
                    className={`as-linked-product-chip ${
                      freeProductInfo.trim() !== (as.freeProductInfo ?? '').trim()
                        ? 'is-pending'
                        : (editableTargetCount > 1 ? 'is-removable' : '')
                    }`}
                  >
                    <strong>{freeProductInfo.trim()}</strong>
                    <small>
                      직접 입력
                      {freeProductInfo.trim() !== (as.freeProductInfo ?? '').trim() ? ' · 추가 예정' : ''}
                    </small>
                    {editableTargetCount > 1 && (
                      <button
                        type="button"
                        aria-label={`${freeProductInfo.trim()} 직접 입력 대상에서 삭제`}
                        title="대상 서버에서 삭제"
                        onClick={() => setFreeProductInfo('')}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ) : null}
              </div>
              <ProductSearchBox
                apiBaseUrl={apiBaseUrl}
                onSelect={handleProductSelect}
                placeholder="같은 증상의 납품 서버명/시리얼 검색 후 추가"
              />
              <span className="as-engineer-hint">현재 대상 서버 {editableTargetCount}대 · 저장하면 서버 추가·삭제가 반영됩니다.</span>
              {!freeProductInfo.trim() && (
                <label className="as-detail-inline-field as-detail-free-info-field">
                  <span>대상 서버 직접 입력</span>
                  <div className="as-detail-free-add-row">
                    <input
                      className="text-input as-detail-compact-control as-detail-compact-control--wide"
                      value={freeProductDraft}
                      onChange={e => setFreeProductDraft(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleFreeProductAdd();
                        }
                      }}
                      maxLength={255}
                      placeholder="서버명·시리얼 등 직접 입력"
                    />
                    <button
                      type="button"
                      className="ghost-button is-small"
                      onClick={handleFreeProductAdd}
                    >
                      추가
                    </button>
                  </div>
                </label>
              )}
            </div>
          </section>
        )}
        {isEditing && (
          <section className="as-report-block">
            <h4>작업 위치</h4>
            <label className="as-detail-inline-field as-detail-free-info-field">
              <span>작업 위치</span>
              <input
                className="text-input as-detail-compact-control as-detail-compact-control--wide"
                value={deliveryLocation}
                onChange={e => setDeliveryLocation(e.target.value)}
                maxLength={200}
                placeholder="작업 위치를 입력해주세요"
              />
            </label>
            <span className="as-engineer-hint">현재 기술지원 건에 표시할 작업 위치를 직접 수정할 수 있습니다.</span>
          </section>
        )}
        {isEditing && (
        <div className="as-detail-collapse-body">
        {isEditing && (
        <section className="as-report-block">
          <h4>기술지원 정보</h4>
          <div className="as-report-info-table is-editing">
            <div><span>접수일</span><strong>{as.inboundAt?.slice(0, 10) ?? as.createdAt?.slice(0, 10) ?? '-'}</strong></div>
            <div>
              <span>상태</span>
              {isEditing ? (
                <select
                  className="text-input as-date-input as-detail-compact-control"
                  value={status}
                  onChange={e => handleStatusDraftChange(e.target.value as AsStatus)}
                >
                  <option value="RECEIVED">{AS_STATUS_LABEL.RECEIVED}</option>
                  <option value="COMPLETED">{AS_STATUS_LABEL.COMPLETED}</option>
                </select>
              ) : (
                <strong>{AS_STATUS_LABEL[as.status]}</strong>
              )}
            </div>
            {/* 작성자 — 접수한 사람. 담당자와 별개이고, 귀속 정보라 권한자만 바꿀 수 있다.
                활동 기록 도입(2026-07-20) 이전 건은 비어 있어 여기서 채운다. */}
            <div className={isEditing ? undefined : 'as-people-cell'}>
              <span>작성자</span>
              {isEditing && canEditAuthor ? (
                <select
                  className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                  value={createdByUserId ?? ''}
                  onChange={e => setCreatedByUserId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">{as.createdByName ? '기존 작성자 유지' : '작성자 지정 안 함'}</option>
                  {users
                    .filter(u => u.id != null && u.status === 'ACTIVE')
                    .map(u => (
                      <option key={u.id ?? u.loginId} value={u.id ?? ''}>
                        {u.userName}
                        {u.initialCode ? ` · ${u.initialCode}` : ''}
                      </option>
                    ))}
                </select>
              ) : (
                <DisabledHint reason={isEditing && !canEditAuthor ? '작성자는 본인·부장급 이상·관리자만 변경할 수 있습니다.' : null}>
                  <strong>{as.createdByName || '-'}</strong>
                </DisabledHint>
              )}
            </div>
            <div className={isEditing ? undefined : 'as-people-cell'}>
              <span>담당자(처리)</span>
              {isEditing ? (
                <select
                  className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                  value={handledById ?? ''}
                  onChange={e => setHandledById(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">기존 담당자(처리) 유지</option>
                  {selectableHandlers.map(user => (
                    <option key={user.id ?? user.loginId} value={user.id ?? ''}>
                      {user.userName}
                      {user.initialCode ? ` · ${user.initialCode}` : ''}
                      {user.role ? ` · ${user.role}` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <strong>{as.handledByName || '-'}</strong>
              )}
            </div>
            <div className={isEditing ? undefined : 'as-people-cell'}>
              <span>영업담당자</span>
              {isEditing ? (
                <select
                  className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                  value={salesUserId ?? ''}
                  onChange={e => setSalesUserId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">미지정(해제)</option>
                  {users
                    .filter(u => u.id != null && u.status === 'ACTIVE' && u.role === 'SALES')
                    .map(u => (
                      <option key={u.id ?? u.loginId} value={u.id ?? ''}>
                        {u.userName}
                        {u.initialCode ? ` · ${u.initialCode}` : ''}
                      </option>
                    ))}
                </select>
              ) : (
                <strong>{as.salesUserName || '-'}</strong>
              )}
            </div>
            <div className="as-people-cell">
              <span>조립자</span>
              <strong>{as.assembleUserName || '-'}</strong>
            </div>
            <div className="as-people-cell">
              <span>QC 담당자</span>
              <strong>{as.qcUserName || '-'}</strong>
            </div>
            <div>
              <span>고객사 영업담당자</span>
              <DisabledHint
                reason={
                  as.customerId == null
                    ? '자유 접수 건이라 고객사가 없어 담당자를 고를 수 없습니다.'
                    : customerContacts.length === 0
                      ? '이 고객사에 등록된 담당자가 없습니다 — 고객사·사이트 탭에서 먼저 등록하세요.'
                      : null
                }
              >
                <select
                  className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                  value={customerContactId ?? ''}
                  onChange={e => setCustomerContactId(e.target.value ? Number(e.target.value) : null)}
                  disabled={as.customerId == null || customerContacts.length === 0}
                >
                  <option value="">
                    {as.customerId == null
                      ? '고객사 미지정'
                      : customerContacts.length === 0
                        ? '등록된 고객사 담당자 없음'
                        : '미지정'}
                  </option>
                  {customerContacts.map(contact => (
                    <option key={contact.id} value={contact.id ?? ''}>
                      {contact.contactName}
                      {contact.position ? ` (${contact.position})` : ''}
                      {contact.phoneNumber ? ` · ${contact.phoneNumber}` : ''}
                    </option>
                  ))}
                </select>
              </DisabledHint>
            </div>
            <div className="as-detail-additional-handlers">
              <span>추가 담당자</span>
              {isEditing ? (
                <div className="as-additional-handlers">
                  <select
                    className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                    value=""
                    onChange={e => {
                      const id = Number(e.target.value);
                      if (!id) return;
                      setAdditionalHandlerIds(prev =>
                        prev.includes(id) ? prev : [...prev, id],
                      );
                    }}
                  >
                    <option value="">담당자 추가</option>
                    {users
                      .filter(u => u.id != null && u.status === 'ACTIVE')
                      // 주 담당자(처리)·이미 추가된 사람은 후보에서 제외.
                      .filter(u => u.id !== handledById)
                      .filter(u => !additionalHandlerIds.includes(u.id as number))
                      .map(u => (
                        <option key={u.id ?? u.loginId} value={u.id ?? ''}>
                          {u.userName}
                          {u.initialCode ? ` · ${u.initialCode}` : ''}
                          {u.role ? ` · ${u.role}` : ''}
                        </option>
                      ))}
                  </select>
                  {additionalHandlerIds.length > 0 && (
                    <div className="as-handler-chips">
                      {additionalHandlerIds.map(id => {
                        const user = users.find(u => u.id === id);
                        // 목록에 없으면 응답 additionalHandlers 의 이름으로 폴백.
                        const fallbackName = (as.additionalHandlers ?? []).find(h => h.userId === id)?.userName;
                        return (
                          <span className="as-handler-chip" key={id}>
                            {user?.userName ?? fallbackName ?? `#${id}`}
                            <button
                              type="button"
                              aria-label={`${user?.userName ?? fallbackName ?? id} 제거`}
                              onClick={() =>
                                setAdditionalHandlerIds(prev => prev.filter(x => x !== id))
                              }
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <strong>
                  {(as.additionalHandlers ?? []).length > 0
                    ? as.additionalHandlers.map(h => h.userName).join(', ')
                    : '-'}
                </strong>
              )}
            </div>
            <div>
              <span>완료일</span>
              {isEditing ? (
                <DisabledHint reason={status !== 'COMPLETED' ? "완료일은 상태가 '완료'일 때만 입력할 수 있습니다 — 위의 상태를 먼저 완료로 바꾸세요." : null}>
                  <input
                    className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                    type="datetime-local" max="9999-12-31T23:59"
                    value={resolvedAt}
                    onChange={e => setResolvedAt(e.target.value)}
                    disabled={status !== 'COMPLETED'}
                  />
                </DisabledHint>
              ) : (
                <strong>{as.resolvedAt ? as.resolvedAt.replace('T', ' ').slice(0, 16) : '-'}</strong>
              )}
            </div>
            <div>
              <span>지원 유형</span>
              {isEditing ? (
                <select
                  className="text-input as-date-input as-detail-compact-control"
                  value={serviceType}
                  onChange={e => setServiceType((e.target.value || '') as AsServiceType | '')}
                >
                  <option value="">선택 안 함</option>
                  {AS_SERVICE_TYPES.map(t => <option key={t} value={t}>{AS_SERVICE_TYPE_LABEL[t]}</option>)}
                </select>
              ) : (
                <strong>{as.serviceType ? AS_SERVICE_TYPE_LABEL[as.serviceType] : '-'}</strong>
              )}
            </div>
          </div>
        </section>
        )}
        {isEditing && usesInboundAt(serviceType) && (
          <section className="as-report-block">
            <h4>{serviceType === 'GENERAL' ? '기술지원 정보' : '입고 정보'}</h4>
            <input
              className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
              type="date" max="9999-12-31"
              value={inboundAt}
              onChange={e => setInboundAt(e.target.value)}
            />
          </section>
        )}
        {isEditing && (
          <section className="as-report-block">
            <h4>연락처</h4>
            <div className="as-report-edit-grid as-report-edit-grid--contact">
              {usesVisitDate(serviceType) && (
                <label className="as-detail-inline-field">
                  <span>방문일</span>
                  <input
                    className="text-input as-date-input as-detail-compact-control"
                    type="date" max="9999-12-31"
                    value={visitDate}
                    onChange={e => setVisitDate(e.target.value)}
                  />
                </label>
              )}
              <label className="as-detail-inline-field as-detail-inline-field--wide">
                <span>등록 담당자</span>
                <DisabledHint reason={contacts.length === 0 ? '이 사이트에 등록된 담당자가 없습니다 — 고객사·사이트 탭에서 먼저 등록하세요.' : null}>
                  <select
                    className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                    value={siteContactId ?? ''}
                    onChange={e => handleSiteContactSelect(e.target.value)}
                    disabled={contacts.length === 0}
                  >
                    <option value="">
                      {contacts.length === 0 ? '등록된 담당자 없음' : '등록 담당자로 변경'}
                    </option>
                    {contacts.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.contactName}
                        {c.position ? ` (${c.position})` : ''}
                        {c.phoneNumber ? ` · ${c.phoneNumber}` : ''}
                        {c.isPrimary === 'Y' ? ' ★' : ''}
                      </option>
                    ))}
                  </select>
                </DisabledHint>
              </label>
              <label className="as-detail-inline-field">
                <span>담당자 이름</span>
                <input
                  className="text-input as-detail-compact-control"
                  value={siteContactName}
                  onChange={e => {
                    setSiteContactId(null);
                    setSiteContactName(e.target.value);
                  }}
                />
              </label>
              <label className="as-detail-inline-field">
                <span>연락처</span>
                <input
                  className="text-input as-detail-compact-control"
                  value={siteContactPhone}
                  onChange={e => {
                    setSiteContactId(null);
                    setSiteContactPhone(formatPhoneNumberInput(e.target.value));
                  }}
                  inputMode="numeric"
                  maxLength={13}
                />
              </label>
              <label className="as-detail-inline-field">
                <span>직책/메모</span>
                <input
                  className="text-input as-detail-compact-control"
                  value={siteContactPosition}
                  onChange={e => {
                    setSiteContactId(null);
                    setSiteContactPosition(e.target.value);
                  }}
                />
              </label>
            </div>
          </section>
        )}
        </div>
        )}

        {/* 작업 보고서(수정) — 보기 모드 본문은 위 eav-report. */}
        {isEditing && (
        <section className="as-report-block as-report-block--report as-report-main">
          <h4>작업 보고서</h4>
            <div className="as-detail-memo-wrap">
              <textarea
                className="text-input as-memo-input"
                value={workReport}
                onChange={e => setWorkReport(e.target.value)}
                rows={10}
                placeholder="원인 분석, 교체 부품, 조치 결과 등"
              />
            </div>
        </section>
        )}
        <section className="as-report-block as-attachment-row">
          <h4>첨부 파일</h4>
          <div className="as-attachment-panel">
            <div className="as-attachment-toolbar">
              {isEditing && (
                <label className={`ghost-button is-small as-upload-button ${isUploadingAttachment ? 'is-disabled' : ''}`}>
                  {isUploadingAttachment ? '업로드중…' : '파일 추가'}
                  <input
                    type="file"
                    accept={ATTACHMENT_ACCEPT}
                    multiple
                    disabled={isUploadingAttachment}
                    onChange={e => {
                      void handleUploadAttachment(e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              )}
              {isEditing && <span className="as-attachment-hint">{ATTACHMENT_HINT}</span>}
            </div>
            {isAttachmentLoading ? (
              <p className="as-attachment-empty">첨부 파일을 불러오는 중입니다.</p>
            ) : attachments.length === 0 ? (
              <p className="as-attachment-empty">등록된 첨부 파일이 없습니다.</p>
            ) : (
              <div className="as-attachment-grid">
                {attachments.map(attachment => {
                  const kind = fileKind(attachment.originalFileName, attachment.contentType);
                  const url = previewUrls[attachment.id];
                  return (
                  <div className="as-attachment-card" key={attachment.id}>
                    {kind.key === 'image' ? (
                      <button
                        className="as-attachment-thumb"
                        type="button"
                        onClick={() => setSelectedAttachment(attachment)}
                        title="사진 크게 보기"
                      >
                        {url ? (
                          <img src={url} alt={attachment.originalFileName} />
                        ) : (
                          <span>미리보기 없음</span>
                        )}
                      </button>
                    ) : (
                      <button
                        className="as-attachment-thumb as-attachment-file"
                        type="button"
                        title="새 탭에서 보기"
                          onClick={() => window.open(attachmentViewUrl('teratec', attachment.id, attachment.originalFileName), '_blank')}
                      >
                        <span className={`eaf-icon is-${kind.key}`}>{kind.label}</span>
                          <span className="as-attachment-filename">{attachment.originalFileName}</span>
                      </button>
                    )}
                    <div className="as-attachment-meta">
                      {kind.key === 'image' ? <span className="as-attachment-name" title={attachment.originalFileName}>{attachment.originalFileName}</span> : <span className="as-attachment-spacer" />}
                      <button
                          className="ghost-button is-small as-attachment-dl"
                          type="button"
                          title="새 탭에서 보기"
                          onClick={() => window.open(attachmentViewUrl('teratec', attachment.id, attachment.originalFileName), '_blank')}>
                          보기
                        </button>
                        {url && (
                        <button
                          className="ghost-button is-small as-attachment-dl"
                          type="button"
                          title="다운로드"
                          onClick={() => downloadBlobUrl(url, attachment.originalFileName)}
                        >
                          받기
                        </button>
                      )}
                      {isEditing && (
                        <button
                          className="ghost-button is-small as-attachment-delete"
                          type="button"
                          onClick={() => void handleDeleteAttachment(attachment.id)}
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ▸ 수정 이력 — 별도 접이식(보기 모드 전용, 기본 접힘). 펼칠 때 지연 로드. */}
        {!isEditing && (
          <>
            <button
              type="button"
              className={`as-detail-collapse-head ${isHistoryOpen ? 'is-open' : ''}`}
              onClick={() => void handleToggleHistory()}
              aria-expanded={isHistoryOpen}
            >
              <span className="as-detail-collapse-caret" aria-hidden>{isHistoryOpen ? '▾' : '▸'}</span>
              수정 이력
            </button>
            {isHistoryOpen && (
              <div className="as-detail-collapse-body as-modlog-body">
                {isModLogLoading ? (
                  <p className="as-modlog-empty">불러오는 중입니다.</p>
                ) : modLogs.length === 0 ? (
                  <p className="as-modlog-empty">수정 이력이 없습니다.</p>
                ) : (
                  <ul className="as-modlog-list">
                    {modLogs.map(log => (
                      <li className="as-modlog-item" key={log.id}>
                        <div className="as-modlog-item-head">
                          <strong>{log.modifiedByUserName ?? '시스템/알수없음'}</strong>
                          <span>{log.createdAt.replace('T', ' ').slice(0, 16)}</span>
                        </div>
                        <ul className="as-modlog-changes">
                          {log.changeSummary.split('\n').map((line, idx) => (
                            <li key={idx}>{line}</li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <div className="as-detail-actions">
        {isEditing ? (
          <>
            <button
              className="primary-button is-small"
              onClick={() => void handleSavePhase2()}
              disabled={isSavingPhase2}
            >
              {isSavingPhase2 ? '저장중…' : '수정 저장'}
            </button>
            <button
              className="ghost-button is-small"
              onClick={() => {
                resetDraft();
                setIsEditing(false);
              }}
              disabled={isSavingPhase2}
            >
              취소
            </button>
          </>
        ) : (
          <button className="ghost-button is-small" onClick={startEdit}>
            수정
          </button>
        )}
        {!isEditing && as.status !== 'COMPLETED' && (
          <button className="primary-button is-small" onClick={() => void onStatusChange(as, 'COMPLETED')}>
            완료 처리
          </button>
        )}
        {!isEditing && as.status !== 'RECEIVED' && (
          <button className="ghost-button is-small" onClick={() => void onStatusChange(as, 'RECEIVED')}>
            진행중으로 되돌리기
          </button>
        )}
        {/* 납품 상세로 가기 — 창을 겹치지 않고 이 창을 닫은 뒤 납품 상세를 연다. 서버가 여러 대면 서버마다 하나. */}
        {!isEditing && onOpenDelivery && as.linkedProducts.map(product => (
          <button
            key={product.productId}
            type="button"
            className="ghost-button is-small as-open-delivery-button"
            onClick={() => goDelivery(product.productId)}
            title={`${product.productName ?? product.productCode ?? '이 서버'}의 납품 상세로 갑니다`}
          >
            {as.linkedProducts.length > 1 ? `${product.productName ?? product.productCode ?? `#${product.productId}`} ` : ''}납품 상세로 가기 →
          </button>
        ))}
        <button className="danger-button is-small" onClick={() => void onDelete(as.id)}>
          삭제
        </button>
      </div>

      {selectedAttachment && previewUrls[selectedAttachment.id] && (
        <PhotoViewer
          photos={attachments.filter(a => previewUrls[a.id] && isImageAttachment(a)).map(a => ({ id: a.id, name: a.originalFileName, url: previewUrls[a.id] }))}
          currentId={selectedAttachment.id}
          onChange={id => setSelectedAttachment(attachments.find(a => a.id === id) ?? null)}
          onClose={() => setSelectedAttachment(null)}
        />
      )}

    </div>
  );

  if (!floating) return inner;

  return (
    <div
      ref={cardRef}
      className="as-detail-floating eav-floating"
      role="dialog"
      style={pos ? { left: pos.x, top: pos.y, zIndex } : { zIndex, visibility: 'hidden' }}
      onMouseDown={() => onFocus?.()}>
      {inner}
    </div>
  );
}
