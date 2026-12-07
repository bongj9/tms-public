import { useCallback, useEffect, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';

import { cancelServerProduct } from '../../api';
import { fetchGroupDetail, recoverBmtGroup, searchProducts } from '../../api/productQueryApi';
import { ProductSearchBox } from '../../components/ProductSearchBox';
import type { SearchSelection } from '../../components/ProductSearchBox';
import type {
  AppUserDto,
  BmtStatus,
  InventoryBundle,
  PageResponse,
  ProductGroupRow,
  ProductSearchParams,
} from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import { canDeleteProduct } from '../../utils/permissions';
import { formatDateInput } from '../../utils/dateRange';
import { GroupDetailModal } from '../deliveries/GroupDetailModal';

type BmtFilter = 'DEPLOYED' | 'RECOVERED' | 'ALL';

const FILTERS: Array<{ key: BmtFilter; label: string }> = [
  { key: 'DEPLOYED', label: '미회수' },
  { key: 'RECOVERED', label: '회수완료' },
  { key: 'ALL', label: '전체' },
];

// BMT 관리는 예전 레거시 데이터(2025 이전)는 무시하고 2025년 이후 출고분만 본다.
// (이제부터 입력하는 BMT + 25·26년 레거시 데이터만 노출)
const BMT_DATA_FLOOR = '2025-01-01';

// 미회수는 "가장 오래 나가있는 순"(생산일 오름차순)으로 보여 회수 우선순위를 드러낸다.
function buildParams(filter: BmtFilter, base?: Partial<ProductSearchParams>): ProductSearchParams {
  const bmtStatus: BmtStatus | undefined =
    filter === 'ALL' ? undefined : filter;
  return {
    page: 0,
    size: 20,
    sort: 'shipDate,asc',
    deliveryType: 'BMT',
    bmtStatus,
    startDate: BMT_DATA_FLOOR,
    ...base,
  };
}

// 일반 ERP 식 페이지 번호 묶음 (10개 단위 + 양끝 … 생략). DeliveriesView 와 동일 규칙.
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

// SN 범위를 짧게: 같은 날짜(접두어)면 "20260501-11~13", 다르면 풀 표기, 단건이면 그대로.
function formatSnRange(start: string | null, end: string | null): string {
  if (!start) return '~';
  if (!end || end === start) return start;
  const sPre = start.slice(0, start.lastIndexOf('-'));
  const ePre = end.slice(0, end.lastIndexOf('-'));
  const eNum = end.slice(end.lastIndexOf('-') + 1);
  if (sPre && sPre === ePre) return `${start}~${eNum}`;
  return `${start} ~ ${end}`;
}

function daysSince(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const shipped = new Date(dateStr);
  if (Number.isNaN(shipped.getTime())) return null;
  const diff = Date.now() - shipped.getTime();
  return Math.max(0, Math.floor(diff / 86_400_000));
}

export function BmtManagementView({
  apiBaseUrl,
  bundle,
  currentUser,
  onNotify,
  onRefresh,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onNotify: NotifyHandler;
  onRefresh: (options?: RefreshOptions) => Promise<InventoryBundle>;
}) {
  const [filter, setFilter] = useState<BmtFilter>('DEPLOYED');
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useState<ProductSearchParams>(() => buildParams('DEPLOYED'));
  const [searchResult, setSearchResult] = useState<PageResponse<ProductGroupRow> | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [recoveringGroupIds, setRecoveringGroupIds] = useState<Set<string>>(new Set());
  const [selectedGroupRow, setSelectedGroupRow] = useState<ProductGroupRow | null>(null);
  const [cancelingGroupIds, setCancelingGroupIds] = useState<Set<string>>(new Set());
  const userCanDelete = canDeleteProduct(currentUser);

  const runSearch = useCallback(
    (params: ProductSearchParams) => {
      setIsSearching(true);
      searchProducts(apiBaseUrl, params)
        .then(result => {
          setSearchResult(result);
          setCurrentPage(params.page ?? 0);
        })
        .catch(err => {
          // 오류를 삼키면 "결과 없음" 과 "백엔드 에러" 가 구분되지 않으므로 토스트로 노출.
          setSearchResult({ content: [], page: 0, size: params.size ?? 20, totalElements: 0, totalPages: 0 });
          onNotify(
            err instanceof Error ? `BMT 조회 실패: ${err.message}` : 'BMT 조회 중 오류가 발생했습니다.',
            'error',
          );
        })
        .finally(() => setIsSearching(false));
    },
    [apiBaseUrl, onNotify],
  );

  useEffect(() => {
    runSearch(searchParams);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function applyFilter(next: BmtFilter) {
    setFilter(next);
    const params = buildParams(next, {
      q: searchParams.q,
      customerId: searchParams.customerId,
      siteId: searchParams.siteId,
      productId: searchParams.productId,
    });
    setSearchParams(params);
    runSearch(params);
  }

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

  function resetSearch() {
    setActiveLabel(null);
    const next = buildParams(filter);
    setSearchParams(next);
    runSearch(next);
  }

  function goToPage(page: number) {
    const next: ProductSearchParams = { ...searchParams, page };
    setSearchParams(next);
    runSearch(next);
  }

  function toggleShipDateSort() {
    const isAsc = (searchParams.sort ?? 'shipDate,asc').endsWith('asc');
    const next: ProductSearchParams = {
      ...searchParams,
      sort: `shipDate,${isAsc ? 'desc' : 'asc'}`,
      page: 0,
    };
    setSearchParams(next);
    runSearch(next);
  }

  const handleRecover = useCallback(
    async (row: ProductGroupRow, event: ReactMouseEvent) => {
      event.stopPropagation();
      if (row.customerId == null) {
        onNotify('고객사 정보가 없는 그룹은 회수 처리할 수 없습니다.', 'error');
        return;
      }
      const total = row.totalQty ?? 0;
      const label = `${row.customerName} · ${row.productName}`;
      const today = formatDateInput(new Date());
      const input = window.prompt(
        `'${label}' BMT 장비 ${total}대를 회수 처리합니다.\n` +
          `회수일을 입력하세요 (YYYY-MM-DD).`,
        today,
      );
      if (input == null) return;
      const recoveredDate = input.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(recoveredDate)) {
        onNotify('회수일 형식은 YYYY-MM-DD 여야 합니다.', 'error');
        return;
      }

      setRecoveringGroupIds(prev => new Set(prev).add(String(row.groupId)));
      try {
        // 그룹의 라벨(=product) 목록을 받아 productId 전체를 한 번에 회수.
        const detail = await fetchGroupDetail(
          apiBaseUrl,
          row.customerId,
          row.shipDate ?? '',
          row.productName,
          row.siteId ?? null,
        );
        const productIds = detail.labels.map(l => l.productId);
        if (productIds.length === 0) {
          onNotify('회수할 장비를 찾지 못했습니다.', 'error');
          return;
        }
        await recoverBmtGroup(apiBaseUrl, productIds, recoveredDate);
        onNotify(`${productIds.length}대 회수 완료 (${recoveredDate})`, 'success');
        runSearch(searchParams);
      } catch (err) {
        onNotify(
          err instanceof Error ? `회수 처리 실패: ${err.message}` : '회수 처리 중 오류가 발생했습니다.',
          'error',
        );
      } finally {
        setRecoveringGroupIds(prev => {
          const nextSet = new Set(prev);
          nextSet.delete(String(row.groupId));
          return nextSet;
        });
      }
    },
    [apiBaseUrl, onNotify, runSearch, searchParams],
  );

  // 그룹 단위 삭제(soft-delete) — 납품 이력 탭과 동일하게 사유를 받아 라벨별로 취소한다.
  const handleCancelGroupRow = useCallback(
    async (row: ProductGroupRow, event: ReactMouseEvent) => {
      event.stopPropagation();
      if (row.customerId == null) {
        onNotify('고객사 정보가 없는 그룹은 삭제할 수 없습니다.', 'error');
        return;
      }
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

      setCancelingGroupIds(prev => new Set(prev).add(String(row.groupId)));
      try {
        const detail = await fetchGroupDetail(
          apiBaseUrl,
          row.customerId,
          row.shipDate ?? '',
          row.productName,
          row.siteId ?? null,
        );
        // 순차 await 면 대량 그룹 삭제 시 왕복 지연이 누적되므로 병렬로 cancel 한다.
        const results = await Promise.allSettled(
          detail.labels.map(l => cancelServerProduct(apiBaseUrl, l.productId, reason)),
        );
        let success = 0;
        const failed: string[] = [];
        results.forEach((result, i) => {
          if (result.status === 'fulfilled') {
            success += 1;
          } else {
            failed.push(detail.labels[i].productCode ?? `#${detail.labels[i].productId}`);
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
        runSearch(searchParams);
      } catch (err) {
        onNotify(
          err instanceof Error ? `그룹 삭제 실패: ${err.message}` : '그룹 삭제 중 오류가 발생했습니다.',
          'error',
        );
      } finally {
        setCancelingGroupIds(prev => {
          const nextSet = new Set(prev);
          nextSet.delete(String(row.groupId));
          return nextSet;
        });
      }
    },
    [apiBaseUrl, onNotify, onRefresh, runSearch, searchParams],
  );

  const rows = searchResult?.content ?? [];
  const totalElements = searchResult?.totalElements ?? 0;
  const totalPages = searchResult?.totalPages ?? 0;
  const pageSize = searchParams.size ?? 20;
  const rangeStart = totalElements === 0 ? 0 : currentPage * pageSize + 1;
  const rangeEnd = Math.min((currentPage + 1) * pageSize, totalElements);
  const pageTotalQty = rows.reduce((sum, row) => sum + row.totalQty, 0);
  const sortAsc = (searchParams.sort ?? 'shipDate,asc').endsWith('asc');

  return (
    <>
    <div className="delivery-history-shell">
      <section className="panel delivery-search-panel">
        <div className="delivery-search-header">
          <div>
            <span className="delivery-kicker">BMT 관리</span>
            <h2>BMT 장비 회수 현황</h2>
          </div>
          <div className="delivery-active-filter">
            <span>현재 조건</span>
            <strong>
              {FILTERS.find(f => f.key === filter)?.label}
              {activeLabel ? ` · ${activeLabel}` : ''}
            </strong>
          </div>
        </div>

        <div className="delivery-summary-strip" aria-label="BMT 요약">
          <div className="delivery-summary-tile">
            <span>전체 결과</span>
            <strong>{totalElements.toLocaleString()}건</strong>
          </div>
          <div className="delivery-summary-tile">
            <span>현재 페이지</span>
            <strong>{rows.length.toLocaleString()}건</strong>
          </div>
          <div className="delivery-summary-tile">
            <span>페이지 수량</span>
            <strong>{pageTotalQty.toLocaleString()}대</strong>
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
        </div>

        <div className="delivery-preset-row">
          {FILTERS.map(f => (
            <button
              key={f.key}
              className={`date-preset-button ${filter === f.key ? 'is-active' : ''}`}
              onClick={() => applyFilter(f.key)}
              type="button">
              {f.label}
            </button>
          ))}
          <button className="date-preset-button reset-button" onClick={resetSearch} type="button">
            초기화
          </button>
        </div>
      </section>

      <section className="panel legacy-server-table-panel delivery-result-panel">
        <div className="panel-heading delivery-result-heading">
          <div>
            <span className="delivery-kicker">조회 결과</span>
            <h3>BMT 납품 묶음 {filter === 'DEPLOYED' ? '(미회수)' : ''}</h3>
            <span className="search-condition-text">
              {totalElements.toLocaleString()}건 중 {rangeStart}-{rangeEnd}
            </span>
          </div>
          {/* 정렬은 토글 하나뿐이라 상태 표시 상자 없이 버튼만 둔다(같은 정보 두 번 표시하던 것 정리) */}
          <div className="delivery-sort-buttons" aria-label="BMT 정렬">
            <button type="button" onClick={toggleShipDateSort}>
              생산일 {sortAsc ? '▲ 오래된 순' : '▼ 최신 순'}
            </button>
          </div>
        </div>

        <div className="delivery-card-list bmt-card-list">
          {rows.map(row => {
            const isRecovering = recoveringGroupIds.has(String(row.groupId));
            const isCanceling = cancelingGroupIds.has(String(row.groupId));
            const recovered = row.bmtStatus === 'RECOVERED';
            const elapsed = daysSince(row.shipDate);
            return (
              <div
                className={`delivery-history-card ${selectedGroupRow?.groupId === row.groupId ? 'is-active' : ''}`}
                key={row.groupId}
                onClick={() => setSelectedGroupRow(row)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedGroupRow(row);
                  }
                }}
                role="button"
                tabIndex={0}>
                <span className="delivery-history-top">
                  <span>
                    <strong>{row.customerName}</strong>
                    <small>{row.siteName || '납품지역 미지정'}</small>
                  </span>
                  <em className={recovered ? 'bmt-status-recovered' : 'bmt-status-deployed'}>
                    {recovered ? 'BMT 회수완료' : 'BMT 진행중'}
                  </em>
                </span>
                <span className="delivery-history-main">
                  <b>{row.productName}</b>
                  <small>제품 {row.productCount.toLocaleString()}건 · 납품 {row.totalQty.toLocaleString()}대</small>
                </span>
                <span className="delivery-history-meta">
                  <span className="bmt-meta-info">
                    <small>생산일 <b>{row.shipDate ?? '~'}</b></small>
                    {recovered ? (
                      <small>회수일 <b>{row.bmtRecoveredDate ?? '-'}</b></small>
                    ) : (
                      elapsed != null && (
                        <small className="bmt-elapsed-chip">
                          <b>{elapsed.toLocaleString()}</b>일 경과
                        </small>
                      )
                    )}
                    <small className="bmt-sn-cell">
                      SN <b>{formatSnRange(row.labelStart, row.labelEnd)}</b>
                    </small>
                  </span>
                  <span className="bmt-meta-actions">
                    {!recovered && (
                      <button
                        type="button"
                        className="bmt-card-button bmt-card-button--recover"
                        disabled={isRecovering}
                        onClick={e => handleRecover(row, e)}
                        title="이 BMT 그룹의 장비를 모두 회수 처리합니다.">
                        {isRecovering ? '처리 중...' : '↩ 회수'}
                      </button>
                    )}
                    {userCanDelete && (
                      <button
                        type="button"
                        className="bmt-card-button bmt-card-button--delete"
                        disabled={isCanceling}
                        onClick={e => handleCancelGroupRow(row, e)}
                        title="이 그룹의 시스템을 모두 취소(삭제)합니다.">
                        {isCanceling ? '삭제 중...' : '🗑 삭제'}
                      </button>
                    )}
                    <small className="delivery-card-action bmt-detail-cell">상세 보기</small>
                  </span>
                </span>
              </div>
            );
          })}
          {isSearching && <div className="part-search-empty">불러오는 중...</div>}
          {!isSearching && rows.length === 0 && (
            <div className="part-search-empty">
              {filter === 'DEPLOYED' ? '미회수 BMT 장비가 없습니다.' : '조회 조건에 맞는 BMT가 없습니다.'}
            </div>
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
              p === '...' ? (
                <span key={`ellipsis-${i}`} className="page-ellipsis">…</span>
              ) : (
                <button
                  key={p}
                  className={`page-btn page-num ${p === currentPage ? 'is-active' : ''}`}
                  onClick={() => goToPage(p)}
                  type="button">
                  {p + 1}
                </button>
              ),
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

    <GroupDetailModal
      apiBaseUrl={apiBaseUrl}
      bundle={bundle}
      currentUser={currentUser}
      groupRow={selectedGroupRow}
      onClose={() => setSelectedGroupRow(null)}
      onNotify={onNotify}
      onRefresh={onRefresh}
      onRefreshList={() => runSearch(searchParams)}
    />
    </>
  );
}
