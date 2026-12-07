import { useMemo, useState } from 'react';

import { useCustomerSummaries } from '../../hooks/useCustomerSummaries';
import type { AppUserDto, CustomerDto, InventoryBundle, SiteDto } from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import type { SearchSelection } from '../../components/ProductSearchBox';
import { CustomerEditModal } from './CustomerEditModal';

const CUSTOMER_PAGE_SIZE = 25;

type CustomerSummaryRow = CustomerDto & {
  siteCount: number;
  systemCount: number;
};

type EditTarget =
  | { mode: 'create' }
  | { mode: 'edit'; customer: CustomerSummaryRow };

export function CustomerRegistryView({
  apiBaseUrl,
  bundle,
  currentUser,
  onRefresh,
  onNotify,
  onOpenDeliveriesSearch,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onRefresh: (options?: RefreshOptions) => Promise<unknown>;
  onNotify: NotifyHandler;
  // 고객사 모달 [더보기] → 납품 관리 탭으로 검색 시드를 넘긴다.
  onOpenDeliveriesSearch: (selection: SearchSelection) => void;
}) {
  const [searchText, setSearchText] = useState('');
  const [currentPage, setCurrentPage] = useState(0);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);

  const {
    data: summaryPage,
    isLoading: isSummaryLoading,
    error: summaryError,
    reload: reloadSummaries,
  } = useCustomerSummaries({
    apiBaseUrl,
    page: currentPage,
    size: CUSTOMER_PAGE_SIZE,
    query: searchText,
    onNotify,
  });

  // 모달 안에서 사이트 목록을 보여주기 위해, 현재 선택된 고객사의 사이트만 추려둔다.
  const customerSitesMap = useMemo(() => {
    const map = new Map<number, SiteDto[]>();
    bundle.sites.forEach(site => {
      if (site.active === false) return;
      const list = map.get(site.customerId) ?? [];
      list.push(site);
      map.set(site.customerId, list);
    });
    map.forEach((list, customerId) => {
      map.set(
        customerId,
        [...list].sort((a, b) => a.siteName.localeCompare(b.siteName, 'ko')),
      );
    });
    return map;
  }, [bundle.sites]);

  // 요약 응답(CustomerSummaryDto)에는 salesOwner 가 없으므로, bundle.customers(전체 CustomerDto)
  // 에서 id 로 영업담당자명을 끌어와 컬럼에 채운다.
  const salesOwnerNameById = useMemo(() => {
    const map = new Map<number, string>();
    bundle.customers.forEach(c => {
      if (c.id != null && c.salesOwnerName?.trim()) map.set(c.id, c.salesOwnerName.trim());
    });
    return map;
  }, [bundle.customers]);

  const rows = (summaryPage?.content ?? []) as CustomerSummaryRow[];
  const totalElements = summaryPage?.totalElements ?? 0;
  const totalPages = summaryPage?.totalPages ?? 0;

  const handleSearchChange = (value: string) => {
    setSearchText(value);
    setCurrentPage(0);
  };

  const handleSaved = async (saved: { id?: number | null }) => {
    await onRefresh({ silent: true, tab: 'customer_registry' });
    if (saved.id == null) {
      // 신규 등록 — 1페이지로 이동해서 새로 들어온 행 보이게
      setCurrentPage(0);
      await reloadSummaries(0, searchText);
    } else {
      await reloadSummaries();
    }
  };

  const handleDeleted = async () => {
    await onRefresh({ silent: true, tab: 'customer_registry' });
    await reloadSummaries();
  };

  const buildPageNumbers = (total: number, current: number): Array<number | '...'> => {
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
  };

  return (
    <section className="customer-list-shell">
      <header className="customer-list-toolbar">
        <div className="customer-list-toolbar-left">
          <h2>고객사·사이트</h2>
          <span className="customer-list-count">
            {isSummaryLoading ? '조회 중…' : `${totalElements.toLocaleString('ko-KR')}건`}
          </span>
        </div>
        <div className="customer-list-toolbar-right">
          <div className="customer-list-search">
            <input
              onChange={e => handleSearchChange(e.target.value)}
              placeholder="고객사명, 코드 검색"
              value={searchText}
            />
            {searchText.trim() ? (
              <button
                className="customer-list-search-clear"
                onClick={() => handleSearchChange('')}
                type="button"
                aria-label="검색 초기화">
                ✕
              </button>
            ) : null}
          </div>
          <button
            className="primary-button customer-list-new"
            onClick={() => setEditTarget({ mode: 'create' })}
            type="button">
            + 신규 고객사
          </button>
        </div>
      </header>

      <div className="customer-list-table-wrap">
        {summaryError ? (
          <div className="customer-list-empty is-error">{summaryError}</div>
        ) : rows.length === 0 ? (
          <div className="customer-list-empty">
            {totalElements === 0 && !searchText.trim()
              ? '등록된 고객사가 없습니다. 우측 상단 [+ 신규 고객사] 로 첫 고객사를 등록하세요.'
              : '검색 결과가 없습니다.'}
          </div>
        ) : (
          <table className="customer-list-table">
            <thead>
              <tr>
                <th className="col-name">고객사명</th>
                <th className="col-code">코드</th>
                <th className="col-sales-owner">영업담당자</th>
                <th className="col-num">납품지역</th>
                <th className="col-num">시스템</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(c => (
                <tr
                  className="customer-list-row"
                  key={c.id ?? c.customerName}
                  onClick={() => setEditTarget({ mode: 'edit', customer: c })}
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setEditTarget({ mode: 'edit', customer: c });
                    }
                  }}>
                  <td className="col-name">
                    <strong>{c.customerName}</strong>
                  </td>
                  <td className="col-code">
                    {c.customerCode ? (
                      <code>{c.customerCode}</code>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="col-sales-owner">
                    {(c.id != null && salesOwnerNameById.get(c.id)) || (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="col-num">
                    <span className={`customer-list-pill${c.siteCount === 0 ? ' is-zero' : ''}`}>
                      {c.siteCount.toLocaleString('ko-KR')}
                    </span>
                  </td>
                  <td className="col-num">
                    <span className={`customer-list-pill${c.systemCount === 0 ? ' is-zero' : ''}`}>
                      {c.systemCount.toLocaleString('ko-KR')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {totalPages > 1 ? (
          <div className="search-pagination">
            <button
              className="page-btn"
              disabled={currentPage === 0 || isSummaryLoading}
              onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
              type="button">
              ‹ 이전
            </button>
            {buildPageNumbers(totalPages, currentPage).map((page, index) =>
              page === '...' ? (
                <span className="page-ellipsis" key={`ellipsis-${index}`}>…</span>
              ) : (
                <button
                  className={`page-btn page-num ${page === currentPage ? 'is-active' : ''}`}
                  disabled={isSummaryLoading}
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  type="button">
                  {page + 1}
                </button>
              ),
            )}
            <button
              className="page-btn"
              disabled={currentPage >= totalPages - 1 || isSummaryLoading}
              onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))}
              type="button">
              다음 ›
            </button>
          </div>
        ) : null}
      </div>

      {editTarget ? (
        <CustomerEditModal
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          mode={editTarget.mode}
          customer={
            editTarget.mode === 'edit'
              ? // 요약 행에는 salesOwner* 가 없으므로, bundle.customers(전체 CustomerDto)에서
                // salesOwnerId/Name 을 병합해 모달에 넘긴다(없으면 요약 행 그대로).
                {
                  ...editTarget.customer,
                  ...(editTarget.customer.id != null
                    ? bundle.customers.find(c => c.id === editTarget.customer.id) ?? {}
                    : {}),
                }
              : null
          }
          customerSites={
            editTarget.mode === 'edit' && editTarget.customer.id != null
              ? customerSitesMap.get(editTarget.customer.id) ?? []
              : []
          }
          users={bundle.users}
          currentUser={currentUser}
          onClose={() => setEditTarget(null)}
          onSaved={handleSaved}
          onDeleted={() => void handleDeleted()}
          onSiteDeleted={() => void handleDeleted()}
          onNotify={onNotify}
          onOpenDeliveriesSearch={onOpenDeliveriesSearch}
        />
      ) : null}
    </section>
  );
}
