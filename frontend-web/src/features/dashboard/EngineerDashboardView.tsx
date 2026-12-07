import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  confirmProductDelivered,
  deleteAsRequest,
  fetchEngineerDashboard,
  fetchServerProduct,
  fetchSiteContacts,
  patchGroupShipDelivered,
  patchProductDeliveredBy,
  searchAsRequests,
  updateAsRequest,
  updateServerProductGroup,
} from '../../api';
import { fetchGroupDetail, searchProducts } from '../../api/productQueryApi';
import { getAuthToken } from '../../services/liveInventoryApi';
import { DeliveredByCombobox } from '../../components/DeliveredByCombobox';
import { StatusPill } from '../../components/StatusPill';
import { TickerCard } from '../../components/TickerCard';
import { DeliveryCalendar } from './DeliveryCalendar';
import { GroupDetailModal } from '../deliveries/GroupDetailModal';
import { AsDetailPanel } from '../as-management/AsDetailPanel';
import { AsListRow } from '../as-management/asListShared';
import { formatDate } from '../../utils/format';
import { canAssignDeliveryTeam } from '../../utils/permissions';
import type {
  AppUserDto,
  AsRequestDto,
  AsStatus,
  EngineerDashboardSummary,
  EngineerDeliverySchedule,
  InventoryBundle,
  ProductDto,
  ProductGroupRow,
  ProductSearchParams,
  SiteContactDto,
} from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 이번 주(월~일) 범위를 로컬 날짜키로 반환한다. 외부 라이브러리 없이(의존성 최소 원칙) 직접 계산.
 *
 * 백엔드(DashboardService.getEngineerSummary)는 주간 집계를
 *   weekStart = today.with(MONDAY), weekEnd = weekStart.plusDays(7) → shipDate >= weekStart AND shipDate < weekEnd
 * 로 정의한다(상한 배타, 즉 월~일 7일).
 *
 * 프론트 검색 API(ProductQueryRepositoryImpl)는 shipDate <= :endDate 로 endDate 가 inclusive 이므로,
 * endDate 에 "이번 주 일요일"을 넣으면 백엔드의 `< 다음주 월요일`과 정확히 같은 7일 범위가 된다.
 *
 * 주 시작=월요일: JS getDay()는 0=일~6=토 이므로, 일요일(0)은 직전 월요일이 6일 전이다.
 */
