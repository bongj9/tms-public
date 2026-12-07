import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';

import {
  cancelServerProduct,
  confirmProductDelivered,
  fetchCanceledProducts,
  patchGroupShipDelivered,
  updateServerProductGroup,
} from '../../api';
import { fetchGroupDetail, searchProducts } from '../../api/productQueryApi';
import { DeliveredByCombobox } from '../../components/DeliveredByCombobox';
import { StatusPill } from '../../components/StatusPill';
import { ProductSearchBox } from '../../components/ProductSearchBox';
import type { SearchSelection } from '../../components/ProductSearchBox';
import type {
  AppUserDto,
  InventoryBundle,
  ProductDto,
  ProductGroupRow,
  ProductSearchPageResponse,
  ProductSearchParams,
} from '../../types/inventory';
import type {
  DeliveryDatePreset,
  NotifyHandler,
  RefreshOptions,
} from '../../types/uiTypes';
import { buildDeliveryDateRange } from '../../utils/dateRange';
import { formatDateTime, isDeliverableStatus, preDeliveryStageWarning, statusLabel } from '../../utils/format';
import { canAssignDeliveryTeam, canConfirmDelivered, canDeleteProduct } from '../../utils/permissions';
import { GroupDetailModal } from './GroupDetailModal';

export function DeliveriesView({
  apiBaseUrl,
  bundle,
  currentUser,
  onNotify,
  onRefresh,
  initialSelection,
  onInitialSelectionConsumed,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onNotify: NotifyHandler;
  onRefresh: (options?: RefreshOptions) => Promise<InventoryBundle>;
  // 다른 탭(고객사 모달 [더보기] 등)에서 넘어온 1회성 검색 시드.
  initialSelection?: SearchSelection;
  onInitialSelectionConsumed?: () => void;
}) {
  const [activePreset, setActivePreset] = useState<DeliveryDatePreset>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activeLabel, setActiveLabel] = useState<string | null>(initialSelection?.label ?? null);
  // 상세창을 동시에 여러 개 띄울 수 있게 배열로 관리. 배열 뒤쪽일수록 위(zIndex↑)에 쌓인다.
  const [openRows, setOpenRows] = useState<ProductGroupRow[]>([]);
  const openDetail = (row: ProductGroupRow) =>
    setOpenRows(prev => [...prev.filter(r => r.groupId !== row.groupId), row]);
  const closeDetail = (groupId: number) =>
    setOpenRows(prev => prev.filter(r => r.groupId !== groupId));
  const focusDetail = (groupId: number) =>
    setOpenRows(prev => {
      if (prev[prev.length - 1]?.groupId === groupId) return prev;
      const target = prev.find(r => r.groupId === groupId);
      if (!target) return prev;
      return [...prev.filter(r => r.groupId !== groupId), target];
    });
  const [searchResult, setSearchResult] = useState<ProductSearchPageResponse | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  // 초기 시드가 있으면 첫 검색부터 해당 필터로 시작(마운트 효과가 1회 검색을 수행).
  const [searchParams, setSearchParams] = useState<ProductSearchParams>({
    page: 0,
    size: 20,
    sort: 'shipDate,desc',
    customerId: initialSelection?.type === 'CUSTOMER' ? initialSelection.id : undefined,
    siteId: initialSelection?.type === 'SITE' ? initialSelection.id : undefined,
  });
  const [isSearching, setIsSearching] = useState(false);
  // "삭제된 항목 보기" 토글 — 권한자만 노출. ON 시 별도 패널로 취소 시스템 목록 표시.
  const [showCanceled, setShowCanceled] = useState(false);
  const [canceledProducts, setCanceledProducts] = useState<ProductDto[]>([]);
  const [isLoadingCanceled, setIsLoadingCanceled] = useState(false);
  const userCanDelete = canDeleteProduct(currentUser);

  // 납품 담당자 콤보박스 후보 — ENGINEER(기술지원) 활성 사용자.
  const engineerUsers = useMemo(
    () => bundle.users.filter(u => u.status !== 'INACTIVE' && u.role === 'ENGINEER'),
    [bundle.users],
  );
  // PATCH 후 행 담당자 표시를 즉시 반영하는 로컬 오버라이드. 키는 그룹 대표 productId(groupId).
  const [deliveredByOverrides, setDeliveredByOverrides] = useState<
    Record<number, { id: number | null; name: string | null }>
  >({});

  /** 그룹 단위 한 번에 취소 — 납품 묶음 카드의 "삭제" 버튼이 호출 (정의는 runSearch 아래로 이동) */
  const [cancelingGroupIds, setCancelingGroupIds] = useState<Set<string>>(new Set());
  /** 납품완료 전환 진행 중인 그룹 id 집합(체크박스 disabled용). */
  const [confirmingGroupIds, setConfirmingGroupIds] = useState<Set<number>>(new Set());
  /** 배송 납품 전환 진행 중인 그룹 id 집합. */
  const [shippingGroupIds, setShippingGroupIds] = useState<Set<number>>(new Set());
  /** 상태 변경 드롭다운이 열린 그룹 id(클릭한 상태 칩 한 곳만 열림). */
  const [statusMenuGroupId, setStatusMenuGroupId] = useState<number | null>(null);
  /** 상태 변경 진행 중인 그룹 id 집합. */
  const [statusChangingIds, setStatusChangingIds] = useState<Set<number>>(new Set());

  // 상태 변경 드롭다운: 바깥 클릭 시 닫기.
  useEffect(() => {
    if (statusMenuGroupId == null) return;
    const close = (e: globalThis.MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.delivery-status-edit')) {
        setStatusMenuGroupId(null);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [statusMenuGroupId]);

  const handleToggleCanceled = useCallback(async () => {
    const next = !showCanceled;
    setShowCanceled(next);
    if (!next) return;
    setIsLoadingCanceled(true);
    try {
      const list = await fetchCanceledProducts(apiBaseUrl);
      setCanceledProducts(list);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `삭제 목록 조회 실패: ${err.message}`
          : '삭제 목록 조회 중 오류가 발생했습니다.',
        'error',
      );
      setShowCanceled(false);
    } finally {
      setIsLoadingCanceled(false);
    }
  }, [apiBaseUrl, onNotify, showCanceled]);

  const datePresets: Array<{ key: Exclude<DeliveryDatePreset, 'custom'>; label: string }> = [
    { key: 'all', label: '전체' },
    { key: 'today', label: '오늘' },
    { key: 'week', label: '1주일' },
    { key: 'month', label: '1달' },
    { key: 'quarter', label: '3달' },
    { key: 'year', label: '1년' },
  ];

  const presetLabel: Record<Exclude<DeliveryDatePreset, 'custom'>, string> = {
    all: '전체 기간', today: '오늘', week: '최근 1주일',
    month: '최근 1달', quarter: '최근 3달', year: '최근 1년',
  };

  const runSearch = useCallback((params: ProductSearchParams) => {
    setIsSearching(true);
    searchProducts(apiBaseUrl, params)
      .then(result => {
        setSearchResult(result);
        setCurrentPage(params.page ?? 0);
      })
      // 실패를 삼키면 "결과 없음" 빈 화면으로 위장된다 — 데이터가 있는데 없다고 오인하지 않게 알린다.
      .catch(err => onNotify(err instanceof Error ? err.message : '납품 이력 조회에 실패했습니다.', 'error'))
      .finally(() => setIsSearching(false));
  }, [apiBaseUrl, onNotify]);

  useEffect(() => {
    runSearch(searchParams);
    // 시드는 1회성 — 소비를 알려 부모가 비우게 해서, 다음 탭 진입 시 일반 검색으로 시작.
    onInitialSelectionConsumed?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** 납품중 그룹 → 납품완료 전환. 그룹의 SN(productId)들을 받아 confirmProductDelivered 병렬 호출.
      지정 담당자 본인/ADMIN만 가능(백엔드 가드). 성공 시 목록 재조회. */
  const handleConfirmDelivered = useCallback(
    async (row: ProductGroupRow) => {
      if (row.customerId == null) return;
      if (!window.confirm(`${preDeliveryStageWarning(row.status)}${row.customerName} · ${row.productName} ${row.totalQty.toLocaleString()}대를 납품완료로 처리할까요?`)) return;
      setConfirmingGroupIds(prev => new Set(prev).add(row.groupId));
      try {
        const detail = await fetchGroupDetail(
          apiBaseUrl,
          row.customerId,
          row.shipDate ?? '',
          row.productName,
          row.siteId ?? null,
        );
        const results = await Promise.allSettled(
          detail.labels.map(l => confirmProductDelivered(apiBaseUrl, l.productId)),
        );
        const failed = results.filter(r => r.status === 'rejected');
        if (failed.length > 0) {
          const reason = (failed[0] as PromiseRejectedResult).reason;
          onNotify(reason instanceof Error ? reason.message : `${failed.length}건 처리 실패`, 'error');
        } else {
          onNotify('납품완료로 처리되었습니다.', 'success');
        }
        runSearch(searchParams);
      } catch (error) {
        onNotify(error instanceof Error ? error.message : '납품완료 처리 실패', 'error');
      } finally {
        setConfirmingGroupIds(prev => {
          const next = new Set(prev);
          next.delete(row.groupId);
          return next;
        });
      }
    },
    [apiBaseUrl, onNotify, runSearch, searchParams],
  );

  /** 배송 납품 처리. */
  const handleShipDelivered = useCallback(
    async (row: ProductGroupRow) => {
      if (row.customerId == null) return;
      if (!window.confirm('이 건을 배송 납품으로 바로 납품완료 처리할까요? 기술지원 담당자 지정 없이 발송 처리됩니다.')) {
        return;
      }
      setShippingGroupIds(prev => new Set(prev).add(row.groupId));
      try {
        await patchGroupShipDelivered(apiBaseUrl, {
          customerId: row.customerId,
          shipDate: row.shipDate ?? '',
          productName: row.productName,
          siteId: row.siteId ?? null,
        });
        onNotify('배송 납품으로 납품완료 처리했습니다.', 'success');
        runSearch(searchParams);
      } catch (err) {
        onNotify(
          err instanceof Error ? `배송 납품 처리 실패: ${err.message}` : '배송 납품 처리 중 오류가 발생했습니다.',
          'error',
        );
      } finally {
        setShippingGroupIds(prev => {
          const next = new Set(prev);
          next.delete(row.groupId);
          return next;
        });
      }
    },
    [apiBaseUrl, onNotify, runSearch, searchParams],
  );

  /** 상태 칩 클릭 → 단계 직접 변경(수동 오버라이드). 그룹 productIds 에 status 만 일괄 적용.
      나머지 필드는 백엔드가 null=유지로 보존한다. 자동 전이(담당자 지정 등)와 별개의 수동 경로. */
  const handleStatusChange = useCallback(
    async (row: ProductGroupRow, nextStatus: string) => {
      setStatusMenuGroupId(null);
      if (row.customerId == null || nextStatus === row.status) return;
      setStatusChangingIds(prev => new Set(prev).add(row.groupId));
      try {
        const detail = await fetchGroupDetail(
          apiBaseUrl,
          row.customerId,
          row.shipDate ?? '',
          row.productName,
          row.siteId ?? null,
        );
        await updateServerProductGroup(apiBaseUrl, {
          productIds: detail.labels.map(l => l.productId),
          status: nextStatus as ProductDto['status'],
          replaceParts: false,
        });
        // 낙관적 반영 — 무거운 재검색(대량 필터 시 37k 풀스캔 ~0.4s)을 기다리지 않고 칩을 즉시 갱신.
        // 이후 runSearch 가 백그라운드로 정합성을 맞춘다(단계 필터에 안 맞으면 그때 목록에서 빠짐).
        setSearchResult(prev =>
          prev
            ? {
                ...prev,
                content: prev.content.map(r =>
                  r.groupId === row.groupId ? { ...r, status: nextStatus } : r,
                ),
              }
            : prev,
        );
        onNotify(`상태를 '${statusLabel(nextStatus)}'(으)로 변경했습니다.`, 'success');
        runSearch(searchParams);
      } catch (error) {
        onNotify(error instanceof Error ? error.message : '상태 변경 실패', 'error');
      } finally {
        setStatusChangingIds(prev => {
          const next = new Set(prev);
          next.delete(row.groupId);
          return next;
        });
      }
    },
    [apiBaseUrl, onNotify, runSearch, searchParams],
  );

  // 그룹 단위 한 번에 취소 — runSearch 가 정의된 뒤로 이동해 TDZ 회피.
  const handleCancelGroupRow = useCallback(
    async (row: ProductGroupRow, event: ReactMouseEvent) => {
      event.stopPropagation();
      const total = row.totalQty ?? 0;
      const label = `${row.customerName} · ${row.productName}`;
      const rawReason = window.prompt(
        `'${label}' 그룹의 시스템 ${total}대를 모두 삭제합니다.\n\n` +
          `감사 추적을 위해 삭제 사유를 입력해 주세요 (필수, 최대 200자).\n` +
          `※ 실제 데이터는 보존되며 삭제 이력만 기록됩니다.`,
        '',
      );
      if (rawReason == null) return;
      const reason = rawReason.trim();
      if (!reason) {
        onNotify('삭제 사유는 필수 항목입니다.', 'error');
        return;
      }
      if (reason.length > 200) {
        onNotify('삭제 사유는 최대 200자까지 입력할 수 있습니다.', 'error');
        return;
      }
      if (row.customerId == null) {
        onNotify('고객사 정보가 없는 그룹은 삭제할 수 없습니다.', 'error');
        return;
      }

      setCancelingGroupIds(prev => {
        const next = new Set(prev);
        next.add(String(row.groupId));
        return next;
      });
      try {
        // 그룹의 라벨(=product) 목록을 가져와 병렬로 cancel. 백엔드에 그룹 단위
        // cancel API 가 없어 frontend 에서 호출하되, 순차 await 면 대량 그룹이
        // 왕복 지연만큼 직렬 대기하므로 Promise.allSettled 로 병렬화한다.
        const detail = await fetchGroupDetail(
          apiBaseUrl,
          row.customerId,
          row.shipDate ?? '',
          row.productName,
          row.siteId ?? null,
        );
        const results = await Promise.allSettled(
          detail.labels.map(l => cancelServerProduct(apiBaseUrl, l.productId, reason)),
        );
        let success = 0;
        const failed: string[] = [];
        results.forEach((result, i) => {
          if (result.status === 'fulfilled') {
            success += 1;
          } else {
            const code = detail.labels[i].productCode ?? `#${detail.labels[i].productId}`;
            failed.push(code);
            // eslint-disable-next-line no-console
            console.error(`'${code}' 삭제 실패`, result.reason);
          }
        });
        if (failed.length === 0) {
          onNotify(`시스템 ${success}대 모두 삭제되었습니다.`, 'success');
        } else {
          onNotify(
            `삭제 완료 ${success}대 / 실패 ${failed.length}대 — ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ' 외' : ''}`,
            'error',
          );
        }
        await onRefresh({ silent: true });
        // 현재 검색 결과도 다시 받아와서 사라진 그룹 반영
        runSearch(searchParams);
      } catch (err) {
        onNotify(
          err instanceof Error
            ? `그룹 삭제 실패: ${err.message}`
            : '그룹 삭제 중 오류가 발생했습니다.',
          'error',
        );
      } finally {
        setCancelingGroupIds(prev => {
          const next = new Set(prev);
          next.delete(String(row.groupId));
          return next;
        });
      }
    },
    [apiBaseUrl, onNotify, onRefresh, runSearch, searchParams],
  );

  function handleSelect(selection: SearchSelection) {
    const next: ProductSearchParams = {
      ...searchParams,
      q: selection.type === 'FREE' || selection.type === 'LABEL' ? selection.label : undefined,
      customerId: selection.type === 'CUSTOMER' ? selection.id : undefined,
      siteId: selection.type === 'SITE' ? selection.id : undefined,
      productId: selection.type === 'PRODUCT' ? selection.id : undefined,
      page: 0,
    };
    setActiveLabel(selection.label);
    setSearchParams(next);
    runSearch(next);
  }

  function applyDatePreset(preset: Exclude<DeliveryDatePreset, 'custom'>) {
    const range = buildDeliveryDateRange(preset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
    setActivePreset(preset);
    const next: ProductSearchParams = {
      ...searchParams,
      startDate: range.startDate || undefined,
      endDate: range.endDate || undefined,
      page: 0,
    };
    setSearchParams(next);
    runSearch(next);
  }

  function handleDateChange(field: 'startDate' | 'endDate', value: string) {
    if (field === 'startDate') setStartDate(value);
    else setEndDate(value);
    setActivePreset('custom');
    const next: ProductSearchParams = { ...searchParams, [field]: value || undefined, page: 0 };
    setSearchParams(next);
    runSearch(next);
  }

  function resetSearch() {
    setActiveLabel(null);
    setStartDate('');
    setEndDate('');
    setActivePreset('all');
    const next: ProductSearchParams = { page: 0, size: 20, sort: 'shipDate,desc' };
    setSearchParams(next);
    runSearch(next);
  }

  function goToPage(page: number) {
    const next: ProductSearchParams = { ...searchParams, page };
    setSearchParams(next);
    runSearch(next);
  }

  function handleSort(field: string) {
    const [curField, curDir] = (searchParams.sort ?? 'shipDate,desc').split(',');
    const nextDir = curField === field && curDir === 'asc' ? 'desc' : 'asc';
    const next: ProductSearchParams = { ...searchParams, sort: `${field},${nextDir}`, page: 0 };
    setSearchParams(next);
    runSearch(next);
  }

  function buildPageNumbers(total: number, current: number): Array<number | '...'> {
    if (total <= 10) return Array.from({ length: total }, (_, i) => i);
    const groupSize = 10;
    const groupStart = Math.floor(current / groupSize) * groupSize;
    const groupEnd = Math.min(groupStart + groupSize - 1, total - 1);
    const pages: Array<number | '...'> = [];
    if (groupStart > 0) {
      pages.push(0);
      if (groupStart > 1) pages.push('...');
    }
    for (let p = groupStart; p <= groupEnd; p++) pages.push(p);
    if (groupEnd < total - 1) {
      if (groupEnd < total - 2) pages.push('...');
      pages.push(total - 1);
    }
    return pages;
  }

  const rows = searchResult?.content ?? [];
  const totalElements = searchResult?.totalElements ?? 0;
  const totalPages = searchResult?.totalPages ?? 0;
  const pageSize = searchParams.size ?? 20;
  const rangeStart = totalElements === 0 ? 0 : currentPage * pageSize + 1;
  const rangeEnd = Math.min((currentPage + 1) * pageSize, totalElements);
  // 검색 결과 전체(현재 페이지 한정 X)의 시스템 총 대수.
  // 백엔드 ProductSearchPageResponse.totalSystemCount = SUM(productQty) WHERE 매칭조건.
  // "이 기간 / 이 고객에 총 몇 대 들어갔는지" 한 줄 요약.
  const totalSystemCount = searchResult?.totalSystemCount ?? 0;
  const [sortField, sortDirection] = (searchParams.sort ?? 'shipDate,desc').split(',');
  const sortOptions = [
    { field: 'customerName', label: '고객사' },
    { field: 'productQty', label: '수량' },
    { field: 'shipDate', label: '생산일' },
    { field: 'deliveryScheduledDate', label: '납품일' },
    { field: 'productCode', label: 'SN' },
  ];
  const conditionParts: string[] = [];
  if (activeLabel) conditionParts.push(activeLabel);
  conditionParts.push(activePreset === 'custom'
    ? [startDate, endDate].filter(Boolean).join(' ~ ') || '직접 지정'
    : presetLabel[activePreset as Exclude<DeliveryDatePreset, 'custom'>]);
  const conditionText = conditionParts.join(' · ');

  return (
    <>
      <div className="delivery-history-shell">
        <section className="panel delivery-search-panel">
          <div className="delivery-search-header">
            <div>
              <span className="delivery-kicker">납품 이력</span>
              <h2>업체별 서버 납품 이력</h2>
            </div>
            <div className="delivery-active-filter">
              <span>현재 조건</span>
              <strong>{conditionText}</strong>
            </div>
            {userCanDelete ? (
              <button
                type="button"
                className={`canceled-toggle${showCanceled ? ' is-on' : ''}`}
                onClick={handleToggleCanceled}
                disabled={isLoadingCanceled}>
                {isLoadingCanceled
                  ? '불러오는 중...'
                  : showCanceled
                    ? '✕ 취소 항목 닫기'
                    : '🗑 삭제된 항목 보기'}
              </button>
            ) : null}
          </div>

          {showCanceled ? (
            <section className="canceled-products-panel">
              <header className="canceled-products-header">
                <h3>삭제된 시스템 목록</h3>
                <span className="muted small">
                  최근 삭제순 · 총 {canceledProducts.length}건
                </span>
              </header>
              {isLoadingCanceled ? (
                <p className="muted">불러오는 중...</p>
              ) : canceledProducts.length === 0 ? (
                <p className="muted">삭제된 시스템이 없습니다.</p>
              ) : (
                <div className="canceled-products-table">
                  <table>
                    <thead>
                      <tr>
                        <th>SN</th>
                        <th>시스템명</th>
                        <th>고객사</th>
                        <th>생산일</th>
                        <th>삭제 사유</th>
                        <th>삭제 일시</th>
                      </tr>
                    </thead>
                    <tbody>
                      {canceledProducts.map(p => (
                        <tr key={p.id} className="canceled-row">
                          <td>{p.productCode}</td>
                          <td>{p.productName}</td>
                          <td>{p.customerName ?? '-'}</td>
                          <td>{p.shipDate ?? '-'}</td>
                          <td className="canceled-reason">
                            {p.cancelReason && p.cancelReason.trim()
                              ? p.cancelReason
                              : <em className="muted">(이전 기록 — 사유 없음)</em>}
                          </td>
                          <td className="muted small">
                            {p.updatedAt ? formatDateTime(p.updatedAt) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}

          <div className="delivery-summary-strip" aria-label="납품 이력 요약">
            <div className="delivery-summary-tile">
              <span>출고 묶음 (전체)</span>
              <strong>{totalElements.toLocaleString()}건</strong>
            </div>
            <div className="delivery-summary-tile">
              <span>출고 묶음 (이 페이지)</span>
              <strong>{rows.length.toLocaleString()}건</strong>
            </div>
            <div className="delivery-summary-tile">
              <span>시스템 총 (전체)</span>
              <strong>{totalSystemCount.toLocaleString()}대</strong>
            </div>
          </div>

          <div className="delivery-search-grid">
            <div className="field">
              <span>고객사 · 지역 · 시스템 검색</span>
              <ProductSearchBox
                apiBaseUrl={apiBaseUrl}
                onSelect={handleSelect}
                excludeKeys={[
                  searchParams.customerId != null ? `CUSTOMER-${searchParams.customerId}` : null,
                  searchParams.siteId != null ? `SITE-${searchParams.siteId}` : null,
                  searchParams.productId != null ? `PRODUCT-${searchParams.productId}` : null,
                ].filter((k): k is string => k !== null)}
              />
            </div>
            <label className="field">
              <span>시작일</span>
              <input
                max="9999-12-31"
                onChange={event => handleDateChange('startDate', event.target.value)}
                type="date"
                value={startDate}
              />
            </label>
            <label className="field">
              <span>종료일</span>
              <input
                max="9999-12-31"
                onChange={event => handleDateChange('endDate', event.target.value)}
                type="date"
                value={endDate}
              />
            </label>
          </div>

          <div className="delivery-preset-row">
            {datePresets.map(preset => (
              <button
                key={preset.key}
                className={`date-preset-button ${activePreset === preset.key ? 'is-active' : ''}`}
                onClick={() => applyDatePreset(preset.key)}
                type="button">
                {preset.label}
              </button>
            ))}
            <button className="date-preset-button reset-button" onClick={resetSearch} type="button">
              초기화
            </button>
          </div>

          {/* 납품 단계 필터 — '납품 단계 관리'를 이 화면으로 통합. 단계를 골라 해당 상태만 본다. */}
          <div className="delivery-preset-row delivery-stage-filter">
            {/* 새 흐름엔 'QC완료' 정지 상태가 없다(시리얼 입력 없이 QC완료 시 곧장 배정 대기로 전이).
                레거시 COMPLETED 데이터는 백엔드에 남지만 단계 필터에서는 노출하지 않는다. */}
            {[
              { value: undefined, label: '전체 단계' },
              { value: 'PENDING', label: 'QC대기' },
              { value: 'DELIVERY_PENDING', label: '배정 대기' },
              { value: 'IN_DELIVERY', label: '납품중' },
              { value: 'DELIVERED', label: '납품완료' },
              { value: 'FAILED', label: '불량' },
            ].map(stage => (
              <button
                key={stage.label}
                className={`date-preset-button ${
                  (searchParams.status ?? undefined) === stage.value ? 'is-active' : ''
                }`}
                onClick={() => {
                  const next: ProductSearchParams = {
                    ...searchParams,
                    status: stage.value as ProductSearchParams['status'],
                    page: 0,
                  };
                  setSearchParams(next);
                  runSearch(next);
                }}
                type="button">
                {stage.label}
              </button>
            ))}
          </div>
        </section>

        <section className="panel legacy-server-table-panel delivery-result-panel">
          <div className="panel-heading delivery-result-heading">
            <div>
              <span className="delivery-kicker">조회 결과</span>
              <h3>납품 묶음 목록</h3>
              <span className="search-condition-text">
                {totalElements.toLocaleString()}건 중 {rangeStart}-{rangeEnd}
              </span>
            </div>
            <div className="delivery-result-status">
              <span>정렬</span>
              <strong>{sortOptions.find(option => option.field === sortField)?.label ?? '생산일'} {sortDirection === 'asc' ? '오름차순' : '내림차순'}</strong>
            </div>
          </div>

          <div className="delivery-result-toolbar">
            <div className="delivery-sort-buttons" aria-label="납품 이력 정렬">
              {sortOptions.map(option => (
                <button
                  key={option.field}
                  className={sortField === option.field ? 'is-active' : ''}
                  type="button"
                  onClick={() => handleSort(option.field)}>
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="delivery-card-list">
            {rows.length > 0 ? (
              <div className="dh-thead" aria-hidden="true">
                <div className="dh-cell dh-cell-status">상태</div>
                <div className="dh-cell dh-cell-customer">거래처 / 사이트</div>
                <div className="dh-cell dh-cell-product">제품</div>
                <div className="dh-cell dh-cell-qty">수량</div>
                <div className="dh-cell dh-cell-date">납품일</div>
                <div className="dh-cell dh-cell-assignee">기술지원 담당자</div>
                <div className="dh-cell dh-cell-action" />
              </div>
            ) : null}
            {rows.map(row => {
              const isCancelingThis = cancelingGroupIds.has(String(row.groupId));
              return (
                <div
                  className={`dh-trow ${openRows.some(r => r.groupId === row.groupId) ? 'is-active' : ''}`}
                  key={row.groupId}
                  onClick={() => openDetail(row)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openDetail(row);
                    }
                  }}
                  role="button"
                  tabIndex={0}>
                  {/* 상태 (+ QC대기면 'QC완료'). 상태칩 메뉴·QC완료는 카드 클릭 버블 차단. */}
                  <div
                    className="dh-cell dh-cell-status"
                    onClick={e => e.stopPropagation()}
                    onKeyDown={e => e.stopPropagation()}>
                    <span className="delivery-status-edit">
                      <button
                        type="button"
                        className="delivery-status-trigger"
                        disabled={statusChangingIds.has(row.groupId)}
                        onClick={() =>
                          setStatusMenuGroupId(prev =>
                            prev === row.groupId ? null : row.groupId,
                          )
                        }
                        title="클릭해 단계 변경">
                        <StatusPill value={row.status ?? ''} />
                      </button>
                      {statusMenuGroupId === row.groupId ? (
                        <div className="delivery-status-menu" role="listbox">
                          {[
                            'PENDING',
                            'COMPLETED',
                            'DELIVERY_PENDING',
                            'IN_DELIVERY',
                            'DELIVERED',
                            'FAILED',
                          ].map(s => (
                            <button
                              key={s}
                              type="button"
                              className={`delivery-status-option${row.status === s ? ' is-current' : ''}`}
                              onClick={() => void handleStatusChange(row, s)}>
                              <StatusPill value={s} />
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </span>
                  </div>

                  {/* 거래처 · 사이트 */}
                  <div className="dh-cell dh-cell-customer">
                    <span className="dh-customer-name">
                      <b>{row.customerName}</b>
                    </span>
                    <small className="dh-cell-sub">{row.siteName || '납품지역 미지정'}</small>
                  </div>

                  {/* 제품 + 속성 태그(완본체 · BMT · 추가). 태그는 항상 제품명 뒤에 둔다. */}
                  <div className="dh-cell dh-cell-product">
                    <span className="dh-product-name">{row.productName}</span>
                    {row.isFinishedUnit ? (
                      <span className="finished-unit-badge" title="완본체 — 사양서 PDF 1장으로 갈음">완본체</span>
                    ) : null}
                    {row.deliveryType === 'BMT' && (
                      <span
                        className={`delivery-bmt-badge ${row.bmtStatus === 'RECOVERED' ? 'is-recovered' : ''}`}
                        title={
                          row.bmtStatus === 'RECOVERED'
                            ? `BMT · 회수완료 (${row.bmtRecoveredDate ?? '-'})`
                            : 'BMT · 회수 대상 (납품중)'
                        }>
                        {row.bmtStatus === 'RECOVERED'
                          ? `BMT 회수완료 (${row.bmtRecoveredDate ?? '-'})`
                          : 'BMT 진행중'}
                      </span>
                    )}
                    {(row.additionalCount ?? 0) > 0 && (
                      <span
                        className="delivery-additional-badge"
                        title={`후속 추가 납품 +${row.additionalCount}대 — 상세에서 [추가] 행 확인`}>
                        추가 +{row.additionalCount}
                      </span>
                    )}
                  </div>

                  {/* 수량 */}
                  <div className="dh-cell dh-cell-qty">{row.totalQty.toLocaleString()}대</div>

                  {/* 납품일 */}
                  <div className="dh-cell dh-cell-date">{row.deliveryScheduledDate ?? '~'}</div>

                  {/* 담당자 (+ 납품중이면 납품완료 체크). 카드 클릭 버블 차단. */}
                  <div
                    className="dh-cell dh-cell-assignee"
                    onClick={e => e.stopPropagation()}
                    onKeyDown={e => e.stopPropagation()}>
                    {row.status === 'DELIVERED' &&
                    (deliveredByOverrides[row.groupId]
                      ? deliveredByOverrides[row.groupId].id == null
                      : row.deliveredById == null) ? (
                      <strong className="inline-assign-ship">배송 납품</strong>
                    ) : (
                      <DeliveredByCombobox
                        apiBaseUrl={apiBaseUrl}
                        productId={row.groupId}
                        value={
                          deliveredByOverrides[row.groupId]
                            ? deliveredByOverrides[row.groupId].id
                            : row.deliveredById ?? null
                        }
                        valueName={
                          deliveredByOverrides[row.groupId]
                            ? deliveredByOverrides[row.groupId].name
                            : row.deliveredByName ?? null
                        }
                        engineerUsers={engineerUsers}
                        currentUserId={currentUser?.id ?? null}
                        currentUser={currentUser}
                        groupKey={{
                          customerId: row.customerId,
                          shipDate: row.shipDate,
                          productName: row.productName,
                          siteId: row.siteId,
                        }}
                        onChange={(id, name) => {
                          setDeliveredByOverrides(prev => ({
                            ...prev,
                            [row.groupId]: { id, name },
                          }));
                          // 납품대기 → (담당자 지정 시) 백엔드가 납품중으로 전환하므로 상태 갱신을 위해 재조회.
                          runSearch(searchParams);
                        }}
                        onNotify={onNotify}
                      />
                    )}
                    {['PENDING', 'COMPLETED', 'DELIVERY_PENDING'].includes(row.status ?? '')
                      && canAssignDeliveryTeam(currentUser)
                      && row.deliveredById == null
                      && !deliveredByOverrides[row.groupId] ? (
                      <button
                        type="button"
                        className="ghost-button is-small inline-assign-ship-btn"
                        style={{ marginLeft: '6px' }}
                        disabled={shippingGroupIds.has(row.groupId)}
                        onClick={() => void handleShipDelivered(row)}>
                        {shippingGroupIds.has(row.groupId) ? '처리 중…' : '배송 납품'}
                      </button>
                    ) : null}
                    {row.additionalAssignees.length > 0 ? (
                      <span
                        className="dh-extra-assignees"
                        title={`추가 담당자: ${row.additionalAssignees.map(a => a.name).join(', ')}`}>
                        · {row.additionalAssignees.map(a => a.name).join(', ')}
                      </span>
                    ) : null}
                    {isDeliverableStatus(row.status)
                      ? (() => {
                          // 납품완료 체크 가능: ADMIN · 주 담당자 · 추가 담당자. (전원에게 보이되 비담당자는 disabled)
                          // 조기 배정(QC대기/QC완료) 건도 노출 — 단계 경고는 confirm 에서.
                          const canConfirm = canConfirmDelivered(
                            currentUser,
                            row.deliveredById,
                            row.additionalAssignees,
                          );
                          return (
                            <label
                              className={`engineer-confirm-check${canConfirm ? '' : ' is-disabled'}`}
                              title="지정된 담당자(주·추가) 또는 관리자만 체크할 수 있어요">
                              <input
                                type="checkbox"
                                checked={false}
                                disabled={confirmingGroupIds.has(row.groupId) || !canConfirm}
                                onChange={() => void handleConfirmDelivered(row)}
                              />
                              {confirmingGroupIds.has(row.groupId) ? '처리 중…' : '납품완료'}
                            </label>
                          );
                        })()
                      : null}
                  </div>

                  {/* 삭제 — 권한자만, 평소 숨김 → 행 hover 시 노출. 버블 차단. */}
                  <div
                    className="dh-cell dh-cell-action"
                    onClick={e => e.stopPropagation()}
                    onKeyDown={e => e.stopPropagation()}>
                    {userCanDelete ? (
                      <button
                        type="button"
                        className="delivery-card-cancel"
                        disabled={isCancelingThis}
                        onClick={e => handleCancelGroupRow(row, e)}
                        title="이 그룹의 시스템을 모두 취소(삭제)합니다.">
                        {isCancelingThis ? '…' : '🗑'}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {isSearching && (
              <div className="part-search-empty">불러오는 중...</div>
            )}
            {!isSearching && rows.length === 0 && (
              <div className="part-search-empty">검색 조건에 맞는 시스템이 없습니다.</div>
            )}
          </div>

          {totalPages > 1 && (
            <div className="search-pagination">
              <button
                className="page-btn"
                disabled={currentPage === 0}
                onClick={() => goToPage(currentPage - 1)}
                type="button">
                ‹ 이전
              </button>
              {buildPageNumbers(totalPages, currentPage).map((p, i) =>
                p === '...'
                  ? <span key={`ellipsis-${i}`} className="page-ellipsis">…</span>
                  : <button
                      key={p}
                      className={`page-btn page-num ${p === currentPage ? 'is-active' : ''}`}
                      onClick={() => goToPage(p)}
                      type="button">
                      {p + 1}
                    </button>
              )}
              <button
                className="page-btn"
                disabled={currentPage >= totalPages - 1}
                onClick={() => goToPage(currentPage + 1)}
                type="button">
                다음 ›
              </button>
            </div>
          )}
        </section>
      </div>

      {openRows.map((r, i) => (
        <GroupDetailModal
          key={r.groupId}
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          currentUser={currentUser}
          groupRow={r}
          index={i}
          zIndex={60 + i}
          onFocus={() => focusDetail(r.groupId)}
          onClose={() => closeDetail(r.groupId)}
          onNotify={onNotify}
          onRefresh={onRefresh}
          onRefreshList={() => runSearch(searchParams)}
        />
      ))}
    </>
  );
}
