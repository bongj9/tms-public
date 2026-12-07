import { formatDateInput } from '../../utils/dateRange';
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';

import {
  createEnterpriseAsRequest,
  deleteEnterpriseAsRequest,
  deleteEnterpriseAsRequestAttachment,
  fetchEnterpriseAsset,
  fetchEnterpriseAsRequestAttachmentBlob,
  fetchEnterpriseAsRequestAttachments,
  fetchEnterpriseAsRequestModifications,
  fetchEnterpriseSupportTicket,
  fetchEnterpriseSupportTicketOpenSuggestions,
  patchEnterpriseAssetHostName,
  searchEnterpriseAssets,
  searchEnterpriseAsRequests,
  searchEnterpriseSupportTickets,
  updateEnterpriseAsRequest,
  uploadEnterpriseAsRequestAttachment,
} from '../../api';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { PhotoViewer } from '../../components/PhotoViewer';
import { ATTACHMENT_ACCEPT, ATTACHMENT_HINT, downloadBlobUrl, fileKind, isImageAttachment } from '../as-management/attachmentKind';
import { attachmentViewUrl } from '../as-management/AttachmentViewer';
import { useFloatingDrag } from '../../hooks/useFloatingDrag';
import {
  dateInputToInboundAt,
  inboundAtToDateInput,
  usesInboundAt,
  usesVisitDate,
} from '../as-management/asListShared';
import {
  caseEntryDate,
  CaseRow,
  TicketLine as CaseLine,
  TicketTimeline as CaseTimeline,
  type ServiceTypeTag,
} from '../as-management/caseShared';
import type {
  AppUserDto,
  AsServiceType,
  AsStatus,
  EnterpriseAsRequestAttachmentDto,
  EnterpriseAsRequestDto,
  EnterpriseAsRequestModificationLogDto,
  EnterpriseAssetDto,
  EnterpriseSupportTicketDto,
  EnterpriseSupportTicketSummaryDto,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { formatPhoneNumberInput } from '../../utils/phoneFormat';

type FormState = {
  assetId: number | null;
  // '시스템 모름' 모드. true 면 assetId 대신 freeAssetInfo 자유 입력으로 접수.
  assetUnknown: boolean;
  freeAssetInfo: string;
  // 서버 없이 접수할 때만 저장. 서버를 고르면 서버의 projectName 이 쓰인다.
  projectName: string;
  issueSummary: string;
  serviceType: AsServiceType | '';
  contactName: string;
  contactPhone: string;
  contactPosition: string;
  inboundAt: string;
  visitDate: string;
  workReport: string;
};

// 날짜 칸 기본값은 오늘(로컬 날짜) — 열 때마다 새로 계산한다.
const newForm = (): FormState => ({ ...emptyForm, inboundAt: formatDateInput(new Date()), visitDate: formatDateInput(new Date()) });

const emptyForm: FormState = {
  assetId: null,
  assetUnknown: false,
  freeAssetInfo: '',
  projectName: '',
  issueSummary: '',
  serviceType: '',
  contactName: '',
  contactPhone: '',
  contactPosition: '',
  inboundAt: '',
  visitDate: '',
  workReport: '',
};

const NO_PROJECT_LABEL = '사업 미지정';

function formatEnterpriseLocation(
  asset: Pick<EnterpriseAssetDto, 'locationSite' | 'locationZone' | 'locationRack'>
        | Pick<EnterpriseAsRequestDto, 'locationSite' | 'locationZone' | 'locationRack'>,
): string {
  return [asset.locationSite, asset.locationZone, asset.locationRack].filter(Boolean).join(' / ') || '-';
}

// TeraEnt 지원 유형은 2개 — 장애 처리 / 일반 대응. 날짜는 둘 다 '기술지원일'(inboundAt).
// ponytail: 새 enum·DB 변경 없이 '장애 처리'를 INBOUND 로 저장한다. 예전 현장지원(FIELD_VISIT)·입고지원 건도
//  화면에선 '장애 처리'로 보인다(DB 값은 그대로라 되돌리기 쉬움). Teratec 은 3종 그대로.
export const ENT_SERVICE_TYPES: AsServiceType[] = ['INBOUND', 'GENERAL'];
export function entServiceTypeLabel(t?: AsServiceType | '' | null): string {
  return !t ? '-' : t === 'GENERAL' ? '일반 대응' : '장애 처리';
}
export function entServiceTypeTagClass(t: AsServiceType): string {
  return t === 'GENERAL' ? 'is-general' : 'is-fault';
}
export const ENT_DATE_LABEL = '기술지원일';

// 행 날짜: 방문일 → 입고일 → 접수일.
export const enterpriseAsDate: (item: EnterpriseAsRequestDto) => string = caseEntryDate;

const entTypeTag: ServiceTypeTag = t => ({ label: entServiceTypeLabel(t), className: entServiceTypeTagClass(t) });

// 한 줄 A/S 행 — A/S 관리 목록과 서버 상세의 'A/S 이력'이 같이 쓴다.
export function EnterpriseAsRow({
  item,
  isSelected = false,
  showTarget = true,
  onClick,
}: {
  item: EnterpriseAsRequestDto;
  isSelected?: boolean;
  showTarget?: boolean;
  onClick?: () => void;
}) {
  // 서버 미연결이면 자유입력 원문 대신 '서버 미확인'(+ 모델). 이관 자유입력 형식: "기술지원이력 No.62 · 모델 · 대상 서버 미확인".
  const freeModel = item.freeAssetInfo?.split(' · ')[1]?.trim();
  const target = item.serialNumber
    ? `${item.serialNumber}${item.hostName ? ` (${item.hostName})` : ''}`
    : null;
  return (
    <CaseRow
      item={item}
      isSelected={isSelected}
      onClick={onClick}
      target={showTarget ? target ?? (freeModel ? `서버 미확인 · ${freeModel}` : '서버 미확인') : undefined}
      targetMuted={!target}
      targetTitle={target ?? item.freeAssetInfo ?? undefined}
    />
  );
}

// 케이스 지원 타임라인 — 공용(caseShared)에 TeraEnt 지원 유형 라벨을 끼운다.
export function TicketTimeline(props: Omit<ComponentProps<typeof CaseTimeline<EnterpriseAsRequestDto>>, 'typeTag'>) {
  return <CaseTimeline {...props} typeTag={entTypeTag} />;
}

// 케이스 두 줄 — 2줄 앞머리는 사업명·국사.
export function TicketLine({ ticket }: { ticket: EnterpriseSupportTicketSummaryDto }) {
  return <CaseLine ticket={ticket} place={[ticket.projectName || NO_PROJECT_LABEL, (ticket.sites ?? []).join(', ')]} />;
}

export function EnterpriseAsManagementView({
  apiBaseUrl,
  currentUser,
  users,
  onNotify,
  initialSelectedId = null,
  initialTicketId = null,
}: {
  apiBaseUrl: string;
  currentUser: AppUserDto | null;
  // 서버 상세 [기술지원 화면에서 열기]로 들어올 때 열 건 id. 목록을 처음 받은 뒤 한 번만 쓴다.
  initialSelectedId?: number | null;
  // 그 건의 티켓 번호 — 있으면 검색어를 '#번호'로 두고 그 티켓만 펼쳐 보인다.
  initialTicketId?: number | null;
  // 처리자 셀렉트 후보 — 테라텍 A/S 이관 셀렉트와 같은 bundle.users.
  users: AppUserDto[];
  onNotify: NotifyHandler;
}) {
  // ── 검색/목록 상태 ─────────────────────────────────────────────────────
  const [query, setQuery] = useState(initialTicketId != null ? `#${initialTicketId}` : '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AsStatus>('ALL');
  const [items, setItems] = useState<EnterpriseAsRequestDto[]>([]);
  const [selected, setSelected] = useState<EnterpriseAsRequestDto | null>(null);
  // 상세를 테라텍 A/S 관리처럼 드래그 가능한 플로팅 창으로 — 헤더를 잡고 끌어 옮긴다.
  const {
    cardRef: detailCardRef,
    pos: detailPos,
    startDrag: startDetailDrag,
  } = useFloatingDrag({ defaultWidth: 1248 });
  // 접수 폼도 테라텍처럼 플로팅 창으로 — 상세 창과 별도 인스턴스(위치 독립).
  const {
    cardRef: formCardRef,
    pos: formPos,
    startDrag: startFormDrag,
  } = useFloatingDrag({ defaultWidth: 1056 });
  const [isLoading, setIsLoading] = useState(false);

  // ── 접수 폼 상태 ──────────────────────────────────────────────────────
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<EnterpriseAsRequestDto | null>(null);
  const [form, setForm] = useState<FormState>(newForm);
  const [assetQuery, setAssetQuery] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<EnterpriseAssetDto | null>(null);
  const [assetSuggestions, setAssetSuggestions] = useState<EnterpriseAssetDto[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  // 접수 폼 처리자. 기본=로그인 사용자.
  const [formHandlerId, setFormHandlerId] = useState<number | null>(null);
  // 티켓: 새 티켓 발행 / 기존 티켓에 이어서 조치 추가.
  const [ticketMode, setTicketMode] = useState<'NEW' | 'CONTINUE'>('NEW');
  const [ticketQuery, setTicketQuery] = useState('');
  const [ticketCandidates, setTicketCandidates] = useState<EnterpriseSupportTicketSummaryDto[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<EnterpriseSupportTicketSummaryDto | null>(null);
  const [openSuggestions, setOpenSuggestions] = useState<EnterpriseSupportTicketSummaryDto[]>([]);

  // ── 목록 탭: 티켓 / 이전 기록(티켓 없는 조치) ──────────────────────────
  const [listTab, setListTab] = useState<'TICKET' | 'ENTRY'>('TICKET');
  const [tickets, setTickets] = useState<EnterpriseSupportTicketSummaryDto[]>([]);
  // 검색어 없이 받은 목록에 티켓 없는 조치가 있었는지 — 0건이면 [이전 기록] 탭을 숨긴다.
  const [expandedTicketId, setExpandedTicketId] = useState<number | null>(null);
  // 펼친 티켓 상세(조치 타임라인) — id 별로 담아 늦게 온 응답이 다른 티켓을 덮지 않게.
  const [ticketDetails, setTicketDetails] = useState<Record<number, EnterpriseSupportTicketDto>>({});

  // ── 상세 패널 편집/사진 상태 ───────────────────────────────────────────
  const [isDetailEditing, setIsDetailEditing] = useState(false);
  const [detailServiceType, setDetailServiceType] = useState<AsServiceType | ''>('');
  const [detailInboundAt, setDetailInboundAt] = useState('');
  const [detailVisitDate, setDetailVisitDate] = useState('');
  const [detailContactName, setDetailContactName] = useState('');
  const [detailContactPhone, setDetailContactPhone] = useState('');
  const [detailContactPosition, setDetailContactPosition] = useState('');
  const [detailWorkReport, setDetailWorkReport] = useState('');
  const [isDetailSaving, setIsDetailSaving] = useState(false);
  // 대상 시스템(자산) 교체(수정 모드). null=변경 안 함. 새 자산을 고르면 그 id 를 update 에 포함.
  const [detailNewAssetId, setDetailNewAssetId] = useState<number | null>(null);
  const [detailNewAssetLabel, setDetailNewAssetLabel] = useState('');
  const [detailNewAssetProjectName, setDetailNewAssetProjectName] = useState('');
  // 서버 미연결 건의 사업명 직접 입력.
  const [detailProjectName, setDetailProjectName] = useState('');
  // 상세 자산 검색(인라인 자동완성).
  const [detailAssetQuery, setDetailAssetQuery] = useState('');
  const [detailAssetSuggestions, setDetailAssetSuggestions] = useState<EnterpriseAssetDto[]>([]);
  // 자유 시스템 정보 수정(자유 건을 나중에 실제 시스템으로 교체하는 시나리오 포함).
  const [detailFreeAssetInfo, setDetailFreeAssetInfo] = useState('');
  // 호스트명 수정 — 연결된 자산(assetId)이 있을 때만 편집 가능. 저장 시 자산 host_name 까지 반영.
  const [detailHostName, setDetailHostName] = useState('');
  // 처리자 변경(수정 모드). 기본=현재 처리자.
  const [detailHandlerId, setDetailHandlerId] = useState<number | null>(null);

  // 처리자 후보 — 테라텍 A/S [이관]과 같은 기준(활성 ENGINEER/ADMIN).
  const handlerUsers = users.filter(
    u => u.id != null && (u.role === 'ENGINEER' || u.role === 'ADMIN') && u.status === 'ACTIVE',
  );
  // 현재 처리자가 후보에 없을 때(비활성 등)도 셀렉트에 보이도록 옵션을 만든다.
  const handlerOptions = (currentId: number | null, currentName: string | null | undefined) => (
    <>
      {currentId != null && !handlerUsers.some(u => u.id === currentId) && (
        <option value={currentId}>{currentName || `#${currentId}`}</option>
      )}
      {handlerUsers.map(u => (
        <option key={u.id ?? u.loginId} value={u.id ?? ''}>
          {u.userName}
          {u.initialCode ? ` · ${u.initialCode}` : ''}
        </option>
      ))}
    </>
  );

  const [attachments, setAttachments] = useState<EnterpriseAsRequestAttachmentDto[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<number, string>>({});
  const [selectedAttachment, setSelectedAttachment] = useState<EnterpriseAsRequestAttachmentDto | null>(null);
  const [isAttachmentLoading, setIsAttachmentLoading] = useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const previewUrlsRef = useRef<Record<number, string>>({});

  // 수정내역(감사 로그) 모달 — 일반 A/S AsDetailPanel 미러.
  const [isModLogOpen, setIsModLogOpen] = useState(false);
  const [modLogs, setModLogs] = useState<EnterpriseAsRequestModificationLogDto[]>([]);
  const [isModLogLoading, setIsModLogLoading] = useState(false);

  // ── 데이터 로드 ────────────────────────────────────────────────────────
  const loadItems = useCallback(async () => {
    setIsLoading(true);
    try {
      const [data, ticketData] = await Promise.all([
        searchEnterpriseAsRequests(apiBaseUrl, query),
        searchEnterpriseSupportTickets(apiBaseUrl, query),
      ]);
      setItems(data);
      setTickets(ticketData);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '엔터프라이즈 기술지원 조회 실패', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, onNotify, query]);

  useEffect(() => { void loadItems(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 펼친 티켓의 조치 타임라인. 조치를 바꾼 뒤에도 이걸로 다시 받는다.
  const loadTicketDetail = useCallback(async (id: number) => {
    try {
      const detail = await fetchEnterpriseSupportTicket(apiBaseUrl, id);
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

  // 조치 저장·상태 변경·삭제 뒤 티켓 목록과 펼친 타임라인을 맞춘다.
  const refreshTickets = async () => {
    let next: EnterpriseSupportTicketSummaryDto[] | null = null;
    try {
      next = await searchEnterpriseSupportTickets(apiBaseUrl, query);
      setTickets(next);
    } catch { /* 목록 갱신 실패는 다음 검색에서 회복 */ }
    if (expandedTicketId == null) return;
    // 마지막 지원 건을 지우면 케이스도 사라진다 — 그땐 펼침만 닫는다.
    if (next && !next.some(t => t.id === expandedTicketId)) { setExpandedTicketId(null); return; }
    await loadTicketDetail(expandedTicketId);
  };

  // 1회성 시드 — 서버 상세에서 넘어온 건을 연다.
  // 티켓이 있으면 검색어 '#번호'로 그 티켓만 남기고 펼친 뒤 그 조치를 연다. 없으면 목록에서 찾아 연다.
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current || initialSelectedId == null || initialTicketId == null) return;
    seededRef.current = true;
    setExpandedTicketId(initialTicketId);
    void fetchEnterpriseSupportTicket(apiBaseUrl, initialTicketId)
      .then(detail => {
        setTicketDetails(prev => ({ ...prev, [initialTicketId]: detail }));
        const hit = detail.entries.find(entry => entry.id === initialSelectedId);
        if (hit) setSelected(hit);
      })
      .catch(e => onNotify(e instanceof Error ? e.message : '케이스 조회 실패', 'error'));
  }, [apiBaseUrl, initialSelectedId, initialTicketId, onNotify]);
  useEffect(() => {
    if (seededRef.current || initialSelectedId == null || items.length === 0) return;
    seededRef.current = true;
    const hit = items.find(item => item.id === initialSelectedId);
    if (hit) { setListTab('ENTRY'); setSelected(hit); }
  }, [items, initialSelectedId]);

  // 필터 탭을 전환할 때만 안 맞는 선택을 해제한다.
  // selected 를 의존성에 두면 상세에서 '완료 처리'(접수→완료)하는 순간 effect 가 돌아
  // 상세 패널이 닫혀버린다("완료하면 내역이 안 보임"). statusFilter 변경에만 반응하게 하고,
  // selected 는 함수형 업데이트로 최신값을 읽어 완료 처리 후에도 상세 내용이 유지되도록 한다.
  useEffect(() => {
    if (statusFilter === 'ALL') return;
    setSelected(prev => (prev && prev.status !== statusFilter ? null : prev));
  }, [statusFilter]);

  // 선택 변경 시 편집 상태 초기화 + 사진 로드
  useEffect(() => {
    setIsDetailEditing(false);
    if (selected) {
      // 예전 현장지원(방문일)은 '장애 처리'로 고쳐 저장된다 — 방문일을 기술지원일로 옮겨 둔다.
      setDetailServiceType(selected.serviceType === 'FIELD_VISIT' ? 'INBOUND' : selected.serviceType ?? '');
      setDetailInboundAt(inboundAtToDateInput(selected.inboundAt) || (selected.visitDate ?? ''));
      setDetailVisitDate(selected.visitDate ?? '');
      setDetailContactName(selected.contactName ?? '');
      setDetailContactPhone(selected.contactPhone ?? '');
      setDetailContactPosition(selected.contactPosition ?? '');
      setDetailWorkReport(selected.workReport ?? '');
      setDetailNewAssetId(null);
      setDetailNewAssetLabel('');
      setDetailAssetQuery('');
      setDetailAssetSuggestions([]);
      setDetailFreeAssetInfo(selected.freeAssetInfo ?? '');
      setDetailNewAssetProjectName('');
      setDetailProjectName(selected.projectName ?? '');
      setDetailHostName(selected.hostName ?? '');
      setDetailHandlerId(selected.handledById ?? null);
    }
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let isMounted = true;
    const objectUrls: string[] = [];

    const loadAttachments = async () => {
      if (!selected || showForm) {
        setAttachments([]);
        setSelectedAttachment(null);
        setPreviewUrls(previous => {
          Object.values(previous).forEach(url => URL.revokeObjectURL(url));
          previewUrlsRef.current = {};
          return {};
        });
        return;
      }

      setIsAttachmentLoading(true);
      try {
        const nextAttachments = await fetchEnterpriseAsRequestAttachments(apiBaseUrl, selected.id);
        if (!isMounted) return;
        setAttachments(nextAttachments);

        const urlEntries = await Promise.all(
          nextAttachments.map(async attachment => {
            const blob = await fetchEnterpriseAsRequestAttachmentBlob(apiBaseUrl, attachment.id);
            const objectUrl = URL.createObjectURL(blob);
            objectUrls.push(objectUrl);
            return [attachment.id, objectUrl] as const;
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
        if (isMounted) onNotify(e instanceof Error ? e.message : '엔터프라이즈 기술지원 사진 조회 실패', 'error');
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
  }, [apiBaseUrl, onNotify, selected, showForm]);

  // ── 자산 자동완성 ──────────────────────────────────────────────────────
  // 입력은 즉시 반영(타이핑 반응성)하되, 실제 검색 API 는 디바운스해서 호출한다.
  // 매 키 입력마다 호출하면 "삼성전자" 한 단어에 5번 요청이 나가고, 응답 순서가
  // 역전되면 stale 결과가 최신 입력 결과를 덮을 수 있다.
  const handleAssetSearch = (value: string) => {
    setAssetQuery(value);
    setSelectedAsset(null);
    setForm(prev => ({ ...prev, assetId: null }));
  };

  const debouncedAssetQuery = useDebouncedValue(assetQuery, 250);
  useEffect(() => {
    const q = debouncedAssetQuery.trim();
    // 자산이 이미 선택된 상태(선택 시 assetQuery 를 라벨로 채움)면 재검색하지 않는다.
    if (!q || selectedAsset) {
      setAssetSuggestions([]);
      return;
    }
    const controller = new AbortController();
    searchEnterpriseAssets(apiBaseUrl, { q, page: 0, size: 8 })
      .then(data => {
        // 입력이 바뀌어 cleanup 이 돌면 aborted=true → stale 결과를 버린다.
        if (!controller.signal.aborted) setAssetSuggestions(data.content);
      })
      .catch(e => {
        if (!controller.signal.aborted) {
          onNotify(e instanceof Error ? e.message : '시스템 검색 실패', 'error');
        }
      });
    return () => controller.abort();
  }, [debouncedAssetQuery, selectedAsset, apiBaseUrl, onNotify]);

  const selectAsset = (asset: EnterpriseAssetDto) => {
    if (!asset.id) return;
    // 서버(엑셀)에 담당자가 저장돼 있으면 요청자를 자동 채움 — 매번 손으로 안 적게.
    // 이미 입력해둔 값이 있으면 덮어쓰지 않는다(사용자 입력 우선).
    const autoContact = asset.systemManager || asset.businessManager || asset.developerManager || '';
    setForm(prev => ({
      ...prev,
      assetId: asset.id ?? null,
      contactName: prev.contactName.trim() ? prev.contactName : autoContact,
    }));
    setSelectedAsset(asset);
    setAssetQuery(`${asset.serialNumber}${asset.hostName ? ` · ${asset.hostName}` : ''}`);
    setAssetSuggestions([]);
  };

  // ── 티켓 검색('#12'·'12'·검색어) — 이어서 모드에서 티켓을 아직 안 골랐을 때만 ──
  const debouncedTicketQuery = useDebouncedValue(ticketQuery, 250);
  useEffect(() => {
    const q = debouncedTicketQuery.trim();
    if (ticketMode !== 'CONTINUE' || selectedTicket || !q) {
      setTicketCandidates([]);
      return;
    }
    const controller = new AbortController();
    searchEnterpriseSupportTickets(apiBaseUrl, q)
      .then(data => { if (!controller.signal.aborted) setTicketCandidates(data); })
      .catch(e => {
        if (!controller.signal.aborted) onNotify(e instanceof Error ? e.message : '케이스 검색 실패', 'error');
      });
    return () => controller.abort();
  }, [debouncedTicketQuery, ticketMode, selectedTicket, apiBaseUrl, onNotify]);

  // ── 새 티켓 모드: 같은 서버·사업의 진행중 티켓 안내 ──
  const debouncedFormProjectName = useDebouncedValue(form.assetUnknown ? form.projectName.trim() : '', 400);
  useEffect(() => {
    if (!showForm || ticketMode !== 'NEW' || (form.assetId == null && !debouncedFormProjectName)) {
      setOpenSuggestions([]);
      return;
    }
    const controller = new AbortController();
    fetchEnterpriseSupportTicketOpenSuggestions(apiBaseUrl, form.assetId, debouncedFormProjectName || null)
      .then(data => { if (!controller.signal.aborted) setOpenSuggestions(data); })
      // 안내용이라 실패해도 접수는 막지 않는다.
      .catch(() => { if (!controller.signal.aborted) setOpenSuggestions([]); });
    return () => controller.abort();
  }, [showForm, ticketMode, form.assetId, debouncedFormProjectName, apiBaseUrl]);

  // 티켓을 고른 순서가 뒤바뀌어 늦게 온 응답이 폼을 덮지 않게 마지막 선택만 반영한다.
  const prefillTokenRef = useRef(0);
  // 티켓 가장 최근 조치의 서버·사업명·요청자로 폼을 채운다. 처리 유형은 비워 둔다. 채운 뒤에도 바꿀 수 있다.
  const prefillFromTicket = async (ticketId: number) => {
    const token = ++prefillTokenRef.current;
    try {
      const detail = ticketDetails[ticketId] ?? await fetchEnterpriseSupportTicket(apiBaseUrl, ticketId);
      const last = detail.entries[0]; // entries 는 최근 날짜가 먼저
      if (!last || token !== prefillTokenRef.current) return;
      const asset = last.assetId != null ? await fetchEnterpriseAsset(apiBaseUrl, last.assetId) : null;
      if (token !== prefillTokenRef.current) return;
      setForm(prev => ({
        ...prev,
        assetUnknown: asset == null,
        assetId: asset?.id ?? null,
        freeAssetInfo: '',
        projectName: asset == null ? (last.projectName ?? detail.projectName ?? '') : '',
        serviceType: '',
        contactName: last.contactName ?? '',
        contactPhone: last.contactPhone ?? '',
        contactPosition: last.contactPosition ?? '',
      }));
      setSelectedAsset(asset);
      setAssetQuery(asset ? `${asset.serialNumber}${asset.hostName ? ` · ${asset.hostName}` : ''}` : '');
      setAssetSuggestions([]);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '케이스 정보를 불러오지 못했습니다. 서버를 직접 골라주세요.', 'error');
    }
  };

  // prefill=false: 새 티켓 모드 배너에서 고를 때 — 이미 고른 서버·입력값을 그대로 둔다.
  const chooseTicket = (ticket: EnterpriseSupportTicketSummaryDto, prefill = true) => {
    setTicketMode('CONTINUE');
    setSelectedTicket(ticket);
    setTicketQuery('');
    setTicketCandidates([]);
    if (prefill) void prefillFromTicket(ticket.id);
  };

  // ── 상세 수정 모드 자산 교체용 인라인 자동완성 ──────────────────────────
  const debouncedDetailAssetQuery = useDebouncedValue(detailAssetQuery, 250);
  useEffect(() => {
    const q = debouncedDetailAssetQuery.trim();
    // 자산을 이미 골랐으면(라벨 노출) 재검색하지 않는다.
    if (!q || detailNewAssetId != null) {
      setDetailAssetSuggestions([]);
      return;
    }
    const controller = new AbortController();
    searchEnterpriseAssets(apiBaseUrl, { q, page: 0, size: 8 })
      .then(data => {
        if (!controller.signal.aborted) setDetailAssetSuggestions(data.content);
      })
      .catch(e => {
        if (!controller.signal.aborted) {
          onNotify(e instanceof Error ? e.message : '시스템 검색 실패', 'error');
        }
      });
    return () => controller.abort();
  }, [debouncedDetailAssetQuery, detailNewAssetId, apiBaseUrl, onNotify]);

  const selectDetailAsset = (asset: EnterpriseAssetDto) => {
    if (!asset.id) return;
    setDetailNewAssetId(asset.id);
    setDetailNewAssetLabel(`${asset.serialNumber}${asset.hostName ? ` · ${asset.hostName}` : ''}`);
    setDetailNewAssetProjectName(asset.projectName ?? '');
    setDetailAssetQuery('');
    setDetailAssetSuggestions([]);
  };

  // ── 폼 액션 ───────────────────────────────────────────────────────────
  const resetForm = () => {
    setForm(newForm());
    setAssetQuery('');
    setSelectedAsset(null);
    setAssetSuggestions([]);
    setPendingPhotos([]);
    setEditingItem(null);
    setFormHandlerId(currentUser?.id ?? null);
    setTicketMode('NEW');
    setTicketQuery('');
    setTicketCandidates([]);
    setSelectedTicket(null);
    setOpenSuggestions([]);
  };
  const openCreateForm = () => { resetForm(); setShowForm(true); };
  // 티켓 [조치 추가] — 이어서 모드 + 그 티켓 선택 상태로 연다.
  const openContinueForm = (ticket: EnterpriseSupportTicketSummaryDto) => {
    resetForm();
    chooseTicket(ticket);
    setShowForm(true);
  };
  const closeForm = () => { resetForm(); setShowForm(false); };

  const appendPendingPhotos = useCallback((files: FileList | null) => {
    const nextFiles = Array.from(files ?? []);
    if (nextFiles.length === 0) return;
    setPendingPhotos(current => {
      const seen = new Set(current.map(f => `${f.name}-${f.size}-${f.lastModified}`));
      const merged = [...current];
      nextFiles.forEach(file => {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        if (!seen.has(key)) { seen.add(key); merged.push(file); }
      });
      return merged;
    });
  }, []);

  const handleCreate = async () => {
    // 시스템 모름 모드면 자유 입력값이 필수, 아니면 assetId 가 필수.
    if (form.assetUnknown) {
      if (!form.freeAssetInfo.trim() && !form.projectName.trim()) {
        onNotify('시스템 정보나 사업명 중 하나는 입력해주세요.', 'error'); return;
      }
    } else if (!form.assetId) {
      onNotify('엔터프라이즈 시스템을 선택해주세요.', 'error'); return;
    }
    if (!form.issueSummary.trim()) { onNotify('증상을 입력해주세요.', 'error'); return; }
    const continueTicketId = !editingItem && ticketMode === 'CONTINUE' ? selectedTicket?.id ?? null : null;
    if (!editingItem && ticketMode === 'CONTINUE' && continueTicketId == null) {
      onNotify('이어서 접수할 케이스를 골라주세요.', 'error'); return;
    }
    if (usesVisitDate(form.serviceType)) {
      if (!form.visitDate) { onNotify('방문일을 선택해주세요.', 'error'); return; }
      if (!form.contactName.trim()) { onNotify('요청자 이름을 입력해주세요.', 'error'); return; }
    }

    setIsSaving(true);
    try {
      const payload = {
        assetId: form.assetUnknown ? null : form.assetId,
        freeAssetInfo: form.assetUnknown ? form.freeAssetInfo.trim() || null : null,
        projectName: form.assetUnknown ? form.projectName.trim() || null : null,
        issueSummary: form.issueSummary,
        serviceType: form.serviceType || null,
        contactName: form.contactName.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        contactPosition: form.contactPosition.trim() || null,
        inboundAt: usesInboundAt(form.serviceType) ? dateInputToInboundAt(form.inboundAt) : null,
        visitDate: usesVisitDate(form.serviceType) && form.visitDate ? form.visitDate : null,
        workReport: form.workReport || null,
        // 로그인 사용자와 다를 때만 보낸다(없으면 백엔드가 로그인 사용자로).
        handledByUserId: formHandlerId != null && formHandlerId !== (currentUser?.id ?? null) ? formHandlerId : null,
      };
      const saved = editingItem
        ? await updateEnterpriseAsRequest(apiBaseUrl, editingItem.id, payload)
        : await createEnterpriseAsRequest(apiBaseUrl, { ...payload, ticketId: continueTicketId });
      for (const photo of pendingPhotos) {
        await uploadEnterpriseAsRequestAttachment(apiBaseUrl, saved.id, photo);
      }
      onNotify(
        editingItem ? '기술지원 수정 완료'
          : saved.ticketId == null ? '기술지원 접수 완료'
          : continueTicketId != null ? `케이스 #${saved.ticketId} 에 지원 추가`
          : `케이스 #${saved.ticketId} 접수`,
        'success',
      );
      closeForm();
      setSelected(saved);
      if (saved.ticketId != null) {
        setListTab('TICKET');
        setExpandedTicketId(saved.ticketId);
        void loadTicketDetail(saved.ticketId);
      }
      await loadItems();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 저장 실패', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // ── 상세 패널 액션 (상태/편집/사진) ────────────────────────────────────
  const handleDeleteRequest = async (target: EnterpriseAsRequestDto) => {
    const lastInCase = target.ticketId != null
      && (ticketDetails[target.ticketId]?.entries.length ?? tickets.find(t => t.id === target.ticketId)?.entryCount) === 1;
    const message = lastInCase
      ? `케이스 #${target.ticketId}의 마지막 지원 건입니다. 삭제하면 케이스도 함께 사라집니다. 삭제할까요?`
      : '이 지원 건을 삭제할까요?';
    if (!window.confirm(message)) return;
    try {
      await deleteEnterpriseAsRequest(apiBaseUrl, target.id);
      setItems(prev => prev.filter(r => r.id !== target.id));
      if (selected?.id === target.id) setSelected(null);
      onNotify('삭제 완료', 'success');
      if (target.ticketId != null) await refreshTickets();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  const handleStatusChange = async (target: EnterpriseAsRequestDto, status: AsStatus) => {
    try {
      const updated = await updateEnterpriseAsRequest(apiBaseUrl, target.id, { status });
      setItems(prev => prev.map(r => r.id === updated.id ? updated : r));
      if (selected?.id === updated.id) setSelected(updated);
      onNotify('상태 변경 완료', 'success');
      if (updated.ticketId != null) await refreshTickets();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '상태 변경 실패', 'error');
    }
  };

  const handleSaveDetail = async () => {
    if (!selected) return;
    setIsDetailSaving(true);
    try {
      // 호스트명이 바뀌었고 연결된 자산이 있으면, 먼저 자산 host_name 을 PATCH 한다.
      // (assetId=null 인 자유 건은 호스트명 편집 자체가 비활성이라 여기로 오지 않는다.)
      const trimmedHostName = detailHostName.trim();
      const hostNameChanged = trimmedHostName !== (selected.hostName ?? '');
      if (selected.assetId != null && hostNameChanged) {
        await patchEnterpriseAssetHostName(apiBaseUrl, selected.assetId, trimmedHostName || null);
      }
      // freeAssetInfo 는 값이 바뀌었을 때만 전송(백엔드: null=변경 안 함).
      const trimmedFreeInfo = detailFreeAssetInfo.trim();
      const freeInfoChanged = trimmedFreeInfo !== (selected.freeAssetInfo ?? '');
      // 사업명은 서버 미연결 건에서만 편집. 백엔드: null=변경 안 함, ''=비움.
      const trimmedProjectName = detailProjectName.trim();
      const projectNameChanged = selected.assetId == null && detailNewAssetId == null
        && trimmedProjectName !== (selected.projectName ?? '');
      const updated = await updateEnterpriseAsRequest(apiBaseUrl, selected.id, {
        // 새 자산을 골랐을 때만 assetId 전송(null=변경 안 함).
        assetId: detailNewAssetId ?? null,
        freeAssetInfo: freeInfoChanged ? (trimmedFreeInfo || null) : null,
        projectName: projectNameChanged ? trimmedProjectName : null,
        serviceType: (detailServiceType || null) as AsServiceType | null,
        inboundAt: usesInboundAt(detailServiceType) ? dateInputToInboundAt(detailInboundAt) : null,
        visitDate: usesVisitDate(detailServiceType) && detailVisitDate ? detailVisitDate : null,
        contactName: detailContactName.trim() || null,
        contactPhone: detailContactPhone.trim() || null,
        contactPosition: detailContactPosition.trim() || null,
        workReport: detailWorkReport.trim() || null,
        // 처리자가 바뀐 경우에만 전송.
        handledByUserId: detailHandlerId != null && detailHandlerId !== (selected.handledById ?? null) ? detailHandlerId : null,
      });
      setItems(prev => prev.map(r => r.id === updated.id ? updated : r));
      setSelected(updated);
      setIsDetailEditing(false);
      onNotify('기술지원 수정 완료', 'success');
      if (updated.ticketId != null) await refreshTickets();
      // 호스트명이 자산 단위로 바뀌었으면, 같은 자산을 공유하는 다른 A/S 행들의
      // hostName 까지 최신화되도록 목록을 다시 불러온다.
      if (selected.assetId != null && hostNameChanged) {
        await loadItems();
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 수정 실패', 'error');
    } finally {
      setIsDetailSaving(false);
    }
  };

  const refreshAttachments = async () => {
    if (!selected) return;
    const nextAttachments = await fetchEnterpriseAsRequestAttachments(apiBaseUrl, selected.id);
    const urlEntries = await Promise.all(
      nextAttachments.map(async attachment => {
        const blob = await fetchEnterpriseAsRequestAttachmentBlob(apiBaseUrl, attachment.id);
        return [attachment.id, URL.createObjectURL(blob)] as const;
      }),
    );
    setPreviewUrls(previous => {
      Object.values(previous).forEach(url => URL.revokeObjectURL(url));
      const nextUrls = Object.fromEntries(urlEntries);
      previewUrlsRef.current = nextUrls;
      return nextUrls;
    });
    setAttachments(nextAttachments);
  };

  const handleUploadAttachment = async (files: FileList | null) => {
    if (!selected || !files || files.length === 0) return;
    setIsUploadingAttachment(true);
    try {
      for (const file of Array.from(files)) {
        await uploadEnterpriseAsRequestAttachment(apiBaseUrl, selected.id, file);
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
      await deleteEnterpriseAsRequestAttachment(apiBaseUrl, attachmentId);
      await refreshAttachments();
      setSelectedAttachment(current => (current?.id === attachmentId ? null : current));
      onNotify('기술지원 사진 삭제 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 사진 삭제 실패', 'error');
    }
  };

  // ── 렌더링 ────────────────────────────────────────────────────────────
  // 케이스별 = 케이스 번호 내림차순. 건별 = 모든 조치(케이스 없는 건 포함)를 날짜 내림차순으로.
  // 케이스 상태는 진행중=OPEN / 완료=CLOSED 로 맞춘다.
  const visibleItems = (statusFilter === 'ALL' ? items : items.filter(item => item.status === statusFilter))
    .slice()
    .sort((a, b) => enterpriseAsDate(b).localeCompare(enterpriseAsDate(a)) || (b.id ?? 0) - (a.id ?? 0));
  const ticketStatusOf = (f: 'ALL' | AsStatus) => (f === 'RECEIVED' ? 'OPEN' : 'CLOSED');
  const visibleTickets = (statusFilter === 'ALL' ? tickets : tickets.filter(t => t.status === ticketStatusOf(statusFilter)))
    .slice()
    .sort((a, b) => b.id - a.id);
  const activeTab = listTab;
  const countFor = (f: 'ALL' | AsStatus) => activeTab === 'TICKET'
    ? (f === 'ALL' ? tickets.length : tickets.filter(t => t.status === ticketStatusOf(f)).length)
    : (f === 'ALL' ? items.length : items.filter(item => item.status === f).length);
  const selectedAs = selected;

  const handleOpenModLog = async () => {
    if (!selectedAs) return;
    setIsModLogOpen(true);
    setIsModLogLoading(true);
    try {
      const items = await fetchEnterpriseAsRequestModifications(apiBaseUrl, selectedAs.id);
      setModLogs(items);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '엔터프라이즈 기술지원 수정 이력 조회 실패', 'error');
    } finally {
      setIsModLogLoading(false);
    }
  };

  // 선택된 A/S 의 상세 패널 — 선택된 as-row 바로 아래(아코디언식)에 인라인 렌더한다.
  const ticketTitleOf = (ticketId: number) =>
    ticketDetails[ticketId]?.title ?? tickets.find(t => t.id === ticketId)?.title ?? null;

  // 상세 보기 모드 — 증상을 크게, 핵심 정보는 라벨/값 그리드, 조치 내용은 읽기 쉬운 본문으로.
  const renderDetailView = (item: EnterpriseAsRequestDto) => {
    const freeModel = item.freeAssetInfo?.split(' · ')[1]?.trim();
    const target = item.serialNumber
      ? `${item.serialNumber}${item.hostName ? ` (${item.hostName})` : ''}`
      : `서버 미확인${freeModel ? ` · ${freeModel}` : ''}`;
    const location = formatEnterpriseLocation(item);
    const requester = item.contactName
      ? `${item.contactName}${item.contactPosition ? ` (${item.contactPosition})` : ''}${item.contactPhone ? ` · ${item.contactPhone}` : ''}`
      : null;
    const facts: [string, string | null | undefined][] = [
      ['대상 서버', target],
      ['요청자', requester],
      ['사업명', item.projectName || NO_PROJECT_LABEL],
      ['고객', item.ownerName || item.maintenanceCompany],
      ['위치', location !== '-' ? location : null],
      ['처리자', item.handledByName],
      ['완료일', item.resolvedAt?.slice(0, 10)],
    ];
    // 이관 데이터의 출처 메모("[이관] …")는 본문과 분리해 작게 보여준다.
    const lines = (item.workReport ?? '').split('\n');
    const note = lines.filter(l => l.startsWith('[이관]')).join(' ');
    const report = lines.filter(l => !l.startsWith('[이관]')).join('\n').trim();
    const dateLabel = item.serviceType ? ENT_DATE_LABEL : '접수일';
    return (
      <div className="eav">
        <div className="eav-meta">
          {item.serviceType ? (
            <span className={`as-row-type-tag ${entServiceTypeTagClass(item.serviceType)}`}>
              {entServiceTypeLabel(item.serviceType)}
            </span>
          ) : null}
          <span>{dateLabel} <strong>{enterpriseAsDate(item) || '-'}</strong></span>
        </div>
        <p className="eav-issue">{item.issueSummary}</p>
        <dl className="eav-facts">
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className={k === '사업명' ? 'is-wide' : undefined}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <section className="eav-report">
          <h4>지원 내용</h4>
          {report ? <div className="eav-report-body">{report}</div> : <p className="eav-empty">아직 적힌 지원 내용이 없습니다.</p>}
          {note ? <p className="eav-note">{note}</p> : null}
        </section>
      </div>
    );
  };

  const renderDetailPanel = () => {
    if (!selectedAs) return null;
    return (
      <div className="as-detail-panel">
        {/* 헤더 = 드래그 손잡이. ✕ 로 닫기(행 재클릭으로도 닫힘). */}
        <div className="as-detail-header" onMouseDown={startDetailDrag}>
          <div className="as-detail-header-main eav-head">
            {selectedAs.ticketId != null ? (
              <>
                <strong className="eav-head-no">#{selectedAs.ticketId}</strong>
                <span className="eav-head-title">{ticketTitleOf(selectedAs.ticketId) ?? ''}</span>
              </>
            ) : (
              <span className="eav-head-title">케이스 없는 기술지원</span>
            )}
          </div>
          <div className="as-detail-header-actions">
            <span className={selectedAs.status === 'COMPLETED' ? 'status-pill completed' : 'status-pill'}>{selectedAs.status === 'COMPLETED' ? '완료' : '진행중'}</span>
            <button className="as-detail-close" onClick={() => setSelected(null)} type="button" aria-label="닫기">✕</button>
          </div>
        </div>

        <div className="as-detail-body">
          {!isDetailEditing ? renderDetailView(selectedAs) : (
          <>
          <section className="as-report-block as-report-block--issue">
            <h4>증상</h4>
            <p>{selectedAs.issueSummary}</p>
          </section>

          {isDetailEditing && (
            <section className="as-report-block">
              <h4>대상 시스템</h4>
              <div className="as-detail-product-edit">
                <div className="as-detail-product-current">
                  <span>현재</span>
                  <strong>
                    {detailNewAssetId != null
                      ? detailNewAssetLabel
                      : (selectedAs.serialNumber || selectedAs.model || selectedAs.freeAssetInfo || '(시스템 미지정)')}
                  </strong>
                  {detailNewAssetId != null && (
                    <button
                      type="button"
                      className="ghost-button is-small"
                      onClick={() => {
                        setDetailNewAssetId(null);
                        setDetailNewAssetLabel('');
                        setDetailNewAssetProjectName('');
                      }}>
                      선택 취소
                    </button>
                  )}
                </div>
                <div className="as-product-search-wrap">
                  <input
                    className="text-input"
                    placeholder="다른 시스템으로 변경하려면 일련번호/호스트명/모델 검색 후 선택"
                    value={detailAssetQuery}
                    onChange={e => setDetailAssetQuery(e.target.value)}
                    autoComplete="off"
                  />
                  {detailAssetSuggestions.length > 0 && (
                    <ul className="as-product-suggestions">
                      {detailAssetSuggestions.map(asset => (
                        <li
                          key={asset.id ?? asset.serialNumber}
                          className="as-product-suggestion-item"
                          onClick={() => selectDetailAsset(asset)}>
                          <strong>{asset.serialNumber}</strong>
                          {asset.hostName || asset.model
                            ? <span>{asset.hostName || asset.model}</span>
                            : null}
                          <span className="as-suggestion-type-badge">{formatEnterpriseLocation(asset)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <label className="as-detail-inline-field as-detail-free-info-field">
                  <span>사업명</span>
                  {selectedAs.assetId == null && detailNewAssetId == null ? (
                    <input
                      className="text-input as-detail-compact-control as-detail-compact-control--wide"
                      value={detailProjectName}
                      onChange={e => setDetailProjectName(e.target.value)}
                      maxLength={255}
                      placeholder="납품건 사업명 (선택)"
                    />
                  ) : (
                    <strong>{(detailNewAssetId != null ? detailNewAssetProjectName : selectedAs.projectName) || '-'}</strong>
                  )}
                </label>
                <label className="as-detail-inline-field as-detail-free-info-field">
                  <span>시스템 정보(자유 입력)</span>
                  <input
                    className="text-input as-detail-compact-control as-detail-compact-control--wide"
                    value={detailFreeAssetInfo}
                    onChange={e => setDetailFreeAssetInfo(e.target.value)}
                    maxLength={255}
                    placeholder="시스템을 특정하지 못할 때의 자유 메모"
                  />
                </label>
              </div>
            </section>
          )}

          <section className="as-report-block">
            <h4>처리 정보</h4>
            <div className="as-report-info-table">
              <div>
                <span>호스트명</span>
                {isDetailEditing && selectedAs.assetId != null ? (
                  <input
                    className="text-input as-detail-compact-control as-detail-compact-control--wide"
                    value={detailHostName}
                    onChange={e => setDetailHostName(e.target.value)}
                    maxLength={255}
                    placeholder="연결된 시스템의 호스트명"
                  />
                ) : isDetailEditing && selectedAs.assetId == null ? (
                  <strong className="as-detail-muted">연결된 시스템이 없어 호스트명을 수정할 수 없습니다</strong>
                ) : (
                  <strong>{selectedAs.hostName || '-'}</strong>
                )}
              </div>
              <div><span>접수일</span><strong>{selectedAs.inboundAt?.slice(0, 10) ?? selectedAs.createdAt?.slice(0, 10) ?? '-'}</strong></div>
              <div>
                <span>처리자</span>
                {isDetailEditing ? (
                  <select
                    className="text-input as-date-input"
                    value={detailHandlerId ?? ''}
                    onChange={e => setDetailHandlerId(e.target.value ? Number(e.target.value) : null)}>
                    {detailHandlerId == null && <option value="">선택</option>}
                    {handlerOptions(selectedAs.handledById ?? null, selectedAs.handledByName)}
                  </select>
                ) : (
                  <strong>{selectedAs.handledByName || '-'}</strong>
                )}
              </div>
              <div><span>완료일</span><strong>{selectedAs.resolvedAt ? selectedAs.resolvedAt.slice(0, 10) : '-'}</strong></div>
              <div>
                <span>지원 유형</span>
                {isDetailEditing ? (
                  <select
                    className="text-input as-date-input"
                    value={detailServiceType}
                    onChange={e => setDetailServiceType((e.target.value || '') as AsServiceType | '')}>
                    <option value="">선택 안 함</option>
                    {ENT_SERVICE_TYPES.map(t => <option key={t} value={t}>{entServiceTypeLabel(t)}</option>)}
                  </select>
                ) : (
                  <strong>{entServiceTypeLabel(selectedAs.serviceType)}</strong>
                )}
              </div>
            </div>
          </section>

          {isDetailEditing && usesInboundAt(detailServiceType) && (
            <section className="as-report-block">
              <h4>기술지원 정보</h4>
              <input
                className="text-input as-date-input"
                type="date" max="9999-12-31"
                value={detailInboundAt}
                onChange={e => setDetailInboundAt(e.target.value)}
              />
            </section>
          )}
          {isDetailEditing && usesVisitDate(detailServiceType) && (
            <section className="as-report-block">
              <h4>방문 정보</h4>
              <div className="as-report-edit-fields">
                <input
                  className="text-input as-date-input"
                  type="date" max="9999-12-31"
                  value={detailVisitDate}
                  onChange={e => setDetailVisitDate(e.target.value)}
                />
              </div>
            </section>
          )}
          {/* 요청자 — 처리 유형과 상관없이 항상(일반대응도 메일·전화 요청자가 있다). */}
          {isDetailEditing && (
            <section className="as-report-block">
              <h4>요청자</h4>
              <div className="as-report-edit-fields">
                <div className="as-direct-contact-fields">
                  <input
                    className="text-input"
                    placeholder={usesVisitDate(detailServiceType) ? '요청자 이름 *' : '요청자 이름'}
                    value={detailContactName}
                    onChange={e => setDetailContactName(e.target.value)}
                  />
                  <input
                    className="text-input"
                    placeholder="연락처"
                    value={detailContactPhone}
                    onChange={e => setDetailContactPhone(formatPhoneNumberInput(e.target.value))}
                    inputMode="numeric"
                    maxLength={13}
                  />
                  <input
                    className="text-input"
                    placeholder="직책/메모"
                    value={detailContactPosition}
                    onChange={e => setDetailContactPosition(e.target.value)}
                  />
                </div>
              </div>
            </section>
          )}
          <section className="as-report-block">
            <h4>작업 보고서</h4>
            <div className="as-detail-memo-wrap">
              <textarea
                className="text-input as-memo-input"
                rows={3}
                value={detailWorkReport}
                onChange={e => setDetailWorkReport(e.target.value)}
              />
            </div>
          </section>
          </>
          )}
          {(isDetailEditing || isAttachmentLoading || attachments.length > 0) && (
          <section className="as-report-block as-attachment-row">
            <h4>첨부 파일</h4>
            <div className="as-attachment-panel">
              <div className="as-attachment-toolbar">
                {isDetailEditing && (
                  <label className="ghost-button is-small">
                    파일 추가
                    <input
                      type="file"
                      accept={ATTACHMENT_ACCEPT}
                      multiple
                      style={{ display: 'none' }}
                      onChange={e => { void handleUploadAttachment(e.target.files); e.currentTarget.value = ''; }}
                      disabled={isUploadingAttachment}
                    />
                  </label>
                )}
                {isDetailEditing && <span className="as-attachment-hint">{ATTACHMENT_HINT}</span>}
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
                          onClick={() => setSelectedAttachment(attachment)}>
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
                          onClick={() => window.open(attachmentViewUrl('enterprise', attachment.id, attachment.originalFileName), '_blank')}>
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
                            onClick={() => window.open(attachmentViewUrl('enterprise', attachment.id, attachment.originalFileName), '_blank')}>
                            보기
                          </button>
                          {url && (
                          <button
                            className="ghost-button is-small as-attachment-dl"
                            type="button"
                            title="다운로드"
                            onClick={() => downloadBlobUrl(url, attachment.originalFileName)}>
                            받기
                          </button>
                        )}
                        {isDetailEditing && (
                          <button
                            className="ghost-button is-small as-attachment-delete"
                            type="button"
                            onClick={() => void handleDeleteAttachment(attachment.id)}>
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
          )}
        </div>

        <div className="as-detail-actions">
          {isDetailEditing ? (
            <>
              <button
                className="ghost-button is-small"
                type="button"
                onClick={() => setIsDetailEditing(false)}>
                취소
              </button>
              <button
                className="primary-button is-small"
                type="button"
                disabled={isDetailSaving}
                onClick={() => void handleSaveDetail()}>
                {isDetailSaving ? '저장중…' : '저장'}
              </button>
            </>
          ) : (
            <>
              <button
                className="ghost-button is-small"
                type="button"
                onClick={() => setIsDetailEditing(true)}>
                수정
              </button>
              {selectedAs.status === 'RECEIVED' ? (
                <button
                  className="primary-button is-small"
                  type="button"
                  onClick={() => void handleStatusChange(selectedAs, 'COMPLETED')}>
                  완료 처리
                </button>
              ) : (
                <button
                  className="ghost-button is-small"
                  type="button"
                  onClick={() => void handleStatusChange(selectedAs, 'RECEIVED')}>
                  진행중으로 되돌리기
                </button>
              )}
              <button
                className="danger-button is-small"
                type="button"
                onClick={() => void handleDeleteRequest(selectedAs)}>
                삭제
              </button>
              <button
                className="ghost-button is-small"
                type="button"
                onClick={() => void handleOpenModLog()}>
                수정내역
              </button>
            </>
          )}
        </div>

        {selectedAttachment && previewUrls[selectedAttachment.id] ? (
          <PhotoViewer
            photos={attachments.filter(a => previewUrls[a.id] && isImageAttachment(a)).map(a => ({ id: a.id, name: a.originalFileName, url: previewUrls[a.id] }))}
            currentId={selectedAttachment.id}
            onChange={id => setSelectedAttachment(attachments.find(a => a.id === id) ?? null)}
            onClose={() => setSelectedAttachment(null)}
          />
        ) : null}

        {isModLogOpen && (
          <div className="as-image-modal-backdrop" onClick={() => setIsModLogOpen(false)}>
            <div className="as-image-modal-card as-modlog-modal-card" onClick={e => e.stopPropagation()}>
              <div className="as-image-modal-header">
                <strong>수정 이력</strong>
                <button className="ghost-button is-small" onClick={() => setIsModLogOpen(false)}>
                  닫기
                </button>
              </div>
              <div className="as-modlog-body">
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
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="as-management-view">
      <div className="as-search-bar">
        <input
          className="text-input"
          placeholder="사업명, 일련번호, 호스트명, 모델, 업체명, 증상, 담당자 이름으로 검색"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void loadItems()}
        />
        <button className="ghost-button is-small" onClick={() => void loadItems()} disabled={isLoading} type="button">
          {isLoading ? '검색중…' : '검색'}
        </button>
        <button
          className="primary-button is-small"
          onClick={() => (showForm ? closeForm() : openCreateForm())}
          type="button">
          {showForm ? '접수 취소' : '+ 기술지원 접수'}
        </button>
      </div>

      <div className="etk-seg" role="tablist">
        {([['TICKET', '케이스별'], ['ENTRY', '건별']] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={activeTab === value}
            className={`etk-seg-btn${activeTab === value ? ' is-active' : ''}`}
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
            onClick={() => setStatusFilter(option.value as 'ALL' | AsStatus)}>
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
          style={formPos ? { left: formPos.x, top: formPos.y, zIndex: 90 } : { zIndex: 90, visibility: 'hidden' }}>
          <div className="as-form-panel">
          {/* 헤더 = 드래그 손잡이 (테라텍 접수 폼과 동일 UX) */}
          <header className="as-detail-header" onMouseDown={startFormDrag}>
            <div className="as-detail-title">
              <strong>{editingItem ? '기술지원 수정' : '기술지원 접수'}</strong>
              <span>시스템 · 증상 · 지원 유형 · 담당자를 입력하세요.</span>
            </div>
            <div className="as-detail-header-actions">
              <button type="button" className="as-detail-close" onClick={closeForm} aria-label="닫기">✕</button>
            </div>
          </header>
          {!editingItem && (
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
                    <div className="etk-line"><TicketLine ticket={selectedTicket} /></div>
                    <button type="button" className="etk-chip-clear" onClick={() => setSelectedTicket(null)} aria-label="케이스 선택 해제">✕</button>
                  </div>
                ) : (
                  <div className="as-product-search-wrap">
                    <input
                      className="text-input"
                      placeholder="케이스 번호(#12 또는 12) 또는 제목·사업명·시리얼 검색"
                      value={ticketQuery}
                      onChange={e => setTicketQuery(e.target.value)}
                      autoComplete="off"
                    />
                    {ticketCandidates.length > 0 && (
                      <ul className="as-product-suggestions etk-candidates">
                        {ticketCandidates.map(t => (
                          <li key={t.id} className="etk-line" onClick={() => chooseTicket(t)}>
                            <TicketLine ticket={t} />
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
          )}
          <div className="as-form-row">
            <label className="as-form-label">시스템 검색 *</label>
            <div className="as-product-search-wrap">
              <label className="as-product-unknown-check">
                <input
                  type="checkbox"
                  checked={form.assetUnknown}
                  onChange={e => {
                    const assetUnknown = e.target.checked;
                    // 모드 전환 시 반대편 입력값/연관 상태를 비운다.
                    setForm(f => ({
                      ...f,
                      assetUnknown,
                      assetId: null,
                      freeAssetInfo: assetUnknown ? f.freeAssetInfo : '',
                      projectName: assetUnknown ? f.projectName : '',
                    }));
                    setAssetQuery('');
                    setSelectedAsset(null);
                    setAssetSuggestions([]);
                  }}
                />
                대상 시스템(서버)을 모름 · 직접 입력 (추후 지정 가능)
              </label>
              {form.assetUnknown ? (
                <input
                  className="text-input"
                  placeholder="아는 정보를 자유롭게 입력 (예: 고객사 A 1U 서버, 호스트명 일부 등) — 나중에 시스템으로 교체 가능"
                  value={form.freeAssetInfo}
                  onChange={e => setForm(f => ({ ...f, freeAssetInfo: e.target.value }))}
                  maxLength={255}
                  autoComplete="off"
                />
              ) : (
                <>
                  <input
                    className="text-input"
                    placeholder="일련번호, 호스트명, 모델명 입력 후 목록에서 선택"
                    value={assetQuery}
                    onChange={e => void handleAssetSearch(e.target.value)}
                    autoComplete="off"
                  />
                  {assetSuggestions.length > 0 && (
                    <ul className="as-product-suggestions">
                      {assetSuggestions.map(asset => (
                        <li
                          key={asset.id ?? asset.serialNumber}
                          className="as-product-suggestion-item"
                          onClick={() => selectAsset(asset)}>
                          <strong>{asset.serialNumber}</strong>
                          {asset.hostName || asset.model
                            ? <span>{asset.hostName || asset.model}</span>
                            : null}
                          <span className="as-suggestion-type-badge">{formatEnterpriseLocation(asset)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {form.assetId && <span className="as-selected-badge">선택됨</span>}
                </>
              )}
            </div>
          </div>
          {form.assetUnknown ? (
            <div className="as-form-row">
              <label className="as-form-label">사업명</label>
              <input
                className="text-input"
                placeholder="납품건 사업명 (선택)"
                value={form.projectName}
                onChange={e => setForm(f => ({ ...f, projectName: e.target.value }))}
                maxLength={255}
              />
            </div>
          ) : selectedAsset ? (
            <div className="as-form-row">
              <label className="as-form-label">사업명</label>
              <span className="as-handler-name">{selectedAsset.projectName || '-'}</span>
            </div>
          ) : null}
          {!form.assetUnknown && selectedAsset ? (
            <div className="as-form-row">
              <label className="as-form-label">모델/위치</label>
              <span className="as-handler-name">
                {selectedAsset.model || '-'} · {formatEnterpriseLocation(selectedAsset)}
              </span>
            </div>
          ) : null}
          <div className="as-form-row">
            <label className="as-form-label">증상 요약 *</label>
            <input
              className="text-input"
              placeholder="예: RAM 불량, 부팅 불가, NIC 인식 안 됨"
              value={form.issueSummary}
              onChange={e => setForm(prev => ({ ...prev, issueSummary: e.target.value }))}
            />
          </div>
          <div className="as-form-row">
            <label className="as-form-label">지원 유형</label>
            <select
              className="text-input eas-form-control"
              value={form.serviceType}
              onChange={e => setForm(prev => ({ ...prev, serviceType: (e.target.value || '') as AsServiceType | '' }))}>
              <option value="">선택 안 함</option>
              {ENT_SERVICE_TYPES.map(t => <option key={t} value={t}>{entServiceTypeLabel(t)}</option>)}
            </select>
          </div>
          {usesInboundAt(form.serviceType) && (
            <div className="as-form-row">
              <label className="as-form-label">{ENT_DATE_LABEL}</label>
              <input
                className="text-input eas-form-control"
                type="date" max="9999-12-31"
                value={form.inboundAt}
                onChange={e => setForm(prev => ({ ...prev, inboundAt: e.target.value }))}
              />
            </div>
          )}
          {usesVisitDate(form.serviceType) && (
            <>
              <div className="as-form-row">
                <label className="as-form-label">방문일 *</label>
                <input
                  className="text-input as-date-input"
                  type="date" max="9999-12-31"
                  value={form.visitDate}
                  onChange={e => setForm(prev => ({ ...prev, visitDate: e.target.value }))}
                />
              </div>
            </>
          )}
          {/* 요청자 — 처리 유형과 상관없이 항상. 현장지원만 필수. */}
          <div className="as-form-row">
                <label className="as-form-label">{usesVisitDate(form.serviceType) ? '요청자 *' : '요청자'}</label>
                <div className="as-direct-contact-fields">
                  <input
                    className="text-input"
                    placeholder="요청자 이름"
                    value={form.contactName}
                    onChange={e => setForm(prev => ({ ...prev, contactName: e.target.value }))}
                  />
                  <input
                    className="text-input"
                    placeholder="연락처"
                    value={form.contactPhone}
                    onChange={e => setForm(prev => ({ ...prev, contactPhone: formatPhoneNumberInput(e.target.value) }))}
                    inputMode="numeric"
                    maxLength={13}
                  />
                  <input
                    className="text-input"
                    placeholder="직책/메모"
                    value={form.contactPosition}
                    onChange={e => setForm(prev => ({ ...prev, contactPosition: e.target.value }))}
                  />
                </div>
              </div>
          <div className="as-form-row">
            <label className="as-form-label">작업 보고서</label>
            <textarea
              className="text-input as-memo-input"
              rows={3}
              placeholder="지원 상세 내용 (원인, 교체 부품, 결과 등)"
              value={form.workReport}
              onChange={e => setForm(prev => ({ ...prev, workReport: e.target.value }))}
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
                onChange={e => { appendPendingPhotos(e.target.files); e.currentTarget.value = ''; }}
              />
              <span className="as-attachment-hint">여러 개를 한 번에 선택할 수 있습니다. {ATTACHMENT_HINT}</span>
              {pendingPhotos.length > 0 && (
                <div className="as-create-photo-list">
                  {pendingPhotos.map(photo => (
                    <span key={`${photo.name}-${photo.size}-${photo.lastModified}`}>
                      {photo.name}
                      <button
                        type="button"
                        onClick={() => setPendingPhotos(curr => curr.filter(p => p !== photo))}
                        aria-label={`${photo.name} 제거`}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="as-form-row">
            <label className="as-form-label">처리자</label>
            <select
              className="text-input eas-form-control"
              value={formHandlerId ?? ''}
              onChange={e => setFormHandlerId(e.target.value ? Number(e.target.value) : null)}>
              {formHandlerId == null && <option value="">선택</option>}
              {handlerOptions(currentUser?.id ?? null, currentUser?.userName)}
            </select>
          </div>
          <div className="as-form-actions">
            <button
              className="primary-button is-small"
              onClick={() => void handleCreate()}
              disabled={isSaving}
              type="button">
              {isSaving ? '저장중…' : editingItem ? '수정 저장' : '접수 저장'}
            </button>
          </div>
          </div>
        </div>
      )}

      {activeTab === 'TICKET' ? (
      <div className="as-list-panel eas-list-panel">
        {visibleTickets.length === 0 && !isLoading && <div className="as-empty">케이스가 없습니다.</div>}
        {visibleTickets.map(ticket => {
          const isOpen = expandedTicketId === ticket.id;
          const detail = isOpen ? ticketDetails[ticket.id] : undefined;
          return (
            <div className={`as-group-card eas-group etk-ticket${isOpen ? ' is-open' : ''}`} key={ticket.id}>
              <button className="etk-line" type="button" aria-expanded={isOpen} onClick={() => toggleTicket(ticket.id)}>
                <TicketLine ticket={ticket} />
              </button>
              {isOpen ? (
                <div className="etk-body">
                  {!detail ? (
                    <div className="eas-empty">불러오는 중…</div>
                  ) : (
                    <TicketTimeline
                      entries={detail.entries}
                      selectedId={selected?.id ?? null}
                      onEntryClick={entry => setSelected(prev => prev?.id === entry.id ? null : entry)}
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
        {visibleItems.length === 0 && !isLoading && (
          <div className="as-empty">기술지원 내역이 없습니다.</div>
        )}
        {visibleItems.map(as => (
          <EnterpriseAsRow
            key={as.id}
            item={as}
            isSelected={selected?.id === as.id}
            onClick={() => setSelected(prev => prev?.id === as.id ? null : as)}
          />
        ))}
      </div>
      )}

      {/* 상세 — 테라텍 A/S 관리와 동일한 드래그 플로팅 창(행 클릭으로 열고, ✕ 또는 행 재클릭으로 닫기). */}
      {selected ? (
        <div
          ref={detailCardRef}
          className="as-detail-floating eav-floating"
          role="dialog"
          style={detailPos ? { left: detailPos.x, top: detailPos.y, zIndex: 70 } : { zIndex: 70, visibility: 'hidden' }}>
          {renderDetailPanel()}
        </div>
      ) : null}
    </div>
  );
}