function thisWeekRange(today: Date): { startDate: string; endDate: string } {
  const dayOfWeek = today.getDay(); // 0=일 ~ 6=토
  // 월요일까지 거슬러 올라갈 일수. 일요일(0)이면 6, 그 외엔 (dayOfWeek - 1).
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const monday = new Date(today);
  monday.setDate(today.getDate() - daysSinceMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { startDate: toLocalDateKey(monday), endDate: toLocalDateKey(sunday) };
}

// 요약 카드 → 드릴다운 목록 매핑 식별자.
type DrillKey =
  | 'todayDelivery'
  | 'registeredToday'
  | 'deliveryPending'
  | 'inDelivery'
  | 'delivered'
  | 'asRequest'
  | 'bmtRecovery';

// 제품 기반 드릴다운(납품 묶음 카드 리스트)에 거는 검색 파라미터를 카드별로 만든다.
// 검색은 productQueryApi.searchProducts(ProductSearchParams) 사용 — 필드명 정확히 매칭.
function buildProductSearchParams(
  key: DrillKey,
  weekRange: { startDate: string; endDate: string },
): ProductSearchParams | null {
  const base: ProductSearchParams = { page: 0, size: 50, sort: 'shipDate,desc' };
  switch (key) {
    case 'todayDelivery':
      // 오늘 납품 카드는 납품대기+납품중 합산 — 검색 API 의 status 가 단일 값이라
      // 여기서는 만들지 않고 loadDrill 에서 두 상태를 각각 조회해 합친다.
      return null;
    case 'deliveryPending':
      // 카드 숫자(주간 집계)와 목록 총 대수를 맞추기 위해 이번 주(월~일) 납품일(deliveryScheduledDate) 범위로 필터.
      // 카드가 납품일 기준 집계이므로 목록도 납품일 범위로 맞춰야 숫자가 일치한다.
      return { ...base, status: 'DELIVERY_PENDING', deliveryStartDate: weekRange.startDate, deliveryEndDate: weekRange.endDate };
    case 'inDelivery':
      // 납품중 = 기술지원팀(deliveredBy) 지정돼 IN_DELIVERY 로 전이된 건. 이번 주 납품일 범위로 카드 숫자와 맞춤.
      return { ...base, status: 'IN_DELIVERY', deliveryStartDate: weekRange.startDate, deliveryEndDate: weekRange.endDate };
    case 'delivered':
      return { ...base, status: 'DELIVERED', deliveryStartDate: weekRange.startDate, deliveryEndDate: weekRange.endDate };
    case 'bmtRecovery':
      // BMT 회수 대상 = 납품 유형 BMT + 아직 회수 안 된(DEPLOYED) 장비
      return { ...base, deliveryType: 'BMT', bmtStatus: 'DEPLOYED', sort: 'shipDate,asc' };
    default:
      return null; // asRequest 는 제품 검색이 아니라 A/S 도메인 — 별도 처리
  }
}

const DRILL_TITLE: Record<DrillKey, string> = {
  todayDelivery: '오늘 납품 목록',
  registeredToday: '오늘 등록한 서버 목록',
  deliveryPending: '배정 대기 목록',
  inDelivery: '납품중 목록',
  delivered: '납품완료 목록',
  asRequest: '기술지원 접수 목록',
  bmtRecovery: 'BMT 회수 대상 목록',
};

export function EngineerDashboardView({
  apiBaseUrl,
  bundle,
  currentUser,
  onNotify,
  onRefresh,
  calendarOnly = false,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onNotify?: NotifyHandler;
  onRefresh?: (options?: RefreshOptions) => Promise<InventoryBundle>;
  // 라이브 배경화면(키오스크)용: 상단 '오늘의 납품·A/S 현황' 요약카드를 숨기고 달력만 렌더.
  calendarOnly?: boolean;
}) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);
  // 이번 주(월~일) 범위 — 납품대기/납품완료 카드 라벨·드릴다운 필터를 주간 집계와 맞춘다.
  const weekRange = useMemo(() => thisWeekRange(today), [today]);
  const [viewYear, setViewYear] = useState(() => today.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => today.getMonth() + 1); // 1~12
  const [summary, setSummary] = useState<EngineerDashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // 달력에서 클릭한 일정 1건 — 상세 모달. detail 은 클릭 시 fetch 한 전체 제품 정보.
  const [selected, setSelected] = useState<EngineerDeliverySchedule | null>(null);
  const [detail, setDetail] = useState<ProductDto | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  // 리스트 행에서 배송 납품 처리 진행 중인 그룹 id(버튼 disabled 용).
  const [shippingRowIds, setShippingRowIds] = useState<Set<number>>(new Set());
  // 납품처(현장) 담당자 — 전화번호 표시용. 제품 상세 로드 후 siteId 로 조회.
  const [siteContact, setSiteContact] = useState<SiteContactDto | null>(null);

  // ── 요약 카드 드릴다운 ──────────────────────────────────────────────
  // 현재 펼쳐진 카드(같은 카드 다시 클릭하면 닫힘). null 이면 닫힘.
  const [activeDrill, setActiveDrill] = useState<DrillKey | null>(null);
  // 제품 기반 드릴다운 결과(납품 묶음 행 = DeliveriesView 와 동일한 ProductGroupRow).
  const [drillRows, setDrillRows] = useState<ProductGroupRow[]>([]);
  const [drillAsRows, setDrillAsRows] = useState<AsRequestDto[]>([]);
  const [isDrillLoading, setIsDrillLoading] = useState(false);
  const [drillError, setDrillError] = useState<string | null>(null);
  // 드릴다운 카드의 "상세 보기" → GroupDetailModal 재사용(수정 기능 내장).
  const [selectedGroupRow, setSelectedGroupRow] = useState<ProductGroupRow | null>(null);
  // 캘린더 칩에서 열었을 때만 그 칩의 예정일로 상세를 스코프(분할분만). 드릴다운 카드 등 다른 진입점은 null(전체).
  const [selectedGroupScope, setSelectedGroupScope] = useState<string | null>(null);
  // A/S 드릴다운 항목 클릭 → 처리 내역(읽기 전용) 모달. A/S 관리탭 AsDetailPanel 수준의 필드를 보여준다.
  const [selectedAsDetail, setSelectedAsDetail] = useState<AsRequestDto | null>(null);
  // A/S 드릴 상태 필터(클라이언트). drillAsRows 에 전체가 로드되므로 여기서 RECEIVED/COMPLETED 로 거른다.
  // 기본값 = RECEIVED(접수/처리중) — 카드 카운트(asRequestCount=처리중)와 일치시킨다.
  const [asDrillFilter, setAsDrillFilter] = useState<'ALL' | 'RECEIVED' | 'COMPLETED'>('RECEIVED');
  // 납품완료 전환 진행 중인 그룹 id 집합 — 버튼 disabled("처리 중…") 표시용.
  const [confirmingGroupIds, setConfirmingGroupIds] = useState<Set<number>>(new Set());
  // 기술지원팀(납품 담당자, deliveredBy) 콤보박스 후보 — ENGINEER 활성 사용자 (DeliveriesView 와 동일).
  const engineerUsers = useMemo(
    () => bundle.users.filter(u => u.status !== 'INACTIVE' && u.role === 'ENGINEER'),
    [bundle.users],
  );

  // A/S 드릴 상태별 카운트(세그먼트 버튼 뱃지용) + 현재 필터로 거른 목록.
  // 전체가 drillAsRows 에 들어있으므로 추가 네트워크 호출 없이 클라이언트에서 분기한다.
  const asDrillCounts = useMemo(() => {
    const received = drillAsRows.filter(as => as.status === 'RECEIVED').length;
    const completed = drillAsRows.filter(as => as.status === 'COMPLETED').length;
    return { all: drillAsRows.length, received, completed };
  }, [drillAsRows]);
  const filteredAsRows = useMemo(() => {
    if (asDrillFilter === 'ALL') return drillAsRows;
    return drillAsRows.filter(as => as.status === asDrillFilter);
  }, [drillAsRows, asDrillFilter]);

  // silent=true 면 로딩 표시/에러 토스트 없이 데이터만 교체한다(배경화면 자동 폴링용 — 깜빡임 방지).
  const reloadSummary = useCallback((silent = false) => {
    let isCancelled = false;
    if (!silent) setIsLoading(true);
    fetchEngineerDashboard(apiBaseUrl, viewYear, viewMonth)
      .then(result => {
        if (!isCancelled) setSummary(result);
      })
      .catch(error => {
        if (!isCancelled && !silent) {
          setSummary(null);
          onNotify?.(
            error instanceof Error
              ? `엔지니어 대시보드를 불러오지 못했습니다: ${error.message}`
              : '엔지니어 대시보드를 불러오지 못했습니다.',
            'error',
          );
        }
      })
      .finally(() => {
        if (!isCancelled && !silent) setIsLoading(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [apiBaseUrl, viewYear, viewMonth, onNotify]);

  useEffect(() => reloadSummary(), [reloadSummary]);

  // 실시간 갱신(초인종 방식): 서버가 refresh 이벤트(또는 아무 메시지)를 보내면 조용히 데이터만 다시 fetch.
  // 대시보드 납품일정 뷰 + 캘린더 전용(키오스크) 두 화면이 이 컴포넌트를 공유하므로 calendarOnly 무관하게 항상 구독.
  // EventSource 는 헤더를 못 붙여 토큰을 쿼리파라미터로 넘긴다. 20초 하트비트(:ping 코멘트)는 EventSource 가 자동 무시.
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return; // 로그인 전에는 구독하지 않음
    const es = new EventSource(
      `${apiBaseUrl}/api/dashboard/stream?token=${encodeURIComponent(token)}`,
    );
    const onSignal = () => reloadSummary(true);
    es.onmessage = onSignal; // 기본 message 이벤트
    es.addEventListener('refresh', onSignal); // named event 로 보내도 대응(둘 다 걸어 안전)
    return () => es.close();
  }, [apiBaseUrl, reloadSummary]); // month/year 바뀌면 최신 reloadSummary 클로저로 재구독

  // 폴백(안전망): SSE 가 끊기거나 EventSource 미지원일 때를 대비한 저빈도 2분 폴링. 두 화면 모두 적용(calendarOnly 게이트 제거).
  useEffect(() => {
    const timer = window.setInterval(() => reloadSummary(true), 2 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [reloadSummary]);

  // 활성 드릴다운 키가 바뀔 때마다 해당 목록을 로드.
  const loadDrill = useCallback(
    (key: DrillKey) => {
      setIsDrillLoading(true);
      setDrillError(null);
      setDrillRows([]);
      setDrillAsRows([]);
      if (key === 'asRequest') {
        // A/S 카드를 열 때마다 기본 필터(처리중)로 초기화 — 카드 카운트(처리중)와 첫 화면을 맞춘다.
        setAsDrillFilter('RECEIVED');
        // A/S 도메인 — 전체 접수를 빈 검색어로 조회하고, 상태 필터는 클라이언트에서 처리.
        searchAsRequests(apiBaseUrl, '')
          .then(list => setDrillAsRows(list))
          .catch(err =>
            setDrillError(err instanceof Error ? err.message : '기술지원 목록을 불러오지 못했습니다.'),
          )
          .finally(() => setIsDrillLoading(false));
        return;
      }
      if (key === 'todayDelivery') {
        // 카드 집계(납품대기+납품중)와 목록을 맞추기 위해 두 상태를 각각 조회해 합친다
        // — 검색 API 의 status 필터가 단일 값만 받기 때문.
        const todayBase: ProductSearchParams = {
          page: 0,
          size: 50,
          sort: 'shipDate,desc',
          // 오늘 카드도 납품일(deliveryScheduledDate) 기준 집계이므로 목록도 납품일로 필터.
          deliveryStartDate: todayKey,
          deliveryEndDate: todayKey,
        };
        Promise.all([
          searchProducts(apiBaseUrl, { ...todayBase, status: 'DELIVERY_PENDING' }),
          searchProducts(apiBaseUrl, { ...todayBase, status: 'IN_DELIVERY' }),
        ])
          .then(([pending, inDelivery]) =>
            setDrillRows([...(pending.content ?? []), ...(inDelivery.content ?? [])]),
          )
          .catch(err =>
            setDrillError(err instanceof Error ? err.message : '목록을 불러오지 못했습니다.'),
          )
          .finally(() => setIsDrillLoading(false));
        return;
      }
      if (key === 'registeredToday') {
        // 오늘 등록한(=createdAt 이 오늘) 제품 묶음. 카드 숫자(registeredTodayCount)와 맞추기 위해
        // 등록일(createdAt) 범위를 오늘 하루로 필터(endDate inclusive — 백엔드가 +1일 미만으로 처리).
        searchProducts(apiBaseUrl, {
          page: 0,
          size: 50,
          sort: 'shipDate,desc',
          registeredStartDate: todayKey,
          registeredEndDate: todayKey,
        })
          .then(result => setDrillRows(result.content ?? []))
          .catch(err =>
            setDrillError(err instanceof Error ? err.message : '목록을 불러오지 못했습니다.'),
          )
          .finally(() => setIsDrillLoading(false));
        return;
      }
      const params = buildProductSearchParams(key, weekRange);
      if (!params) {
        setIsDrillLoading(false);
        return;
      }
      searchProducts(apiBaseUrl, params)
        .then(result => setDrillRows(result.content ?? []))
        .catch(err =>
          setDrillError(err instanceof Error ? err.message : '목록을 불러오지 못했습니다.'),
        )
        .finally(() => setIsDrillLoading(false));
    },
    [apiBaseUrl, todayKey, weekRange],
  );

  // 같은 카드 다시 클릭 = 닫힘(토글). 다른 카드 클릭 = 그 카드로 전환 후 로드.
  const handleCardClick = useCallback(
    (key: DrillKey) => {
      setActiveDrill(prev => {
        if (prev === key) return null;
        return key;
      });
    },
    [],
  );

  useEffect(() => {
    if (activeDrill) loadDrill(activeDrill);
  }, [activeDrill, loadDrill]);

  // GroupDetailModal 에서 수정/저장 후 목록 + 요약 카운트 즉시 갱신.
  const refreshAfterEdit = useCallback(() => {
    reloadSummary();
    if (activeDrill) loadDrill(activeDrill);
  }, [reloadSummary, activeDrill, loadDrill]);

  // ── A/S 상세(AsDetailPanel) 연동 ──────────────────────────────────
  // 대시보드 A/S 드릴다운에서 연 상세 모달도 A/S 관리탭과 동일하게 보고서 열람 + 수정이 되도록
  // AsManagementView 와 같은 핸들러를 둔다. 수정/상태변경/삭제 후 드릴 목록(drillAsRows)·요약 동기화.
  const handleAsStatusChange = async (target: AsRequestDto, nextStatus: AsStatus) => {
    try {
      const updated = await updateAsRequest(apiBaseUrl, target.id, { status: nextStatus });
      setSelectedAsDetail(updated);
      setDrillAsRows(prev => prev.map(r => (r.id === updated.id ? updated : r)));
      onNotify?.('상태 변경 완료', 'success');
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : '상태 변경 실패', 'error');
    }
  };

  const handleAsDelete = async (id: number) => {
    if (!window.confirm('이 기술지원 내역을 삭제하시겠습니까?')) return;
    try {
      await deleteAsRequest(apiBaseUrl, id);
      setDrillAsRows(prev => prev.filter(r => r.id !== id));
      setSelectedAsDetail(null);
      reloadSummary(); // A/S 접수 카운트 감소 반영
      onNotify?.('삭제 완료', 'success');
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : '삭제 실패', 'error');
    }
  };

  const handleAsPatched = (updated: AsRequestDto) => {
    setSelectedAsDetail(updated);
    setDrillAsRows(prev => prev.map(r => (r.id === updated.id ? updated : r)));
  };

  // 납품대기 그룹을 대시보드에서 바로 "납품완료"로 전환.
  // 백엔드에 그룹 단위 confirm API 가 없어 DeliveriesView 의 그룹 취소 흐름과 동일하게
  // fetchGroupDetail 로 라벨(=productId) 목록을 받아 각 productId 에 confirmProductDelivered 를 병렬 호출.
  const handleConfirmDelivered = useCallback(
    async (row: ProductGroupRow) => {
      if (row.customerId == null) {
        onNotify?.('고객사 정보가 없는 그룹은 납품완료로 전환할 수 없습니다.', 'error');
        return;
      }
      const ok = window.confirm(
        `${row.customerName} · ${row.productName} ${row.totalQty.toLocaleString()}대를 납품완료로 전환할까요?`,
      );
      if (!ok) return;

      setConfirmingGroupIds(prev => {
        const next = new Set(prev);
        next.add(row.groupId);
        return next;
      });
      try {
        const detail = await fetchGroupDetail(
          apiBaseUrl,
          row.customerId,
          row.shipDate ?? '',
          row.productName,
          row.siteId ?? null,
        );
        const results = await Promise.allSettled(
          detail.labels.map(label => confirmProductDelivered(apiBaseUrl, label.productId)),
        );
        let success = 0;
        const failed: string[] = [];
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') {
            success += 1;
          } else {
            const code = detail.labels[index].productCode ?? `#${detail.labels[index].productId}`;
            failed.push(code);
            // eslint-disable-next-line no-console
            console.error(`'${code}' 납품완료 전환 실패`, result.reason);
          }
        });
        if (failed.length === 0) {
          onNotify?.(`시스템 ${success}대 모두 납품완료로 전환되었습니다.`, 'success');
        } else {
          onNotify?.(
            `납품완료 ${success}대 / 실패 ${failed.length}대 — ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ' 외' : ''}`,
            'error',
          );
        }
        refreshAfterEdit();
      } catch (err) {
        onNotify?.(
          err instanceof Error
            ? `납품완료 전환 실패: ${err.message}`
            : '납품완료 전환 중 오류가 발생했습니다.',
          'error',
        );
      } finally {
        setConfirmingGroupIds(prev => {
          const next = new Set(prev);
          next.delete(row.groupId);
          return next;
        });
      }
    },
    [apiBaseUrl, onNotify, refreshAfterEdit],
  );

  // 일정 클릭 → 상세 모달 열기 + 전체 제품 정보 비동기 로드(실패해도 일정 정보로 표시).
  // 달력 칩 클릭 → 납품이력 상세(GroupDetailModal)를 그대로 띄운다.
  // 달력 항목엔 그룹 식별 키(customerId/생산일/siteId)가 없어, 제품을 먼저 조회해 ProductGroupRow 를 구성한다.
  // (수정은 GroupDetailModal 안에서 납품이력과 동일하게 처리됨)
  const openGroupDetailFromCalendar = async (item: EngineerDeliverySchedule) => {
    try {
      const product = await fetchServerProduct(apiBaseUrl, item.productId);
      const row: ProductGroupRow = {
        groupId: product.id,
        productName: product.productName,
        customerId: product.customerId ?? null,
        customerName: product.customerName ?? item.customerName ?? '',
        siteId: product.siteId ?? null,
        siteName: product.siteName ?? item.siteName ?? null,
        shipDate: product.shipDate ?? null, // 생산일 — 그룹 식별 키
        deliveryScheduledDate: product.deliveryScheduledDate ?? item.deliveryDate ?? null,
        totalQty: product.productQty ?? 1,
        productCount: 1,
        labelStart: product.productCode ?? null,
        labelEnd: product.productCode ?? null,
        status: product.status ?? item.status,
        isFinishedUnit: product.isFinishedUnit ?? null,
        deliveredById: product.deliveredById ?? null,
        deliveredByName: product.deliveredByName ?? null,
        deliveryType: product.deliveryType ?? null,
        bmtStatus: product.bmtStatus ?? null,
        // 달력 schedule item 의 추가 담당자 명단(그룹 단위 균일). 상세 모달 재조회 전 카드 표기용.
        additionalAssignees: item.additionalAssignees ?? [],
      };
      setSelectedGroupScope(item.deliveryDate ?? null); // 이 칩의 예정일로 스코프
      setSelectedGroupRow(row);
    } catch (error) {
      onNotify?.(
        error instanceof Error ? error.message : '상세 정보를 불러오지 못했습니다.',
        'error',
      );
    }
  };

  const openDetail = (item: EngineerDeliverySchedule) => {
    setSelected(item);
    setDetail(null);
    setSiteContact(null);
    setIsDetailLoading(true);
    fetchServerProduct(apiBaseUrl, item.productId)
      .then(product => {
        setDetail(product);
        // 담당자 선택칸을 현재 담당자로 미리 채움(미지정이면 빈 선택) — 변경 가능하게.
        setModalAssigneeId(product.deliveryAssigneeId ?? null);
        if (product.siteId != null) {
          fetchSiteContacts(apiBaseUrl, product.siteId)
            .then(contacts => {
              const primary = contacts.find(c => c.isPrimary === 'Y') ?? contacts[0] ?? null;
              setSiteContact(primary);
            })
            .catch(() => setSiteContact(null));
        }
      })
      .catch(() => setDetail(null))
      .finally(() => setIsDetailLoading(false));
  };

  const closeDetail = () => {
    setSelected(null);
    setDetail(null);
    setSiteContact(null);
    setModalAssigneeId(null);
    setIsEditingDetail(false);
  };

  // ── 달력 상세 모달에서의 단계 액션 ─────────────────────────────────
  // 납품대기 건: 담당자 미지정이면 지정 가능 + "✓ 납품완료" 체크로 DELIVERED 전환.
  const [modalAssigneeId, setModalAssigneeId] = useState<number | null>(null);
  const [isModalActing, setIsModalActing] = useState(false);

  // ── 달력 상세 모달에서의 간단 수정(납품일·영업담당) ──────────────────
  // 핵심: 수정은 "묶음(계약) 전체"에 적용한다. 시리얼(productCode)은 절대 건드리지 않고
  // 같은 그룹의 모든 SN 행에 동일한 납품일/영업담당을 한 트랜잭션으로 반영(updateGroup) →
  // 드래그앤드랍처럼 SN 이 흩어지는 일이 없다. (달력 기준이 납품일이므로 수정 대상도 납품일.)
  const [isEditingDetail, setIsEditingDetail] = useState(false);
  const [editDeliveryDate, setEditDeliveryDate] = useState('');
  const [editSalesOwnerId, setEditSalesOwnerId] = useState<number | null>(null);
  const [isSavingDetail, setIsSavingDetail] = useState(false);
  // 영업담당 후보 — 비활성 제외 전체 사용자(영업담당은 역할 제한 없이 지정 가능).
  const salesUsers = useMemo(
    () => bundle.users.filter(u => u.status !== 'INACTIVE'),
    [bundle.users],
  );

  const startEditDetail = () => {
    // 달력 칩/모달의 deliveryDate 는 이제 납품일(deliveryScheduledDate)을 담는다.
    setEditDeliveryDate(detail?.deliveryScheduledDate ?? selected?.deliveryDate ?? '');
    setEditSalesOwnerId(detail?.salesOwnerUserId ?? null);
    setIsEditingDetail(true);
  };
  const cancelEditDetail = () => setIsEditingDetail(false);

  const handleSaveDetailEdit = async () => {
    if (!detail && !selected) return;
    if (!editDeliveryDate) {
      onNotify?.('납품일을 선택하세요.', 'error');
      return;
    }
    const customerId = detail?.customerId ?? null;
    const productName = detail?.productName ?? selected?.productName ?? '';
    // 그룹 조회 키는 생산일(shipDate) 기준 — fetchGroupDetail 이 customer/shipDate/productName 으로 묶음을 찾는다.
    const shipDateForGroup = detail?.shipDate ?? '';
    const siteId = detail?.siteId ?? null;
    if (customerId == null) {
      onNotify?.('고객사 정보가 없는 건은 여기서 수정할 수 없습니다.', 'error');
      return;
    }
    setIsSavingDetail(true);
    try {
      // 같은 묶음의 모든 SN(productId) 을 받아 한 번에 갱신 — 일부만 바뀌어 그룹이 쪼개지는 것 방지.
      const group = await fetchGroupDetail(apiBaseUrl, customerId, shipDateForGroup, productName, siteId);
      await updateServerProductGroup(apiBaseUrl, {
        productIds: group.labels.map(l => l.productId),
        // siteId 만 보내 사이트 유실(빈 site 로 덮임)을 막는다. customerId 는 보내지 않는다 —
        // 사이트가 실사용 고객사(endUser)에 속하면 직거래 고객사 id 와 안 맞아 "사이트가 고객사에
        // 속해있지 않습니다" 오류가 나기 때문. customerId 없이 보내면 백엔드가 소속 검사를 건너뛰고
        // 같은 사이트를 그대로 유지한다.
        siteId,
        // 생산일(shipDate)은 건드리지 않고 납품일(deliveryScheduledDate)만 이동.
        deliveryScheduledDate: editDeliveryDate,
        salesOwnerUserId: editSalesOwnerId ?? undefined,
        replaceParts: false,
      });
      onNotify?.('수정했습니다. 같은 묶음의 모든 건에 반영됐어요.', 'success');
      setIsEditingDetail(false);
      // 상세 모달 + 달력/요약/드릴다운 동시 갱신.
      const refreshed = await fetchServerProduct(apiBaseUrl, selected?.productId ?? detail!.id);
      setDetail(refreshed);
      refreshAfterEdit();
    } catch (error) {
      onNotify?.(
        error instanceof Error ? error.message : '수정 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsSavingDetail(false);
    }
  };

  // 납품대기에서 기술지원팀(담당자) 지정 → 백엔드가 자동으로 '납품중'으로 전환.
  const handleModalAssign = async () => {
    if (!selected) return;
    if (modalAssigneeId == null) {
      onNotify?.('기술지원팀(담당자)을 선택하세요.', 'error');
      return;
    }
    setIsModalActing(true);
    try {
      const updated = await patchProductDeliveredBy(apiBaseUrl, selected.productId, modalAssigneeId);
      setDetail(updated);
      onNotify?.('기술지원팀을 지정했습니다. 납품중으로 전환됩니다.', 'success');
      refreshAfterEdit(); // 달력 칩·요약 카운트 + 열려 있는 드릴다운 목록까지 갱신(숫자 불일치 방지)
    } catch (error) {
      onNotify?.(
        error instanceof Error ? error.message : '담당자 지정 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsModalActing(false);
    }
  };

  const handleModalConfirmDelivered = async () => {
    if (!selected) return;
    setIsModalActing(true);
    try {
      const updated = await confirmProductDelivered(apiBaseUrl, selected.productId);
      setDetail(updated);
      onNotify?.('납품완료로 처리되었습니다.', 'success');
      refreshAfterEdit(); // 요약 카운트 + 열려 있는 드릴다운 목록까지 갱신(숫자 불일치 방지)
    } catch (error) {
      onNotify?.(
        error instanceof Error ? error.message : '납품완료 처리 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsModalActing(false);
    }
  };

  // 위탁 배송(탁송) — 기술지원 지정 대신 업체 직접 발송으로 그룹 전체를 바로 납품완료 전이.
  const handleModalShip = async () => {
    if (!detail && !selected) return;
    const customerId = detail?.customerId ?? null;
    const productName = detail?.productName ?? selected?.productName ?? '';
    const shipDate = detail?.shipDate ?? '';
    const siteId = detail?.siteId ?? null;
    if (customerId == null || !productName) {
      onNotify?.('고객사·제품 정보가 없는 건은 배송 납품 처리할 수 없습니다.', 'error');
      return;
    }
    if (!window.confirm('이 건을 배송 납품으로 바로 납품완료 처리할까요? 기술지원 지정 없이 발송 처리됩니다.')) {
      return;
    }
    setIsModalActing(true);
    try {
      await patchGroupShipDelivered(apiBaseUrl, { customerId, shipDate, productName, siteId });
      onNotify?.('배송 납품으로 납품완료 처리했습니다.', 'success');
      setSelected(null);
      setDetail(null);
      refreshAfterEdit();
    } catch (error) {
      onNotify?.(
        error instanceof Error ? error.message : '배송 납품 처리 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsModalActing(false);
    }
  };

  // 리스트 행에서 바로 배송 납품(탁송) 처리 — 납품 이력 목록과 동일 동작.
  const handleRowShip = async (row: ProductGroupRow) => {
    if (row.customerId == null || !row.productName) {
      onNotify?.('고객사·제품 정보가 없는 건은 배송 납품 처리할 수 없습니다.', 'error');
      return;
    }
    if (!window.confirm('이 건을 배송 납품으로 바로 납품완료 처리할까요? 기술지원 지정 없이 발송 처리됩니다.')) {
      return;
    }
    setShippingRowIds(prev => new Set(prev).add(row.groupId));
    try {
      await patchGroupShipDelivered(apiBaseUrl, {
        customerId: row.customerId,
        shipDate: row.shipDate ?? '',
        productName: row.productName,
        siteId: row.siteId ?? null,
      });
      onNotify?.('배송 납품으로 납품완료 처리했습니다.', 'success');
      refreshAfterEdit();
    } catch (error) {
      onNotify?.(
        error instanceof Error ? error.message : '배송 납품 처리 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setShippingRowIds(prev => {
        const next = new Set(prev);
        next.delete(row.groupId);
        return next;
      });
    }
  };

  // 요약 카드 정의. 납품 단계 카드는 큰 숫자=계약건수(묶음), 아래 작게=총대수.
  const groupValue = (groupCount?: number) => `${(groupCount ?? 0).toLocaleString()}건`;
  const unitsSub = (unitCount?: number) => `총 ${(unitCount ?? 0).toLocaleString()}대`;

  const summaryCards: Array<{
    key: DrillKey;
    label: string;
    value: string;
    subValue: string;
    tone: 'light' | 'dark';
  }> = [
    {
      key: 'todayDelivery',
      label: '오늘 납품',
      value: groupValue(summary?.todayDeliveryGroupCount),
      subValue: unitsSub(summary?.todayDeliveryCount),
      tone: 'light',
    },
    {
      key: 'registeredToday',
      label: '오늘 등록한 서버',
      value: `${(summary?.registeredTodayCount ?? 0).toLocaleString()}대`,
      subValue: '오늘 신규 등록',
      tone: 'light',
    },
    {
      key: 'deliveryPending',
      label: '이번 주 배정 대기',
      value: groupValue(summary?.deliveryPendingGroupCount),
      subValue: unitsSub(summary?.deliveryPendingCount),
      tone: 'dark',
    },
    {
      key: 'inDelivery',
      label: '이번 주 납품중',
      value: groupValue(summary?.inDeliveryGroupCount),
      subValue: unitsSub(summary?.inDeliveryCount),
      tone: 'dark',
    },
    {
      key: 'delivered',
      label: '이번 주 납품완료',
      value: groupValue(summary?.deliveredGroupCount),
      subValue: unitsSub(summary?.deliveredCount),
      tone: 'dark',
    },
    {
      key: 'asRequest',
      label: '기술지원 접수',
      // asRequestCount 는 백엔드에서 "처리중(미완료=RECEIVED)" 건수로 의미가 변경됨(완료 제외).
      value: `${(summary?.asRequestCount ?? 0).toLocaleString()}건`,
      subValue: '처리중 기술지원 건수',
      tone: 'dark',
    },
    {
      key: 'bmtRecovery',
      label: 'BMT 회수 대상',
      value: `${(summary?.bmtPendingRecoveryCount ?? 0).toLocaleString()}대`,
      subValue: '회수해야 하는 BMT 장비',
      tone: 'dark',
    },
  ];

  return (
    <>
      {calendarOnly ? null : (
      <section className="hero-panel dashboard-hero">
        <div className="hero-heading">
          <div className="section-label">Engineer</div>
          <h2>{currentUser?.userName ? `${currentUser.userName}님, ` : ''}오늘의 납품·기술지원 현황</h2>
        </div>

        <div className="ticker-grid is-seven">
          {summaryCards.map(card => (
            <button
              type="button"
              key={card.key}
              className={`engineer-summary-card${activeDrill === card.key ? ' is-active' : ''}`}
              aria-pressed={activeDrill === card.key}
              onClick={() => handleCardClick(card.key)}>
              <TickerCard
                label={card.label}
                value={card.value}
                tone={card.tone}
                subValue={card.subValue}
              />
            </button>
          ))}
        </div>
      </section>
      )}

      {activeDrill ? (
        <section className="panel engineer-drill-panel">
          <div className="panel-heading">
            <div>
              <span className="delivery-kicker">요약 상세</span>
              <h3>{DRILL_TITLE[activeDrill]}</h3>
              <span className="search-condition-text">
                {activeDrill === 'asRequest'
                  ? `${filteredAsRows.length.toLocaleString()}건`
                  : /* 요약 카드와 동일하게 "묶음(계약건수) · 총대수" 둘 다 표기 —
                       카드 숫자와 목록이 1:1 로 맞는지 바로 확인할 수 있게 */
                    `${drillRows.length.toLocaleString()}묶음 · 총 ${drillRows
                      .reduce((sum, row) => sum + (row.totalQty ?? 0), 0)
                      .toLocaleString()}대`}
              </span>
            </div>
            <button className="light-button" type="button" onClick={() => setActiveDrill(null)}>
              ✕ 닫기
            </button>
          </div>

          {isDrillLoading ? (
            <div className="part-search-empty">불러오는 중...</div>
          ) : drillError ? (
            <div className="part-search-empty">{drillError}</div>
          ) : activeDrill === 'asRequest' ? (
            drillAsRows.length === 0 ? (
              <div className="part-search-empty">기술지원 접수 내역이 없습니다.</div>
            ) : (
              <>
                {/* 상태 세그먼트 필터 — A/S 관리탭과 동일한 .as-status-filter 패턴 재사용.
                    기본값 진행중로 카드 카운트(asRequestCount=처리중)와 일치시킨다. */}
                <div className="as-status-filter as-drill-filter" role="group" aria-label="기술지원 상태 필터">
                  {([
                    { value: 'RECEIVED', label: '진행중', count: asDrillCounts.received },
                    { value: 'COMPLETED', label: '완료', count: asDrillCounts.completed },
                    { value: 'ALL', label: '전체', count: asDrillCounts.all },
                  ] as const).map(seg => (
                    <button
                      key={seg.value}
                      type="button"
                      className={`as-status-filter-button as-drill-seg--${seg.value.toLowerCase()} ${asDrillFilter === seg.value ? 'is-active' : ''}`}
                      aria-pressed={asDrillFilter === seg.value}
                      onClick={() => setAsDrillFilter(seg.value)}>
                      <span>{seg.label}</span>
                      <strong>{seg.count.toLocaleString()}</strong>
                    </button>
                  ))}
                </div>
                {filteredAsRows.length === 0 ? (
                  <div className="part-search-empty">해당 상태의 기술지원 내역이 없습니다.</div>
                ) : (
                  <div className="as-list-panel as-drill-list">
                    {filteredAsRows.map(as => (
                      <AsListRow
                        key={as.id}
                        as={as}
                        isSelected={selectedAsDetail?.id === as.id}
                        onClick={() => setSelectedAsDetail(as)}
                      />
                    ))}
                  </div>
                )}
              </>
            )
          ) : drillRows.length === 0 ? (
            <div className="part-search-empty">해당 조건의 납품 묶음이 없습니다.</div>
          ) : (
            <div className="delivery-card-list">
              {drillRows.map(row => (
                <div
                  className={`delivery-history-card ${selectedGroupRow?.groupId === row.groupId ? 'is-active' : ''}`}
                  key={row.groupId}
                  onClick={() => { setSelectedGroupScope(null); setSelectedGroupRow(row); }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedGroupScope(null);
                      setSelectedGroupRow(row);
                    }
                  }}
                  role="button"
                  tabIndex={0}>
                  <span className="delivery-history-top">
                    <span>
                      {row.deliveryType === 'BMT' && (
                        <span
                          className={`delivery-bmt-badge ${row.bmtStatus === 'RECOVERED' ? 'is-recovered' : ''}`}
                          title={
                            row.bmtStatus === 'RECOVERED'
                              ? `BMT · 회수완료 (${row.bmtRecoveredDate ?? '-'})`
                              : 'BMT · 회수 대상 (납품중)'
                          }>
                          {row.bmtStatus === 'RECOVERED'
                            ? `BMT · 회수 ${row.bmtRecoveredDate ?? ''}`
                            : 'BMT'}
                        </span>
                      )}
                      <strong>{row.customerName}</strong>
                      <small>{row.siteName || '납품지역 미지정'}</small>
                    </span>
                    {/* 단계별 색 구분 — 납품이력과 동일한 StatusPill 사용 */}
                    <StatusPill value={row.status ?? ''} />
                  </span>
                  <span className="delivery-history-main">
                    <b>{row.productName}</b>
                    <small>제품 {row.productCount.toLocaleString()}건 · 납품 {row.totalQty.toLocaleString()}대</small>
                  </span>
                  <span className="delivery-history-meta">
                    <small>생산일 <b>{row.shipDate ?? '~'}</b></small>
                    <small>납품일 <b>{row.deliveryScheduledDate ?? '~'}</b></small>
                    <span className="delivery-card-sn-range">
                      <small>
                        SN: <b>{row.labelStart ?? '~'}</b> ~ <b>{row.labelEnd ?? row.labelStart ?? '~'}</b>
                      </small>
                    </span>
                    <small className="delivery-card-action">상세 보기</small>
                    {/* 기술지원팀(누가 납품 나가는지) 지정 — 납품 관리 화면과 동일 콤보박스.
                        카드 클릭(상세 모달 열림)으로 버블되지 않게 차단. */}
                    <span
                      className="delivery-card-delivered-by"
                      onClick={e => e.stopPropagation()}
                      onKeyDown={e => e.stopPropagation()}>
                      {row.status === 'DELIVERED' && row.deliveredById == null ? (
                        <strong className="inline-assign-ship">배송 납품</strong>
                      ) : (
                        <DeliveredByCombobox
                          apiBaseUrl={apiBaseUrl}
                          productId={row.groupId}
                          value={row.deliveredById ?? null}
                          valueName={row.deliveredByName ?? null}
                          engineerUsers={engineerUsers}
                          currentUserId={currentUser?.id ?? null}
                          currentUser={currentUser}
                          groupKey={{
                            customerId: row.customerId,
                            shipDate: row.shipDate,
                            productName: row.productName,
                            siteId: row.siteId,
                          }}
                          onChange={() => refreshAfterEdit()}
                          onNotify={onNotify}
                        />
                      )}
                      {/* 납품 이력 목록과 동일 — 미배정 건은 '기술지원팀 지정' 옆에 '배송 납품'(탁송) pill. */}
                      {['PENDING', 'COMPLETED', 'DELIVERY_PENDING'].includes(row.status ?? '')
                        && canAssignDeliveryTeam(currentUser)
                        && row.deliveredById == null ? (
                        <button
                          type="button"
                          className="ghost-button is-small inline-assign-ship-btn"
                          style={{ marginLeft: '6px' }}
                          disabled={shippingRowIds.has(row.groupId)}
                          onClick={() => void handleRowShip(row)}>
                          {shippingRowIds.has(row.groupId) ? '처리 중…' : '배송 납품'}
                        </button>
                      ) : null}
                    </span>
                    {/* 납품중 그룹만 → "납품완료" 체크로 단계 전환. (납품대기 행은 위 기술지원팀
                        콤보박스로 담당자를 지정하면 자동으로 납품중이 된다.)
                        카드 클릭(상세 모달)으로 버블되지 않게 차단. */}
                    {row.status === 'IN_DELIVERY' ? (
                      <span
                        className="engineer-confirm-delivered-wrap"
                        onClick={e => e.stopPropagation()}
                        onKeyDown={e => e.stopPropagation()}>
                        {/* 색 없는 체크박스 — 체크하면 납품완료 전환.
                            지정된 담당자(기술지원팀) 본인 또는 ADMIN 만 체크 가능(백엔드도 동일 가드). */}
                        <label
                          className={`engineer-confirm-check${
                            currentUser?.role === 'ADMIN' ||
                            (row.deliveredById != null && currentUser?.id === row.deliveredById)
                              ? ''
                              : ' is-disabled'
                          }`}>
                          <input
                            type="checkbox"
                            checked={false}
                            disabled={
                              confirmingGroupIds.has(row.groupId) ||
                              !(
                                currentUser?.role === 'ADMIN' ||
                                (row.deliveredById != null && currentUser?.id === row.deliveredById)
                              )
                            }
                            onChange={() => void handleConfirmDelivered(row)}
                          />
                          {confirmingGroupIds.has(row.groupId) ? '처리 중…' : '납품완료'}
                        </label>
                        <small className="engineer-confirm-note">지정된 담당자만 체크할 수 있어요</small>
                      </span>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <DeliveryCalendar
        apiBaseUrl={apiBaseUrl}
        monthlySchedule={summary?.monthlySchedule ?? []}
        isLoading={isLoading}
        calendarOnly={calendarOnly}
        currentUser={currentUser}
        viewYear={viewYear}
        viewMonth={viewMonth}
        setViewYear={setViewYear}
        setViewMonth={setViewMonth}
        onNotify={onNotify}
        onOpenDetail={openGroupDetailFromCalendar}
        refreshAfterEdit={refreshAfterEdit}
      />

      {selected ? (
        <div
          className="engineer-detail-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={closeDetail}>
          <div className="engineer-detail-card" onClick={event => event.stopPropagation()}>
            <header className="engineer-detail-head">
              <div className="engineer-detail-title">
                <StatusPill value={(detail?.status ?? selected.status) as string} />
                <h3>{detail?.productName ?? selected.productName}</h3>
                <span className="engineer-detail-code">
                  {detail?.productCode ?? selected.productCode}
                </span>
              </div>
              <div className="engineer-detail-head-actions">
                {!isDetailLoading && !isEditingDetail ? (
                  <button
                    className="ghost-button is-small"
                    onClick={startEditDetail}
                    type="button">
                    ✎ 수정
                  </button>
                ) : null}
                <button className="engineer-detail-close" onClick={closeDetail} type="button" aria-label="닫기">
                  ✕
                </button>
              </div>
            </header>

            <div className="engineer-detail-body">
              {isDetailLoading ? (
                <p className="panel-copy">상세 정보를 불러오는 중…</p>
              ) : (
                <>
                  <dl className="engineer-detail-grid">
                    <div>
                      <dt>생산일</dt>
                      <dd>{formatDate(detail?.shipDate) || '—'}</dd>
                    </div>
                    <div>
                      {/* 등록일 — 제품 최초 등록 시점(createdAt, 자동 기록). 날짜만 표시. */}
                      <dt>등록일</dt>
                      <dd>{formatDate(detail?.createdAt) || '—'}</dd>
                    </div>
                    <div>
                      <dt>납품일</dt>
                      <dd>
                        {isEditingDetail ? (
                          <input
                            type="date" max="9999-12-31"
                            className="text-input is-small"
                            value={editDeliveryDate}
                            onChange={e => setEditDeliveryDate(e.target.value)}
                          />
                        ) : (
                          formatDate(detail?.deliveryScheduledDate ?? selected.deliveryDate) || '—'
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>납품 담당자</dt>
                      <dd>{detail?.deliveryAssigneeName ?? selected.assigneeName ?? '미지정'}</dd>
                    </div>
                    <div>
                      <dt>영업담당</dt>
                      <dd>
                        {isEditingDetail ? (
                          <select
                            className="select-input is-small"
                            value={editSalesOwnerId ?? ''}
                            onChange={e =>
                              setEditSalesOwnerId(e.target.value ? Number(e.target.value) : null)
                            }>
                            <option value="">미지정</option>
                            {salesUsers.map(u => (
                              <option key={u.id} value={u.id ?? ''}>
                                {u.userName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          detail?.salesOwnerName ?? '—'
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>고객사</dt>
                      <dd>{detail?.customerName ?? selected.customerName ?? '—'}</dd>
                    </div>
                    <div className="engineer-detail-wide">
                      <dt>위치 (납품처)</dt>
                      <dd>
                        {detail?.siteName ?? selected.siteName ?? '—'}
                        {detail?.siteRegion ? ` · ${detail.siteRegion}` : ''}
                      </dd>
                    </div>
                    <div className="engineer-detail-wide">
                      <dt>현장 담당자 · 전화</dt>
                      <dd>
                        {siteContact
                          ? `${siteContact.contactName}${siteContact.position ? ` (${siteContact.position})` : ''} · ${siteContact.phoneNumber}`
                          : '—'}
                      </dd>
                    </div>
                  </dl>

                  {isEditingDetail ? (
                    <div className="engineer-detail-edit-bar">
                      <small className="engineer-detail-edit-note">
                        같은 묶음(계약)의 모든 SN 에 함께 적용돼요 — 시리얼 번호는 바뀌지 않아요.
                      </small>
                      <div className="engineer-detail-edit-buttons">
                        <button
                          className="ghost-button"
                          onClick={cancelEditDetail}
                          disabled={isSavingDetail}
                          type="button">
                          취소
                        </button>
                        <button
                          className="primary-button"
                          onClick={() => void handleSaveDetailEdit()}
                          disabled={isSavingDetail}
                          type="button">
                          {isSavingDetail ? '저장 중…' : '저장'}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* 단계 액션:
                      · 납품대기 → 기술지원팀(담당자) 지정 = 지정 즉시 백엔드가 '납품중'으로 전환.
                      · 납품중   → 담당자 변경 + "✓ 납품완료" 체크(지정 담당자 본인/ADMIN만)로 최종 전환. */}
                  {(() => {
                    if (isEditingDetail) return null; // 편집 중엔 단계 액션 숨김(혼란 방지)
                    const stage = detail?.status ?? selected.status;
                    if (stage !== 'DELIVERY_PENDING' && stage !== 'IN_DELIVERY') return null;
                    const currentAssignee =
                      detail?.deliveredById ?? detail?.deliveryAssigneeId ?? selected.assigneeId ?? null;
                    const canConfirm =
                      currentUser?.role === 'ADMIN' ||
                      (currentUser?.id != null && currentUser.id === currentAssignee);
                    return (
                      <div className="engineer-detail-actions">
                        <select
                          className="select-input is-small engineer-detail-assignee-select"
                          value={modalAssigneeId ?? ''}
                          onChange={e =>
                            setModalAssigneeId(e.target.value ? Number(e.target.value) : null)
                          }>
                          <option value="">기술지원팀(담당자) 선택</option>
                          {engineerUsers.map(u => (
                            <option key={u.id} value={u.id ?? ''}>
                              {u.userName}
                            </option>
                          ))}
                        </select>
                        <button
                          className="ghost-button"
                          disabled={
                            isModalActing || modalAssigneeId == null || modalAssigneeId === currentAssignee
                          }
                          onClick={() => void handleModalAssign()}
                          type="button">
                          {isModalActing
                            ? '처리 중…'
                            : currentAssignee == null
                              ? '기술지원팀 지정'
                              : '담당자 변경'}
                        </button>
                        {stage === 'DELIVERY_PENDING' ? (
                          <button
                            className="ghost-button"
                            disabled={isModalActing}
                            onClick={() => void handleModalShip()}
                            type="button">
                            {isModalActing ? '처리 중…' : '배송 납품'}
                          </button>
                        ) : null}
                        {stage === 'IN_DELIVERY' ? (
                          <>
                            <button
                              className="engineer-confirm-delivered-btn engineer-detail-confirm-btn"
                              disabled={isModalActing || !canConfirm}
                              onClick={() => void handleModalConfirmDelivered()}
                              type="button">
                              {isModalActing ? '처리 중…' : '✓ 납품완료'}
                            </button>
                            <small className="engineer-confirm-note engineer-detail-confirm-note">
                              납품완료 체크는 지정된 담당자만 할 수 있어요
                            </small>
                          </>
                        ) : (
                          <small className="engineer-confirm-note engineer-detail-confirm-note">
                            기술지원팀을 지정하면 ‘납품중’으로 넘어가요
                          </small>
                        )}
                      </div>
                    );
                  })()}

                  <div className="engineer-detail-spec">
                    <div className="engineer-detail-spec-head">스펙</div>
                    {detail?.parts && detail.parts.length > 0 ? (
                      <ul className="engineer-spec-list">
                        {detail.parts.map(part => (
                          <li key={part.id ?? `${part.partId}-${part.partName}`}>
                            <span className="engineer-spec-name">{part.partName ?? `부품 #${part.partId}`}</span>
                            {part.requiredQty ? (
                              <span className="engineer-spec-qty">×{part.requiredQty}</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="panel-copy">등록된 스펙(부품) 정보가 없습니다.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <GroupDetailModal
        apiBaseUrl={apiBaseUrl}
        bundle={bundle}
        currentUser={currentUser}
        groupRow={selectedGroupRow}
        scopeDeliveryScheduledDate={selectedGroupScope}
        onClose={() => { setSelectedGroupRow(null); setSelectedGroupScope(null); }}
        onNotify={onNotify ?? (() => {})}
        onRefresh={onRefresh}
        onRefreshList={refreshAfterEdit}
      />

      {/* A/S 드릴다운 항목 클릭 → A/S 관리탭과 동일한 상세/수정 화면(AsDetailPanel)을 드래그 가능한
          플로팅 창으로(블러 백드롭 없이). 기술지원 관리탭의 floating 방식과 동일 — 자체 헤더(드래그 핸들·닫기)를 그린다. */}
      {selectedAsDetail ? (
        <AsDetailPanel
          currentUser={currentUser}
          floating
          apiBaseUrl={apiBaseUrl}
          as={selectedAsDetail}
          index={0}
          zIndex={80}
          onFocus={() => {}}
          onClose={() => setSelectedAsDetail(null)}
          onStatusChange={handleAsStatusChange}
          onDelete={handleAsDelete}
          onPatched={handleAsPatched}
          onNotify={onNotify ?? (() => {})}
          users={bundle.users ?? []}
        />
      ) : null}
    </>
  );
}
