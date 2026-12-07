import { formatDateInput } from '../../utils/dateRange';
import { ATTACHMENT_ACCEPT, ATTACHMENT_HINT } from './attachmentKind';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import {
  createSiteContact,
  createAsRequest,
  createCustomerContact,
  deleteAsRequest,
  fetchCustomerContacts,
  fetchServerProduct,
  fetchSiteContacts,
  fetchSupportTicket,
  fetchSupportTicketOpenSuggestions,
  searchAsRequests,
  searchSupportTickets,
  updateAsRequest,
  uploadAsRequestAttachment,
} from '../../api';
import { suggestProducts } from '../../api/productQueryApi';
import { useAutocomplete } from '../../hooks/useAutocomplete';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useFloatingDrag } from '../../hooks/useFloatingDrag';
import type {
  AppUserDto,
  AsRequestDto,
  AsServiceType,
  AsStatus,
  CustomerContactDto,
  InventoryBundle,
  ProductGroupRow,
  ProductSuggestionDto,
  SiteContactDto,
  SupportTicketDto,
  SupportTicketSummaryDto,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { formatPhoneNumberInput } from '../../utils/phoneFormat';
import { GroupDetailModal } from '../deliveries/GroupDetailModal';
import { AsDetailPanel } from './AsDetailPanel';
import { AS_SERVICE_TYPE_LABEL, AS_SERVICE_TYPES, dateInputToInboundAt, inboundAtLabel, usesInboundAt, usesVisitDate } from './asListShared';
import { caseEntryDate, CaseRow, TicketLine, TicketTimeline } from './caseShared';

// 하위/연관 화면(AsDetailPanel, EnterpriseAsManagementView)이 기존 import 경로를 유지하도록
// 공유 모듈(asListShared)의 라벨을 그대로 re-export 한다.
export { AS_SERVICE_TYPE_LABEL };

export type AsFormState = {
  productId: number | null;
  productIds: number[];
  selectedProducts: ProductSuggestionDto[];
  // '제품 모름' 모드. true 면 productId 대신 freeProductInfo 자유 입력으로 접수.
  productUnknown: boolean;
  freeProductInfo: string;
  // 제품에 등록된 납품 사이트를 작업 위치로 자동 채우고, 없으면 접수자가 직접 적는다.
  deliveryLocation: string;
  siteId: number | null;
  // 선택한 제품의 고객사 id (고객사 담당자 fetch / 영업담당 fallback 용). 자유접수면 null.
  customerId: number | null;
  issueSummary: string;
  serviceType: AsServiceType | '';
  // 'site' = 사이트 담당자 / 'customer' = 고객사 담당자 / 'direct' = 직접 입력
  contactSource: 'site' | 'customer' | 'direct';
  siteContactId: number | null;
  // 선택한 고객사 담당자 id (contactSource='customer' 일 때). 전송 시 customerContactId.
  customerContactId: number | null;
  siteContactName: string;
  siteContactPhone: string;
  siteContactPosition: string;
  saveDirectContact: boolean;
  inboundAt: string;
  visitDate: string;
  workReport: string;
  // 출장 엔지니어 — null 이면 접수자(currentUser) 가 처리자.
  handledById: number | null;
  handledByQuery: string; // 자동완성 입력값
  // 추가 담당자(주 담당자와 별개, 여러 명). 등록 직원(AppUser) id 목록.
  additionalHandlerIds: number[];
  // AS 건 영업담당자 (AppUser id). 제품/고객사 salesOwner 자동표시 + 변경 가능.
  salesUserId: number | null;
  salesUserQuery: string; // 영업담당자 자동완성 입력값
  // 선택한 제품의 조립자/QC(읽기 전용 표시 전용). 자유접수면 null. 저장엔 보내지 않음(제품 파생).
  assembleUserName: string | null;
  qcUserName: string | null;
  // 출처 TimeTree 이벤트 uuid. 내 일정 카드 prefill 로 주입됨(수동 접수는 null).
  timetreeEventUuid?: string | null;
};

// 접수 폼 기본값. currentUser 를 출장 엔지니어(처리자) 기본으로 채운다.
function emptyAsForm(currentUser: AppUserDto | null): AsFormState {
  return {
    productId: null,
    productIds: [],
    selectedProducts: [],
    productUnknown: false,
    freeProductInfo: '',
    deliveryLocation: '',
    siteId: null,
    customerId: null,
    issueSummary: '',
    serviceType: '',
    contactSource: 'direct',
    siteContactId: null,
    customerContactId: null,
    siteContactName: '',
    siteContactPhone: '',
    siteContactPosition: '',
    saveDirectContact: false,
    // 날짜 칸 기본값은 오늘(로컬 날짜) — 다른 날이면 직접 고친다.
    inboundAt: formatDateInput(new Date()),
    visitDate: formatDateInput(new Date()),
    workReport: '',
    handledById: currentUser?.id ?? null,
    handledByQuery: currentUser?.userName ?? '',
    additionalHandlerIds: [],
    salesUserId: null,
    salesUserQuery: '',
    assembleUserName: null,
    qcUserName: null,
    timetreeEventUuid: null,
  };
}

function formatDeliveryLocation(siteName?: string | null, siteRegion?: string | null) {
  const name = siteName?.trim();
  const region = siteRegion?.trim();
  if (!name) return region ?? '';
  return region ? `${name} (${region})` : name;
}

// 케이스 두 줄의 2줄 앞머리 — 고객사·사이트.
function CaseLine({ ticket }: { ticket: SupportTicketSummaryDto }) {
  return <TicketLine ticket={ticket} place={[ticket.customerName, ticket.siteName]} />;
}

// 건별 줄의 대상 — 고객사 · 서버 모델(자유 접수면 입력값). 사내 S/N·작업 위치 등은 상세에만.
function caseRowTarget(as: AsRequestDto): string {
  return [as.customerName, as.productName ?? as.freeProductInfo].filter(Boolean).join(' · ') || '제품 미지정';
}

export function AsManagementView({
  apiBaseUrl,
  bundle,
  currentUser,
  onNotify,
  initialForm,
  onPrefillConsumed,
  focusItem,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onNotify: NotifyHandler;
  // 외부(대시보드 TimeTree→AS접수)에서 폼을 미리 채워 열 때의 시드값.
  initialForm?: Partial<AsFormState>;
  onPrefillConsumed?: () => void;
  // 외부(활동 기록 행 클릭)에서 특정 A/S 건 상세를 자동으로 열 때의 신호. nonce 로 재클릭도 발화.
  focusItem?: { id: number; nonce: number };
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AsStatus>('RECEIVED');
  const [results, setResults] = useState<AsRequestDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  // 상세창을 동시에 여러 개 띄울 수 있게 배열로 관리. 배열 뒤쪽일수록 위(zIndex↑)에 쌓인다.
  const [openAsList, setOpenAsList] = useState<AsRequestDto[]>([]);
  const openDetail = (as: AsRequestDto) =>
    setOpenAsList(prev => [...prev.filter(x => x.id !== as.id), as]);
  const closeDetail = (id: number) =>
    setOpenAsList(prev => prev.filter(x => x.id !== id));
  const focusDetail = (id: number) =>
    setOpenAsList(prev => {
      if (prev[prev.length - 1]?.id === id) return prev;
      const target = prev.find(x => x.id === id);
      if (!target) return prev;
      return [...prev.filter(x => x.id !== id), target];
    });
  // 납품 상세(GroupDetailModal) — 한 번에 하나만 띄운다(단일 인스턴스).
  // 카드에서 누른 서버(productId)를 다시 읽어 정확한 그룹키(customerId·shipDate·productName·siteId)로 연다.
  const [openDeliveryRow, setOpenDeliveryRow] = useState<ProductGroupRow | null>(null);
  const handleOpenDelivery = useCallback(async (productId: number) => {
    try {
      const product = await fetchServerProduct(apiBaseUrl, productId);
      if (product.customerId == null || !product.shipDate || !product.productName) {
        onNotify('이 서버에는 납품 상세를 열 수 있는 정보가 부족합니다.', 'info');
        return;
      }
      // GroupDetailModal 은 마운트 시 fetchGroupDetail(그룹키 4개)로 본문을 자동 로드한다.
      // 클릭한 서버 자체에서 키를 가져와, 여러 대상 서버 중 어떤 카드를 눌러도 정확히 연다.
      setOpenDeliveryRow({
        groupId: product.id ?? productId,
        productName: product.productName,
        customerId: product.customerId,
        customerName: product.customerName ?? '-',
        siteId: product.siteId ?? null,
        siteName: product.siteName ?? null,
        shipDate: product.shipDate,
        totalQty: 0,
        productCount: 0,
        labelStart: null,
        labelEnd: null,
        status: null,
        additionalAssignees: [],
      });
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '납품 상세 조회 실패', 'error');
    }
  }, [apiBaseUrl, onNotify]);
  const [showForm, setShowForm] = useState(false);
  // 접수 폼을 백드롭/블러 없는 드래그 가능 플로팅 카드로 띄운다(AsDetailPanel/IssueCreateForm 과 동일 패턴).
  const { cardRef: formCardRef, pos: formPos, startDrag: startFormDrag } = useFloatingDrag({ defaultWidth: 1056 });
  // 초기엔 handledById=null(아래 handlerInitRef effect 가 마운트 시 currentUser 로 1회 채움).
  const [form, setForm] = useState<AsFormState>(() => emptyAsForm(null));
  // 폼 마운트 시 한 번만 현재 사용자로 출장 엔지니어 초기화. 사용자가 입력을 비웠을 때
  // useEffect 가 다시 채우면 무한 핑퐁(화면 떨림)이 일어나므로 ref 가드로 1회만.
  const handlerInitRef = useRef(false);
  useEffect(() => {
    if (handlerInitRef.current) return;
    if (!currentUser?.id) return;
    handlerInitRef.current = true;
    setForm(f => ({
      ...f,
      handledById: currentUser.id ?? null,
      handledByQuery: currentUser.userName ?? '',
    }));
  }, [currentUser]);

  // 외부 prefill(TimeTree→AS접수)이 들어오면 폼을 시드하고 연다. 소비 후 부모에게 알려 초기화.
  useEffect(() => {
    if (!initialForm) return;
    setForm({ ...emptyAsForm(currentUser), ...initialForm });
    setShowForm(true);
    onPrefillConsumed?.();
    // currentUser/onPrefillConsumed 는 시드 시점값으로 충분 — initialForm 변화에만 반응.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialForm]);

  const [siteContacts, setSiteContacts] = useState<SiteContactDto[]>([]);
  const [isLoadingContacts, setIsLoadingContacts] = useState(false);
  // 고객사 담당자(제품→고객사 id 로 fetch). 사이트 담당자와 함께 선택 소스로 제공.
  const [customerContacts, setCustomerContacts] = useState<CustomerContactDto[]>([]);
  const [isLoadingCustomerContacts, setIsLoadingCustomerContacts] = useState(false);
  // 그 자리에서 고객사 담당자 추가하는 미니 폼.
  const [newCustomerContact, setNewCustomerContact] = useState({ contactName: '', phoneNumber: '', position: '' });
  const [isAddingCustomerContact, setIsAddingCustomerContact] = useState(false);
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [suggestionIndex, setSuggestionIndex] = useState(-1);

  // 250ms 디바운스 + AbortController로 자동완성 폭주 방지
  const productSuggestFetcher = useCallback(
    (q: string, signal: AbortSignal) =>
      suggestProducts(apiBaseUrl, q, 10, signal).then(items =>
        items.filter(s => s.type === 'PRODUCT' || s.type === 'LABEL'),
      ),
    [apiBaseUrl],
  );
  const handleSuggestError = useCallback(
    (e: unknown) => onNotify(e instanceof Error ? `제품 검색 실패: ${e.message}` : '제품 검색 실패', 'error'),
    [onNotify],
  );
  const { results: productSuggestions, setResults: setProductSuggestions } =
    useAutocomplete<ProductSuggestionDto>({
      query: productSearchQuery,
      fetcher: productSuggestFetcher,
      delay: 250,
      onError: handleSuggestError,
    });
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const appendPendingPhotos = useCallback((files: FileList | null) => {
    const nextFiles = Array.from(files ?? []);
    if (nextFiles.length === 0) return;
    setPendingPhotos(current => {
      const seen = new Set(current.map(file => `${file.name}-${file.size}-${file.lastModified}`));
      const merged = [...current];
      nextFiles.forEach(file => {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(file);
        }
      });
      return merged;
    });
  }, []);

  // ── 케이스: 접수 창의 새 케이스 / 기존 케이스에 이어서 ──
  const [ticketMode, setTicketMode] = useState<'NEW' | 'CONTINUE'>('NEW');
  const [ticketQuery, setTicketQuery] = useState('');
  const [ticketCandidates, setTicketCandidates] = useState<SupportTicketSummaryDto[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketSummaryDto | null>(null);
  const [openSuggestions, setOpenSuggestions] = useState<SupportTicketSummaryDto[]>([]);

  // ── 목록 보기: 케이스별 / 건별 ──
  const [listTab, setListTab] = useState<'TICKET' | 'ENTRY'>('TICKET');
  const [tickets, setTickets] = useState<SupportTicketSummaryDto[]>([]);
  const [expandedTicketId, setExpandedTicketId] = useState<number | null>(null);
  // 펼친 케이스의 지원 타임라인 — id 별로 담아 늦게 온 응답이 다른 케이스를 덮지 않게.
  const [ticketDetails, setTicketDetails] = useState<Record<number, SupportTicketDto>>({});

  const handleSearch = useCallback(async () => {
    setIsLoading(true);
    try {
      const [data, ticketData] = await Promise.all([
        searchAsRequests(apiBaseUrl, searchQuery),
        searchSupportTickets(apiBaseUrl, searchQuery),
      ]);
      setResults(data);
      setTickets(ticketData);
      // 검색어로 찾았는데 기본 필터(진행중) 때문에 "없습니다"로 뜨지 않게, 검색 결과는 전체를 보여준다.
      if (searchQuery.trim()) setStatusFilter('ALL');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 조회 실패', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, searchQuery, onNotify]);

  useEffect(() => {
    void handleSearch();
  }, []);

  // 펼친 케이스의 지원 타임라인. 지원 건을 바꾼 뒤에도 이걸로 다시 받는다.
  const loadTicketDetail = useCallback(async (id: number) => {
    try {
      const detail = await fetchSupportTicket(apiBaseUrl, id);
      setTicketDetails(prev => ({ ...prev, [id]: detail }));
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '케이스 조회 실패', 'error');
    }
  }, [apiBaseUrl, onNotify]);

  const toggleTicket = (id: number) => {
    if (expandedTicketId === id) { setExpandedTicketId(null); return; }
    setExpandedTicketId(id);
    void loadTicketDetail(id);
  };

  // 지원 건 저장·상태 변경·삭제 뒤 케이스 목록과 펼친 타임라인을 맞춘다.
  const refreshTickets = async () => {
    let next: SupportTicketSummaryDto[] | null = null;
    try {
      next = await searchSupportTickets(apiBaseUrl, searchQuery);
      setTickets(next);
    } catch { /* 목록 갱신 실패는 다음 검색에서 회복 */ }
    if (expandedTicketId == null) return;
    // 마지막 지원 건을 지우면 케이스도 사라진다 — 그땐 펼침만 닫는다.
    if (next && !next.some(t => t.id === expandedTicketId)) { setExpandedTicketId(null); return; }
    await loadTicketDetail(expandedTicketId);
  };

  // 활동 기록 → 특정 건 포커스: results 로드 후 해당 건을 찾아 상세를 자동으로 연다.
  // 기본 필터(접수)에 안 걸리는 건일 수 있어 필터를 전체로 풀고, nonce 로 1회만 발화.
  const handledFocusNonce = useRef(0);
  useEffect(() => {
    if (!focusItem || focusItem.nonce === handledFocusNonce.current || results.length === 0) return;
    const target = results.find(r => r.id === focusItem.id);
    if (!target) return;
    handledFocusNonce.current = focusItem.nonce;
    setStatusFilter('ALL');
    openDetail(target);
    // openDetail 은 setState 래퍼라 의존성 불필요.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusItem, results]);

  // 필터 탭을 전환할 때만 안 맞는 열린 창을 닫는다.
  // openAsList 를 의존성에 두면 상세에서 '완료 처리'(접수→완료)하는 순간 effect 가 돌아
  // 상세 창이 닫혀버린다("완료하면 내역이 안 보임"). statusFilter 변경에만 반응하게 하고,
  // openAsList 는 함수형 업데이트로 최신값을 읽어 완료 처리 후에도 상세 내용이 유지되도록 한다.
  useEffect(() => {
    if (statusFilter === 'ALL') return;
    setOpenAsList(prev => prev.filter(x => x.status === statusFilter));
  }, [statusFilter]);

  // 검색/재로드로 results 가 갱신되면 열린 창의 각 항목도 새 results 의 동일 id 로 동기화한다.
  // 케이스 타임라인에서 연 건은 검색 결과에 없을 수 있어 그대로 둔다(삭제는 handleDelete 가 닫는다).
  useEffect(() => {
    setOpenAsList(prev => prev.map(x => results.find(r => r.id === x.id) ?? x));
  }, [results]);

  const handleProductSearch = useCallback((q: string) => {
    setProductSearchQuery(q);
    setSuggestionIndex(-1);
  }, []);

  // 첫 제품의 사이트·고객사·작업 위치·조립/QC·영업담당과 담당자 목록을 채운다(제품 선택·케이스 미리 채움 공용).
  const loadProductContext = useCallback((productId: number) => {
    setIsLoadingContacts(true);
    fetchServerProduct(apiBaseUrl, productId)
      .then(product => {
        const customerId = product.customerId ?? null;
        setForm(f => ({
          ...f,
          siteId: product.siteId ?? null,
          customerId,
          // 등록된 납품 사이트가 있으면 작업 위치로 자동 채운다. 없으면 빈 칸을 남겨 직접 입력을 받는다.
          deliveryLocation: formatDeliveryLocation(product.siteName, product.siteRegion),
          // 조립자/QC 는 제품에서 파생 — 읽기 전용 표시 전용(저장 페이로드엔 안 보냄).
          assembleUserName: product.assembleUserName ?? null,
          qcUserName: product.qcUserName ?? null,
          // 영업 정보: 제품 salesOwner 우선 → 없으면 고객사 salesOwner fallback → 없으면 미지정(직접 선택).
          ...(() => {
            const productSalesId = product.salesOwnerUserId ?? null;
            const productSalesName = product.salesOwnerName ?? null;
            if (productSalesId != null) {
              return { salesUserId: productSalesId, salesUserQuery: productSalesName ?? '' };
            }
            const customer = (bundle.customers ?? []).find(c => c.id === customerId);
            if (customer?.salesOwnerId != null) {
              return { salesUserId: customer.salesOwnerId, salesUserQuery: customer.salesOwnerName ?? '' };
            }
            return { salesUserId: null, salesUserQuery: '' };
          })(),
        }));
        // 고객사 담당자 fetch (병렬 로드, 사이트 담당자와 별개).
        if (customerId != null) {
          setIsLoadingCustomerContacts(true);
          fetchCustomerContacts(apiBaseUrl, customerId)
            .then(list => {
              setCustomerContacts(list);
              // 고객사 담당자 기본 자동선택: 목록 첫 번째를 기본값으로.
              // (CustomerContactDto 에는 주 담당자 개념이 없어 첫 번째를 기본으로 둔다.)
              // "같으면 자동, 다르면 직접 변경/추가" — 사용자가 바꿀 수 있게 값만 기본 세팅.
              const defaultContact = list[0];
              if (defaultContact?.id != null) {
                setForm(f => ({ ...f, customerContactId: defaultContact.id ?? null }));
              }
            })
            .catch(() => setCustomerContacts([]))
            .finally(() => setIsLoadingCustomerContacts(false));
        }
        if (!product.siteId) {
          setSiteContacts([]);
          return;
        }
        return fetchSiteContacts(apiBaseUrl, product.siteId)
          .then(contacts => {
            setSiteContacts(contacts);
            const primary = contacts.find(contact => contact.isPrimary === 'Y') ?? contacts[0];
            if (primary?.id) {
              setForm(f => ({ ...f, siteContactId: primary.id ?? null }));
            }
          });
      })
      .catch(e => {
        onNotify(e instanceof Error ? `고객사 담당자 조회 실패: ${e.message}` : '고객사 담당자 조회 실패', 'error');
        setSiteContacts([]);
      })
      .finally(() => setIsLoadingContacts(false));
  }, [apiBaseUrl, onNotify, bundle.customers]);

  const selectSuggestion = useCallback((s: ProductSuggestionDto) => {
    const existingProductIds = form.productIds.length > 0
      ? form.productIds
      : (form.productId != null ? [form.productId] : []);
    if (existingProductIds.includes(s.id)) {
      setProductSearchQuery('');
      setProductSuggestions([]);
      setSuggestionIndex(-1);
      return;
    }
    const isFirstProduct = existingProductIds.length === 0;
    setForm(f => ({
      ...f,
      productId: f.productId ?? s.id,
      productIds: [...existingProductIds, s.id],
      selectedProducts: [...f.selectedProducts, s],
      ...(isFirstProduct ? {
        siteId: null,
        customerId: null,
        siteContactId: null,
        customerContactId: null,
        assembleUserName: null,
        qcUserName: null,
        deliveryLocation: '',
      } : {}),
    }));
    setProductSearchQuery('');
    setProductSuggestions([]);
    setSuggestionIndex(-1);
    if (!isFirstProduct) return;
    setSiteContacts([]);
    setCustomerContacts([]);

    loadProductContext(s.id);
  }, [loadProductContext, form.productId, form.productIds, setProductSuggestions]);

  const removeSelectedProduct = useCallback((productId: number) => {
    setForm(current => {
      const productIds = current.productIds.filter(id => id !== productId);
      return {
        ...current,
        productIds,
        selectedProducts: current.selectedProducts.filter(product => product.id !== productId),
        productId: productIds[0] ?? null,
        ...(productIds.length === 0 ? {
          siteId: null,
          customerId: null,
          siteContactId: null,
          customerContactId: null,
          assembleUserName: null,
          qcUserName: null,
          deliveryLocation: '',
        } : {}),
      };
    });
    if (form.productIds.length <= 1) {
      setSiteContacts([]);
      setCustomerContacts([]);
    }
  }, [form.productIds.length]);

  const handleProductKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (productSuggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSuggestionIndex(i => Math.min(i + 1, productSuggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSuggestionIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestionIndex >= 0 && suggestionIndex < productSuggestions.length) {
        selectSuggestion(productSuggestions[suggestionIndex]);
      }
    } else if (e.key === 'Escape') {
      setProductSuggestions([]);
      setSuggestionIndex(-1);
    }
  }, [productSuggestions, suggestionIndex, selectSuggestion]);

  // 고객사 담당자를 그 자리에서 추가 → 목록 갱신 + 방금 추가한 담당자를 선택.
  const handleAddCustomerContact = async () => {
    if (form.customerId == null) return;
    const name = newCustomerContact.contactName.trim();
    if (!name) { onNotify('담당자 이름을 입력해주세요.', 'error'); return; }
    setIsAddingCustomerContact(true);
    try {
      const created = await createCustomerContact(apiBaseUrl, form.customerId, {
        customerId: form.customerId,
        contactName: name,
        phoneNumber: newCustomerContact.phoneNumber.trim() || null,
        position: newCustomerContact.position.trim() || null,
      });
      setCustomerContacts(prev => [...prev, created]);
      setForm(f => ({ ...f, customerContactId: created.id ?? null }));
      setNewCustomerContact({ contactName: '', phoneNumber: '', position: '' });
      onNotify(`고객사 담당자 "${name}" 추가 완료`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '고객사 담당자 추가 실패', 'error');
    } finally {
      setIsAddingCustomerContact(false);
    }
  };

  // ── 케이스 검색('#12'·'12'·검색어) — 이어서 모드에서 케이스를 아직 안 골랐을 때만 ──
  const debouncedTicketQuery = useDebouncedValue(ticketQuery, 250);
  useEffect(() => {
    const q = debouncedTicketQuery.trim();
    if (ticketMode !== 'CONTINUE' || selectedTicket || !q) {
      setTicketCandidates([]);
      return;
    }
    const controller = new AbortController();
    searchSupportTickets(apiBaseUrl, q)
      .then(data => { if (!controller.signal.aborted) setTicketCandidates(data); })
      .catch(e => {
        if (!controller.signal.aborted) onNotify(e instanceof Error ? e.message : '케이스 검색 실패', 'error');
      });
    return () => controller.abort();
  }, [debouncedTicketQuery, ticketMode, selectedTicket, apiBaseUrl, onNotify]);

  // ── 새 케이스 모드: 같은 제품·고객사의 진행중 케이스 안내 ──
  const formCustomerName = (bundle.customers ?? []).find(c => c.id === form.customerId)?.customerName ?? null;
  useEffect(() => {
    if (!showForm || ticketMode !== 'NEW' || (form.productId == null && !formCustomerName)) {
      setOpenSuggestions([]);
      return;
    }
    const controller = new AbortController();
    fetchSupportTicketOpenSuggestions(apiBaseUrl, { productId: form.productId, customerName: formCustomerName })
      .then(data => { if (!controller.signal.aborted) setOpenSuggestions(data); })
      // 안내용이라 실패해도 접수는 막지 않는다.
      .catch(() => { if (!controller.signal.aborted) setOpenSuggestions([]); });
    return () => controller.abort();
  }, [showForm, ticketMode, form.productId, formCustomerName, apiBaseUrl]);

  // 케이스를 고른 순서가 뒤바뀌어 늦게 온 응답이 폼을 덮지 않게 마지막 선택만 반영한다.
  const prefillTokenRef = useRef(0);
  // 케이스 가장 최근 지원 건의 대상 서버·고객사·현장 담당자로 폼을 채운다. 처리 유형은 비워 둔다. 채운 뒤에도 바꿀 수 있다.
  const prefillFromTicket = async (ticketId: number) => {
    const token = ++prefillTokenRef.current;
    try {
      const detail = ticketDetails[ticketId] ?? await fetchSupportTicket(apiBaseUrl, ticketId);
      const last = detail.entries[0]; // entries 는 최근 날짜가 먼저
      if (!last || token !== prefillTokenRef.current) return;
      const products: ProductSuggestionDto[] = last.linkedProducts.length > 0
        ? last.linkedProducts.map(p => ({
          type: 'PRODUCT' as const,
          id: p.productId,
          label: p.productName ?? p.productCode ?? `#${p.productId}`,
          subLabel: p.customerName ?? null,
          productCode: p.productCode,
          systemSerialNo: p.systemSerialNo,
        }))
        : last.productId != null
          ? [{
            type: 'PRODUCT' as const,
            id: last.productId,
            label: last.productName ?? last.productCode ?? `#${last.productId}`,
            subLabel: last.customerName ?? null,
            productCode: last.productCode,
            systemSerialNo: last.systemSerialNo,
          }]
          : [];
      setForm(f => ({
        ...f,
        productUnknown: products.length === 0,
        freeProductInfo: products.length === 0 ? last.freeProductInfo ?? '' : '',
        productId: products[0]?.id ?? null,
        productIds: products.map(p => p.id),
        selectedProducts: products,
        siteId: null,
        customerId: null,
        siteContactId: null,
        customerContactId: null,
        deliveryLocation: last.deliveryLocation ?? '',
        serviceType: '',
        contactSource: 'direct',
        siteContactName: last.siteContactName ?? '',
        siteContactPhone: last.siteContactPhone ?? '',
        siteContactPosition: last.siteContactPosition ?? '',
      }));
      setSiteContacts([]);
      setCustomerContacts([]);
      if (products[0]) loadProductContext(products[0].id);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '케이스 정보를 불러오지 못했습니다. 제품을 직접 골라주세요.', 'error');
    }
  };

  // prefill=false: 새 케이스 모드 배너에서 고를 때 — 이미 고른 제품·입력값을 그대로 둔다.
  const chooseTicket = (ticket: SupportTicketSummaryDto, prefill = true) => {
    setTicketMode('CONTINUE');
    setSelectedTicket(ticket);
    setTicketQuery('');
    setTicketCandidates([]);
    if (prefill) void prefillFromTicket(ticket.id);
  };

  const resetTicketForm = () => {
    setTicketMode('NEW');
    setTicketQuery('');
    setTicketCandidates([]);
    setSelectedTicket(null);
    setOpenSuggestions([]);
  };

  // 케이스 [지원 추가] — 이어서 모드 + 그 케이스 선택 상태로 연다.
  const openContinueForm = (ticket: SupportTicketSummaryDto) => {
    handleCloseForm();
    chooseTicket(ticket);
    setShowForm(true);
  };

  // 모달 닫기(✕/취소/백드롭) — 폼/연관 상태를 접수 직후와 동일하게 초기화한다.
  const handleCloseForm = useCallback(() => {
    setShowForm(false);
    resetTicketForm();
    setForm(emptyAsForm(currentUser));
    setProductSearchQuery('');
    setProductSuggestions([]);
    setSuggestionIndex(-1);
    setSiteContacts([]);
    setCustomerContacts([]);
    setNewCustomerContact({ contactName: '', phoneNumber: '', position: '' });
    setPendingPhotos([]);
  }, [currentUser, setProductSuggestions]);

  const handleCreate = async () => {
    // 제품 모름 모드면 자유 입력값이 필수, 아니면 productId 가 필수.
    if (form.productUnknown) {
      if (!form.freeProductInfo.trim()) { onNotify('제품 정보를 입력해주세요.', 'error'); return; }
    } else if (form.productIds.length === 0 && !form.productId) {
      onNotify('제품을 선택해주세요.', 'error'); return;
    }
    if (!form.issueSummary.trim()) { onNotify('증상을 입력해주세요.', 'error'); return; }
    const continueTicketId = ticketMode === 'CONTINUE' ? selectedTicket?.id ?? null : null;
    if (ticketMode === 'CONTINUE' && continueTicketId == null) {
      onNotify('이어서 접수할 케이스를 골라주세요.', 'error'); return;
    }
    // 방문일 필수는 현장지원에서만.
    if (usesVisitDate(form.serviceType) && !form.visitDate) {
      onNotify('방문일을 선택해주세요.', 'error'); return;
    }
    // 연락처(담당자) 검증은 두 유형 공통 — contactSource 별 필수값을 항상 확인한다.
    if (form.contactSource === 'site' && !form.siteContactId) { onNotify('고객사 기술지원 담당자를 선택해주세요.', 'error'); return; }
    if (form.contactSource === 'customer' && !form.customerContactId) { onNotify('고객사 담당자를 선택해주세요.', 'error'); return; }
    if (form.contactSource === 'direct' && !form.siteContactName.trim()) { onNotify('담당자 이름을 입력해주세요.', 'error'); return; }
    if (form.contactSource === 'direct' && form.saveDirectContact && !form.siteContactPhone.trim()) {
      onNotify('담당자 목록에 저장하려면 연락처를 입력해주세요.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const isFieldVisit = usesVisitDate(form.serviceType);
      // 연락처/담당자 정보는 두 유형(입고/출장) 공통으로 저장한다. 유형별로 다른 건 날짜뿐.
      // 스냅샷 3종(name/phone/position)은 항상 진실. 소스에 따라 스냅샷을 채운다.
      let siteContactId: number | null = null;
      let customerContactId: number | null = null;
      let snapName: string | null = null;
      let snapPhone: string | null = null;
      let snapPosition: string | null = null;

      if (form.contactSource === 'site') {
        siteContactId = form.siteContactId;
        const picked = siteContacts.find(c => c.id === form.siteContactId);
        snapName = picked?.contactName ?? null;
        snapPhone = picked?.phoneNumber ?? null;
        snapPosition = picked?.position ?? null;
      } else if (form.contactSource === 'customer') {
        customerContactId = form.customerContactId;
        const picked = customerContacts.find(c => c.id === form.customerContactId);
        snapName = picked?.contactName ?? null;
        snapPhone = picked?.phoneNumber ?? null;
        snapPosition = picked?.position ?? null;
      } else {
        // 직접 입력
        snapName = form.siteContactName.trim() || null;
        snapPhone = form.siteContactPhone.trim() || null;
        snapPosition = form.siteContactPosition.trim() || null;
        // 고객사 AS 담당자로 저장 옵션
        if (form.saveDirectContact && form.siteId) {
          const createdContact = await createSiteContact(apiBaseUrl, {
            siteId: form.siteId,
            contactName: form.siteContactName.trim(),
            phoneNumber: form.siteContactPhone.trim(),
            position: form.siteContactPosition.trim() || null,
            isPrimary: 'N',
          });
          siteContactId = createdContact.id ?? null;
        }
      }

      const created = await createAsRequest(apiBaseUrl, {
        productId: form.productUnknown ? null : (form.productIds[0] ?? form.productId),
        productIds: form.productUnknown ? [] : (form.productIds.length > 0 ? form.productIds : [form.productId as number]),
        freeProductInfo: form.productUnknown ? form.freeProductInfo.trim() : null,
        deliveryLocation: form.deliveryLocation.trim() || null,
        issueSummary: form.issueSummary,
        serviceType: form.serviceType || null,
        // 연락처/담당자는 유형 무관 항상 전송(스냅샷이 진실).
        siteContactId,
        customerContactId,
        siteContactName: snapName,
        siteContactPhone: snapPhone,
        siteContactPosition: snapPosition,
        inboundAt: usesInboundAt(form.serviceType) ? dateInputToInboundAt(form.inboundAt) : null,
        visitDate: isFieldVisit && form.visitDate ? form.visitDate : null,
        workReport: form.workReport || null,
        handledById: form.handledById,
        salesUserId: form.salesUserId,
        timetreeEventUuid: form.timetreeEventUuid ?? null,
        // null = 새 케이스 발행.
        ticketId: continueTicketId,
        // 추가 담당자: 선택된 게 있을 때만 전송(없으면 키 생략).
        ...(form.additionalHandlerIds.length > 0
          ? { additionalHandlerUserIds: form.additionalHandlerIds }
          : {}),
      });
      for (const photo of pendingPhotos) {
        await uploadAsRequestAttachment(apiBaseUrl, created.id, photo);
      }
      onNotify(
        created.ticketId == null ? '기술지원 접수 완료'
          : continueTicketId != null ? `케이스 #${created.ticketId} 에 지원 추가`
          : `케이스 #${created.ticketId} 접수`,
        'success',
      );
      handleCloseForm();
      // 저장한 케이스를 펼쳐 방금 넣은 지원 건이 보이게 한다.
      if (created.ticketId != null) {
        setListTab('TICKET');
        setExpandedTicketId(created.ticketId);
        void loadTicketDetail(created.ticketId);
      }
      void handleSearch();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 접수 실패', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (as: AsRequestDto, status: AsStatus) => {
    try {
      const updated = await updateAsRequest(apiBaseUrl, as.id, { status });
      setResults(prev => prev.map(r => r.id === updated.id ? updated : r));
      setOpenAsList(prev => prev.map(x => x.id === updated.id ? updated : x));
      onNotify('상태 변경 완료', 'success');
      if (updated.ticketId != null) await refreshTickets();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '상태 변경 실패', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    const target = openAsList.find(x => x.id === id) ?? results.find(r => r.id === id);
    const ticketId = target?.ticketId ?? null;
    const lastInCase = ticketId != null
      && (ticketDetails[ticketId]?.entries.length ?? tickets.find(t => t.id === ticketId)?.entryCount) === 1;
    const message = lastInCase
      ? `케이스 #${ticketId}의 마지막 지원 건입니다. 삭제하면 케이스도 함께 사라집니다. 삭제할까요?`
      : '이 지원 건을 삭제할까요?';
    if (!window.confirm(message)) return;
    try {
      await deleteAsRequest(apiBaseUrl, id);
      setResults(prev => prev.filter(r => r.id !== id));
      setOpenAsList(prev => prev.filter(x => x.id !== id));
      onNotify('삭제 완료', 'success');
      if (ticketId != null) await refreshTickets();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  // 케이스별 = 케이스 번호 내림차순. 건별 = 모든 건을 날짜 내림차순으로. 케이스 상태는 진행중=OPEN / 완료=CLOSED.
  const visibleResults = (statusFilter === 'ALL' ? results : results.filter(item => item.status === statusFilter))
    .slice()
    .sort((a, b) => caseEntryDate(b).localeCompare(caseEntryDate(a)) || b.id - a.id);
  const ticketStatusOf = (f: 'ALL' | AsStatus) => (f === 'RECEIVED' ? 'OPEN' : 'CLOSED');
  const visibleTickets = (statusFilter === 'ALL' ? tickets : tickets.filter(t => t.status === ticketStatusOf(statusFilter)))
    .slice()
    .sort((a, b) => b.id - a.id);
  const countFor = (f: 'ALL' | AsStatus) => listTab === 'TICKET'
    ? (f === 'ALL' ? tickets.length : tickets.filter(t => t.status === ticketStatusOf(f)).length)
    : (f === 'ALL' ? results.length : results.filter(item => item.status === f).length);
  const ticketTitleOf = (ticketId?: number | null) => ticketId == null ? null
    : ticketDetails[ticketId]?.title ?? tickets.find(t => t.id === ticketId)?.title ?? null;

  return (
    <>
    <div className="as-management-view">
      <div className="as-search-bar">
        <input
          className="text-input"
          placeholder="케이스 번호(#12), 서버명, 고객사명, 시리얼, 사이트명, 담당자 이름으로 검색"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void handleSearch()}
        />
        <button className="ghost-button is-small" onClick={() => void handleSearch()} disabled={isLoading}>
          {isLoading ? '검색중…' : '검색'}
        </button>
        <button
          className="primary-button is-small"
          onClick={() => setShowForm(true)}
        >
          + 기술지원 접수
        </button>
      </div>

      <div className="etk-seg" role="tablist">
        {([['TICKET', '케이스별'], ['ENTRY', '건별']] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={listTab === value}
            className={`etk-seg-btn${listTab === value ? ' is-active' : ''}`}
            onClick={() => setListTab(value)}>
            {label}
          </button>
        ))}
      </div>

      <div className="as-status-filter">
        {[
          { value: 'ALL', label: '전체', count: countFor('ALL') },
          { value: 'RECEIVED', label: '진행중', count: countFor('RECEIVED') },
          { value: 'COMPLETED', label: '완료', count: countFor('COMPLETED') },
        ].map(option => (
          <button
            key={option.value}
            className={`as-status-filter-button ${statusFilter === option.value ? 'is-active' : ''}`}
            type="button"
            onClick={() => setStatusFilter(option.value as 'ALL' | AsStatus)}
          >
            <span>{option.label}</span>
            <strong>{option.count}</strong>
          </button>
        ))}
      </div>

      {showForm && (
        <div
          ref={formCardRef}
          className="as-detail-floating as-form-floating"
          role="dialog"
          aria-modal="false"
          style={formPos ? { left: formPos.x, top: formPos.y, zIndex: 90 } : { zIndex: 90, visibility: 'hidden' }}
        >
          <div className="as-detail-panel">
            {/* 헤더 = 드래그 핸들. 헤더 안의 버튼/입력은 드래그 시작에서 제외(useFloatingDrag). */}
            <header className="as-detail-header" onMouseDown={startFormDrag}>
              <div className="as-detail-title">
                <strong>기술지원 접수</strong>
                <span>제품 · 증상 · 지원 유형 · 담당자를 입력하세요.</span>
              </div>
              <div className="as-detail-header-actions">
                <button type="button" className="as-detail-close" onClick={handleCloseForm} aria-label="닫기">✕</button>
              </div>
            </header>
            <div className="as-form-modal-body">
          <div className="as-form-row">
            <label className="as-form-label">케이스</label>
            <div className="etk-form-ticket">
              <div className="etk-seg">
                {([['NEW', '새 케이스'], ['CONTINUE', '기존 케이스에 이어서']] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`etk-seg-btn${ticketMode === value ? ' is-active' : ''}`}
                    onClick={() => setTicketMode(value)}>
                    {label}
                  </button>
                ))}
              </div>
              {ticketMode === 'CONTINUE' && (selectedTicket ? (
                <div className="etk-chip">
                  <div className="etk-line"><CaseLine ticket={selectedTicket} /></div>
                  <button type="button" className="etk-chip-clear" onClick={() => setSelectedTicket(null)} aria-label="케이스 선택 해제">✕</button>
                </div>
              ) : (
                <div className="as-product-search-wrap">
                  <input
                    className="text-input"
                    placeholder="케이스 번호(#12 또는 12) 또는 제목·고객사·시리얼 검색"
                    value={ticketQuery}
                    onChange={e => setTicketQuery(e.target.value)}
                    autoComplete="off"
                  />
                  {ticketCandidates.length > 0 && (
                    <ul className="as-product-suggestions etk-candidates">
                      {ticketCandidates.map(t => (
                        <li key={t.id} className="etk-line" onClick={() => chooseTicket(t)}>
                          <CaseLine ticket={t} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              {ticketMode === 'NEW' && openSuggestions.map(t => (
                <div className="etk-banner" key={t.id}>
                  <span>진행중 케이스 <strong>#{t.id}</strong> ({t.title})가 있어요</span>
                  <button type="button" className="ghost-button is-small" onClick={() => chooseTicket(t, false)}>이어서 접수</button>
                </div>
              ))}
            </div>
          </div>
          <div className="as-form-row">
            <label className="as-form-label">제품 검색</label>
            <div className="as-product-search-wrap">
              <label className="as-product-unknown-check">
                <input
                  type="checkbox"
                  checked={form.productUnknown}
                  onChange={e => {
                    const productUnknown = e.target.checked;
                    // 모드 전환 시 반대편 입력값/연관 상태를 비운다.
                    setForm(f => ({
                      ...f,
                      productUnknown,
                      productId: null,
                      productIds: productUnknown ? [] : f.productIds,
                      selectedProducts: productUnknown ? [] : f.selectedProducts,
                      siteId: productUnknown ? null : f.siteId,
                      customerId: productUnknown ? null : f.customerId,
                      siteContactId: productUnknown ? null : f.siteContactId,
                      customerContactId: productUnknown ? null : f.customerContactId,
                      // 제품 미상(자유접수)이면 고객사를 모를 수 있으니 직접 입력만 동작.
                      contactSource: productUnknown ? 'direct' : f.contactSource,
                      freeProductInfo: productUnknown ? f.freeProductInfo : '',
                      // 기존 제품에서 자동 입력된 위치를 자유 접수 건에 잘못 남기지 않는다.
                      deliveryLocation: productUnknown ? '' : f.deliveryLocation,
                    }));
                    setProductSearchQuery('');
                    setProductSuggestions([]);
                    setSuggestionIndex(-1);
                    if (productUnknown) {
                      setSiteContacts([]);
                      setCustomerContacts([]);
                    }
                  }}
                />
                대상 제품을 모름 · 직접 입력 (추후 제품 지정 가능)
              </label>
              {form.productUnknown ? (
                <input
                  className="text-input"
                  placeholder="아는 정보를 자유롭게 입력 (예: 고객사 A 1U 서버, S/N 일부 등) — 나중에 제품으로 교체 가능"
                  value={form.freeProductInfo}
                  onChange={e => setForm(f => ({ ...f, freeProductInfo: e.target.value }))}
                  maxLength={255}
                  autoComplete="off"
                />
              ) : (
              <input
                className="text-input"
                placeholder="같은 증상의 서버명·업체명·시리얼을 검색해 여러 개 선택"
                value={productSearchQuery}
                onChange={e => handleProductSearch(e.target.value)}
                onKeyDown={handleProductKeyDown}
                autoComplete="off"
              />
              )}
              {!form.productUnknown && productSuggestions.length > 0 && (
                <ul className="as-product-suggestions">
                  {productSuggestions.map((s, idx) => (
                    <li
                      key={`${s.type}-${s.id}`}
                      className={`as-product-suggestion-item${idx === suggestionIndex ? ' is-active' : ''}`}
                      onMouseEnter={() => setSuggestionIndex(idx)}
                      onClick={() => selectSuggestion(s)}
                    >
                      <strong>{s.label}</strong>
                      {s.subLabel && <span>{s.subLabel}</span>}
                      {s.productCode && s.type !== 'LABEL' ? (
                        <span className="as-row-label-code" title="사내 S/N(납품 라벨 번호·제품코드)">
                          사내 S/N : {s.productCode}
                        </span>
                      ) : null}
                      {s.systemSerialNo ? (
                        <span className="as-suggestion-serial" title="제품 S/N(시스템 시리얼 넘버)">
                          제품 S/N : {s.systemSerialNo}
                        </span>
                      ) : null}
                      <span className="as-suggestion-type-badge">
                        {s.type === 'LABEL' ? '사내 S/N' : s.type === 'SITE' ? '사이트' : '서버'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {form.selectedProducts.length > 0 && (
                <div className="as-selected-product-list">
                  {form.selectedProducts.map(product => (
                    <span className="as-selected-product-chip" key={product.id}>
                      <span>{product.label}</span>
                      {product.systemSerialNo ? <small>{product.systemSerialNo}</small> : null}
                      <button
                        type="button"
                        aria-label={`${product.label} 연결 해제`}
                        onClick={() => removeSelectedProduct(product.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {form.productIds.length > 0 && (
                <span className="as-selected-badge">동일 기술지원 {form.productIds.length}대</span>
              )}
              {form.productId && (form.assembleUserName || form.qcUserName) && (
                <div className="as-product-derived-chips">
                  <span className="as-product-derived-chip" title="제품 조립 담당자(자동 표시)">
                    조립자 : {form.assembleUserName ?? '-'}
                  </span>
                  <span className="as-product-derived-chip" title="제품 QC 담당자(자동 표시)">
                    QC : {form.qcUserName ?? '-'}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="as-form-row">
            <label className="as-form-label">작업 위치</label>
            <input
              className="text-input"
              placeholder="서버 선택 시 자동 입력 · 없으면 직접 입력"
              value={form.deliveryLocation}
              onChange={e => setForm(f => ({ ...f, deliveryLocation: e.target.value }))}
              maxLength={200}
            />
          </div>
          <div className="as-form-row">
            <label className="as-form-label">증상 요약 *</label>
            <input
              className="text-input"
              placeholder="예: RAM 불량, 부팅 불가, NIC 인식 안 됨"
              value={form.issueSummary}
              onChange={e => setForm(f => ({ ...f, issueSummary: e.target.value }))}
            />
          </div>
          <div className="as-form-row">
            <label className="as-form-label">지원 유형</label>
            <select
              className="text-input as-date-input"
              value={form.serviceType}
              onChange={e => {
                const serviceType = (e.target.value || '') as AsServiceType | '';
                setForm(f => ({
                  ...f,
                  serviceType,
                }));
              }}
            >
              <option value="">선택 안 함</option>
              {AS_SERVICE_TYPES.map(t => <option key={t} value={t}>{AS_SERVICE_TYPE_LABEL[t]}</option>)}
            </select>
          </div>
          {usesInboundAt(form.serviceType) && (
            <div className="as-form-row">
              <label className="as-form-label">{inboundAtLabel(form.serviceType)}</label>
              <input
                className="text-input as-date-input"
                type="date" max="9999-12-31"
                value={form.inboundAt}
                onChange={e => setForm(f => ({ ...f, inboundAt: e.target.value }))}
              />
            </div>
          )}
          {usesVisitDate(form.serviceType) && (
            <div className="as-form-row">
              <label className="as-form-label">방문일 *</label>
              <input
                className="text-input as-date-input"
                type="date" max="9999-12-31"
                value={form.visitDate}
                onChange={e => setForm(f => ({ ...f, visitDate: e.target.value }))}
              />
            </div>
          )}
          {/* 연락처(담당자) 선택은 입고/출장 두 유형 공통. */}
          <div className="as-form-row">
                <label className="as-form-label">담당자 *</label>
                <div className="as-contact-input-panel">
                  <div className="as-contact-mode-tabs">
                    <button
                      type="button"
                      className={`ghost-button is-small ${form.contactSource === 'customer' ? 'is-active' : ''}`}
                      onClick={() => setForm(f => ({ ...f, contactSource: 'customer' }))}
                    >
                      고객사 담당자
                    </button>
                    <button
                      type="button"
                      className={`ghost-button is-small ${form.contactSource === 'site' ? 'is-active' : ''}`}
                      onClick={() => setForm(f => ({ ...f, contactSource: 'site' }))}
                    >
                      고객사 기술지원 담당자
                    </button>
                    <button
                      type="button"
                      className={`ghost-button is-small ${form.contactSource === 'direct' ? 'is-active' : ''}`}
                      onClick={() => setForm(f => ({ ...f, contactSource: 'direct', siteContactId: null, customerContactId: null }))}
                    >
                      직접 입력
                    </button>
                  </div>
                  {form.contactSource === 'customer' ? (
                    <>
                      <select
                        className="text-input as-date-input"
                        value={form.customerContactId ?? ''}
                        onChange={e => setForm(f => ({ ...f, customerContactId: e.target.value ? Number(e.target.value) : null }))}
                        disabled={form.customerId == null || isLoadingCustomerContacts}
                      >
                        <option value="">
                          {form.customerId == null
                            ? '먼저 제품을 선택하세요'
                            : isLoadingCustomerContacts
                              ? '불러오는 중...'
                              : customerContacts.length === 0
                                ? '등록된 고객사 담당자 없음 — 아래에서 추가'
                                : '고객사 담당자를 선택하세요'}
                        </option>
                        {customerContacts.map(contact => (
                          <option key={contact.id} value={contact.id ?? ''}>
                            {contact.contactName}
                            {contact.position ? ` (${contact.position})` : ''}
                            {contact.phoneNumber ? ` · ${contact.phoneNumber}` : ''}
                            {contact.email ? ` · ${contact.email}` : ''}
                          </option>
                        ))}
                      </select>
                      {form.customerId != null ? (
                        <div className="as-direct-contact-fields">
                          <span className="as-engineer-hint">목록에 없으면 고객사에 담당자를 추가하세요.</span>
                          <input
                            className="text-input"
                            placeholder="이름 *"
                            value={newCustomerContact.contactName}
                            onChange={e => setNewCustomerContact(c => ({ ...c, contactName: e.target.value }))}
                          />
                          <input
                            className="text-input"
                            placeholder="연락처"
                            value={newCustomerContact.phoneNumber}
                            onChange={e => setNewCustomerContact(c => ({ ...c, phoneNumber: formatPhoneNumberInput(e.target.value) }))}
                            inputMode="numeric"
                            maxLength={13}
                          />
                          <input
                            className="text-input"
                            placeholder="직급"
                            value={newCustomerContact.position}
                            onChange={e => setNewCustomerContact(c => ({ ...c, position: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="ghost-button is-small"
                            disabled={isAddingCustomerContact || !newCustomerContact.contactName.trim()}
                            onClick={() => void handleAddCustomerContact()}
                          >
                            {isAddingCustomerContact ? '추가 중…' : '+ 고객사 담당자 추가'}
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : form.contactSource === 'site' ? (
                    <select
                      className="text-input as-date-input"
                      value={form.siteContactId ?? ''}
                      onChange={e => setForm(f => ({ ...f, siteContactId: e.target.value ? Number(e.target.value) : null }))}
                      disabled={!form.siteId || isLoadingContacts || siteContacts.length === 0}
                    >
                      <option value="">
                        {!form.siteId
                          ? '먼저 제품을 선택하세요'
                          : isLoadingContacts
                            ? '불러오는 중...'
                            : siteContacts.length === 0
                              ? '등록된 고객사 기술지원 담당자 없음'
                              : '담당자를 선택하세요'}
                      </option>
                      {siteContacts.map(contact => (
                        <option key={contact.id} value={contact.id}>
                          {contact.contactName}
                          {contact.position ? ` (${contact.position})` : ''}
                          {contact.phoneNumber ? ` · ${contact.phoneNumber}` : ''}
                          {contact.isPrimary === 'Y' ? ' ★' : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="as-direct-contact-fields">
                      <input
                        className="text-input"
                        placeholder="담당자 이름 *"
                        value={form.siteContactName}
                        onChange={e => setForm(f => ({ ...f, siteContactName: e.target.value }))}
                      />
                      <input
                        className="text-input"
                        placeholder="연락처"
                        value={form.siteContactPhone}
                        onChange={e => setForm(f => ({ ...f, siteContactPhone: formatPhoneNumberInput(e.target.value) }))}
                        inputMode="numeric"
                        maxLength={13}
                      />
                      <input
                        className="text-input"
                        placeholder="직책/메모"
                        value={form.siteContactPosition}
                        onChange={e => setForm(f => ({ ...f, siteContactPosition: e.target.value }))}
                      />
                      <label className={`as-contact-save-check ${!form.siteId ? 'is-disabled' : ''}`}>
                        <input
                          type="checkbox"
                          checked={form.saveDirectContact}
                          disabled={!form.siteId}
                          onChange={e => setForm(f => ({ ...f, saveDirectContact: e.target.checked }))}
                        />
                        이 담당자를 해당 납품처 고객사 기술지원 담당자로 저장
                      </label>
                    </div>
                  )}
                </div>
          </div>
          <div className="as-form-row">
            <label className="as-form-label">작업 보고서</label>
            <textarea
              className="text-input as-memo-input"
              placeholder="엔지니어 조치 상세 내용 (원인, 교체 부품, 결과 등)"
              value={form.workReport}
              onChange={e => setForm(f => ({ ...f, workReport: e.target.value }))}
              rows={3}
            />
          </div>
          <div className="as-form-row">
            <label className="as-form-label">첨부 파일</label>
            <div className="as-create-photo-field">
              <input
                className="text-input"
                type="file"
                accept={ATTACHMENT_ACCEPT}
                multiple
                onChange={e => {
                  appendPendingPhotos(e.target.files);
                  e.currentTarget.value = '';
                }}
              />
              <span className="as-attachment-hint">여러 개를 한 번에 선택하거나 하나씩 추가할 수 있습니다. {ATTACHMENT_HINT}</span>
              {pendingPhotos.length > 0 && (
                <div className="as-create-photo-list">
                  {pendingPhotos.map(photo => (
                    <span key={`${photo.name}-${photo.size}-${photo.lastModified}`}>
                      {photo.name}
                      <button
                        type="button"
                        onClick={() => setPendingPhotos(current => current.filter(item => item !== photo))}
                        aria-label={`${photo.name} 제거`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="as-form-row">
            <label className="as-form-label">영업담당자</label>
            <div className="as-engineer-picker">
              <input
                className="text-input"
                list="as-sales-options"
                onChange={e => {
                  const v = e.target.value;
                  // 입력값이 SALES 목록 이름과 정확히 일치하면 그 id 를 셋. 아니면 null(미지정).
                  const matched = (bundle.users ?? []).find(u =>
                    u.role === 'SALES' && u.status === 'ACTIVE' && u.userName === v,
                  );
                  setForm(f => ({ ...f, salesUserQuery: v, salesUserId: matched?.id ?? null }));
                }}
                placeholder="제품/고객사 영업담당 자동표시 (변경 가능)"
                value={form.salesUserQuery}
              />
              <datalist id="as-sales-options">
                {(bundle.users ?? [])
                  .filter(u => u.role === 'SALES' && u.status === 'ACTIVE')
                  .map(u => (
                    <option
                      key={u.id ?? u.loginId}
                      value={u.userName ?? ''}
                      label={`${u.initialCode ?? '-'} · ${u.role}`}
                    />
                  ))}
              </datalist>
              {form.salesUserId == null && form.salesUserQuery.trim() !== '' ? (
                <span className="as-engineer-hint">목록에서 영업담당자를 선택해주세요 (미지정으로 접수됩니다)</span>
              ) : null}
            </div>
          </div>
          <div className="as-form-row">
            <label className="as-form-label">출장 엔지니어</label>
            <div className="as-engineer-picker">
              <input
                className="text-input"
                list="as-engineer-options"
                onChange={e => {
                  const v = e.target.value;
                  // 입력값이 ENGINEER 목록의 이름과 정확히 일치하면 그 id 를 같이 셋. 아니면 null (백엔드가 currentUser fallback).
                  const matched = (bundle.users ?? []).find(u =>
                    (u.role === 'ENGINEER' || u.role === 'ADMIN')
                    && u.status === 'ACTIVE'
                    && u.userName === v,
                  );
                  setForm(f => ({
                    ...f,
                    handledByQuery: v,
                    handledById: matched?.id ?? null,
                  }));
                }}
                placeholder="예: auditor"
                value={form.handledByQuery}
              />
              <datalist id="as-engineer-options">
                {(bundle.users ?? [])
                  .filter(u => (u.role === 'ENGINEER' || u.role === 'ADMIN') && u.status === 'ACTIVE')
                  .map(u => (
                    <option
                      key={u.id ?? u.loginId}
                      value={u.userName ?? ''}
                      label={`${u.initialCode ?? '-'} · ${u.role}`}
                    />
                  ))}
              </datalist>
              {form.handledById == null && form.handledByQuery.trim() !== '' ? (
                <span className="as-engineer-hint">
                  목록에서 선택해주세요 (그대로 두면 접수자 {currentUser?.userName ?? '본인'} 이 처리자로 기록됩니다)
                </span>
              ) : null}
            </div>
          </div>
          <div className="as-form-row">
            <label className="as-form-label">추가 담당자</label>
            <div className="as-additional-handlers">
              <select
                className="text-input as-date-input"
                value=""
                onChange={e => {
                  const id = Number(e.target.value);
                  if (!id) return;
                  setForm(f =>
                    f.additionalHandlerIds.includes(id)
                      ? f
                      : { ...f, additionalHandlerIds: [...f.additionalHandlerIds, id] },
                  );
                }}
              >
                <option value="">담당자 추가 (등록 직원에서 선택)</option>
                {(bundle.users ?? [])
                  .filter(u => u.id != null && u.status === 'ACTIVE')
                  // 주 담당자(처리)와 이미 추가된 사람은 후보에서 제외해 중복 방지.
                  .filter(u => u.id !== form.handledById)
                  .filter(u => !form.additionalHandlerIds.includes(u.id as number))
                  .map(u => (
                    <option key={u.id ?? u.loginId} value={u.id ?? ''}>
                      {u.userName}
                      {u.initialCode ? ` · ${u.initialCode}` : ''}
                      {u.role ? ` · ${u.role}` : ''}
                    </option>
                  ))}
              </select>
              {form.additionalHandlerIds.length > 0 && (
                <div className="as-handler-chips">
                  {form.additionalHandlerIds.map(id => {
                    const user = (bundle.users ?? []).find(u => u.id === id);
                    return (
                      <span className="as-handler-chip" key={id}>
                        {user?.userName ?? `#${id}`}
                        <button
                          type="button"
                          aria-label={`${user?.userName ?? id} 제거`}
                          onClick={() =>
                            setForm(f => ({
                              ...f,
                              additionalHandlerIds: f.additionalHandlerIds.filter(x => x !== id),
                            }))
                          }
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              <span className="as-engineer-hint">주 담당자(처리)와 별개로 함께 처리하는 담당자를 여러 명 지정할 수 있습니다.</span>
            </div>
          </div>
            </div>
            <footer className="as-form-footer">
              <button
                className="ghost-button is-small"
                type="button"
                onClick={handleCloseForm}
                disabled={isSaving}
              >
                취소
              </button>
              <button className="primary-button is-small" onClick={() => void handleCreate()} disabled={isSaving}>
                {isSaving ? '저장중…' : '접수 저장'}
              </button>
            </footer>
          </div>
        </div>
      )}

      {listTab === 'TICKET' ? (
      <div className="as-list-panel eas-list-panel">
        {visibleTickets.length === 0 && !isLoading && <div className="as-empty">케이스가 없습니다.</div>}
        {visibleTickets.map(ticket => {
          const isOpen = expandedTicketId === ticket.id;
          const detail = isOpen ? ticketDetails[ticket.id] : undefined;
          return (
            <div className={`as-group-card eas-group etk-ticket${isOpen ? ' is-open' : ''}`} key={ticket.id}>
              <button className="etk-line" type="button" aria-expanded={isOpen} onClick={() => toggleTicket(ticket.id)}>
                <CaseLine ticket={ticket} />
              </button>
              {isOpen ? (
                <div className="etk-body">
                  {!detail ? (
                    <div className="eas-empty">불러오는 중…</div>
                  ) : (
                    <TicketTimeline
                      entries={detail.entries}
                      selectedId={openAsList[openAsList.length - 1]?.id ?? null}
                      onEntryClick={openDetail}
                    />
                  )}
                  <button type="button" className="ghost-button is-small etk-add" onClick={() => openContinueForm(ticket)}>
                    지원 추가
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      ) : (
      <div className="as-list-panel eas-list-panel">
        {visibleResults.length === 0 && !isLoading && (
          <div className="as-empty">기술지원 내역이 없습니다.</div>
        )}
        {visibleResults.map(as => (
          <CaseRow
            key={as.id}
            item={as}
            target={caseRowTarget(as)}
            targetMuted={as.productId == null}
            isSelected={openAsList.some(x => x.id === as.id)}
            onClick={() => openDetail(as)}
          />
        ))}
      </div>
      )}
    </div>

      {/* 상세를 행 아래 인라인이 아니라 드래그 가능한 플로팅 창으로 띄운다(여러 개 동시, 백드롭 없음). */}
      {openAsList.map((as, i) => (
        <AsDetailPanel
          currentUser={currentUser}
          key={as.id}
          floating
          apiBaseUrl={apiBaseUrl}
          as={as}
          index={i}
          zIndex={70 + i}
          onFocus={() => focusDetail(as.id)}
          onClose={() => closeDetail(as.id)}
          onOpenDelivery={handleOpenDelivery}
          onStatusChange={handleStatusChange}
          onDelete={handleDelete}
          onPatched={(updated) => {
            setResults(prev => prev.map(r => r.id === updated.id ? updated : r));
            setOpenAsList(prev => prev.map(x => x.id === updated.id ? updated : x));
            if (updated.ticketId != null) void refreshTickets();
          }}
          caseTitle={ticketTitleOf(as.ticketId)}
          onNotify={onNotify}
          users={bundle.users ?? []}
        />
      ))}

      {/* 납품 상세 — A/S 상세 플로팅(zIndex 70+) 보다 위에 오도록 zIndex 를 올려 띄운다(80). */}
      {openDeliveryRow && (
        <GroupDetailModal
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          currentUser={currentUser}
          groupRow={openDeliveryRow}
          zIndex={80}
          onClose={() => setOpenDeliveryRow(null)}
          onNotify={onNotify}
          // 납품정보 수정 저장 후 A/S 목록(results)을 즉시 재조회한다. 이걸 안 넘기면 저장은 되지만
          // 목록이 stale 상태로 남아, 탭을 나갔다 들어와야(remount → 마운트 조회) 반영되던 버그.
          onRefreshList={() => void handleSearch()}
        />
      )}
    </>
  );
}
