import { useCallback, useEffect, useRef, useState } from 'react';

import {
  deleteIssueRequest,
  searchIssueRequests,
  updateIssueRequest,
} from '../../api';
import type {
  AppUserDto,
  IssueRequestDto,
  IssueStatus,
  InventoryBundle,
  ProductGroupRow,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { GroupDetailModal } from '../deliveries/GroupDetailModal';
import { IssueCreateForm, type IssueFormState } from './IssueCreateForm';
import { IssueDetailPanel } from './IssueDetailPanel';
import { IssueListRow } from './issueListShared';

// 분류 라벨은 issueListShared.tsx 로 이전. 기존 임포트 경로(./IssueManagementView) 호환을 위해 재노출.
export { ISSUE_CATEGORY_LABEL } from './issueListShared';

type IssueRequestGroup = {
  // 자유 등록(productId=null) 건은 'free:<id>' 같은 문자열 키로 개별 묶음 처리.
  groupKey: string;
  productId: number | null;
  productName: string;
  customerName: string;
  siteName?: string | null;
  siteRegion?: string | null;
  labelStart?: string | null;
  labelEnd?: string | null;
  systemSerialNo?: string | null;
  items: IssueRequestDto[];
};

function compareProductCode(left?: string | null, right?: string | null) {
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  const leftMatch = left.match(/^(\d{8})-(\d+)$/);
  const rightMatch = right.match(/^(\d{8})-(\d+)$/);
  if (leftMatch && rightMatch && leftMatch[1] === rightMatch[1]) {
    return Number(leftMatch[2]) - Number(rightMatch[2]);
  }
  return left.localeCompare(right, undefined, { numeric: true });
}

function formatLabelRange(start?: string | null, end?: string | null) {
  if (!start) return null;
  if (!end || start === end) return start;
  return `${start} ~ ${end}`;
}

function groupIssueRequestsByProduct(items: IssueRequestDto[]): IssueRequestGroup[] {
  const grouped = new Map<string, IssueRequestGroup>();
  items.forEach(item => {
    // 제품 있는 건은 'product:<id>' 로 묶고, 자유 등록 건은 'free:<issueId>' 로 개별 카드 처리.
    const key = item.productId != null ? `product:${item.productId}` : `free:${item.id}`;
    const current = grouped.get(key);
    if (current) {
      current.items.push(item);
      if (compareProductCode(item.productCode, current.labelStart) < 0) {
        current.labelStart = item.productCode;
      }
      if (compareProductCode(item.productCode, current.labelEnd) > 0) {
        current.labelEnd = item.productCode;
      }
      return;
    }
    grouped.set(key, {
      groupKey: key,
      productId: item.productId ?? null,
      // 자유 등록 건은 productName 이 null → freeProductInfo 폴백.
      productName: item.productName ?? item.freeProductInfo ?? '(제품 미지정)',
      customerName: item.customerName ?? '고객사 미지정',
      siteName: item.siteName,
      siteRegion: item.siteRegion,
      labelStart: item.productCode,
      labelEnd: item.productCode,
      systemSerialNo: item.systemSerialNo,
      items: [item],
    });
  });

  return [...grouped.values()].map(group => ({
    ...group,
    // 정렬: 활성(OPEN) 먼저 → 그 안에서 createdAt 최신순. 해결(DONE)은 아래로 내린다.
    items: group.items.sort((left, right) => {
      const leftDone = left.status === 'DONE' ? 1 : 0;
      const rightDone = right.status === 'DONE' ? 1 : 0;
      if (leftDone !== rightDone) return leftDone - rightDone;
      return (right.createdAt ?? '').localeCompare(left.createdAt ?? '');
    }),
  }));
}

export function IssueManagementView({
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
  // 외부(내 일정 TimeTree→이슈 접수)에서 폼을 미리 채워 열 때의 시드값. (AsManagementView 미러)
  initialForm?: Partial<IssueFormState>;
  onPrefillConsumed?: () => void;
  // 외부(활동 기록 행 클릭)에서 특정 이슈 건 상세를 자동으로 열 때의 신호. (AsManagementView 미러)
  focusItem?: { id: number; nonce: number };
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | IssueStatus>('OPEN');
  const [results, setResults] = useState<IssueRequestDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  // 상세창을 동시에 여러 개 띄울 수 있게 배열로 관리. 배열 뒤쪽일수록 위(zIndex↑)에 쌓인다.
  const [openIssueList, setOpenIssueList] = useState<IssueRequestDto[]>([]);
  const openDetail = (issue: IssueRequestDto) =>
    setOpenIssueList(prev => [...prev.filter(x => x.id !== issue.id), issue]);
  const closeDetail = (id: number) =>
    setOpenIssueList(prev => prev.filter(x => x.id !== id));
  const focusDetail = (id: number) =>
    setOpenIssueList(prev => {
      if (prev[prev.length - 1]?.id === id) return prev;
      const target = prev.find(x => x.id === id);
      if (!target) return prev;
      return [...prev.filter(x => x.id !== id), target];
    });
  // 납품 상세(GroupDetailModal) — 한 번에 하나만 띄운다(단일 인스턴스).
  const [openDeliveryRow, setOpenDeliveryRow] = useState<ProductGroupRow | null>(null);
  const handleOpenDelivery = useCallback((issue: IssueRequestDto) => {
    if (issue.customerId == null || !issue.shipDate || !issue.productName) return;
    setOpenDeliveryRow({
      groupId: issue.productId ?? 0,
      productName: issue.productName,
      customerId: issue.customerId,
      customerName: issue.customerName ?? '고객사 미지정',
      siteId: issue.siteId ?? null,
      siteName: issue.siteName ?? null,
      shipDate: issue.shipDate,
      totalQty: 0,
      productCount: 0,
      labelStart: null,
      labelEnd: null,
      status: null,
      additionalAssignees: [],
    });
  }, []);
  // 이슈 등록 폼은 별도 플로팅 컴포넌트(IssueCreateForm)로 분리. 여기선 표시 여부만 관리.
  const [showForm, setShowForm] = useState(false);
  // 외부 prefill(내 일정→이슈 접수) 시드값. 수동 등록 시엔 undefined 로 두어 회귀 방지.
  const [formInitial, setFormInitial] = useState<Partial<IssueFormState> | undefined>(undefined);

  // 외부 prefill 이 들어오면 시드값을 담고 폼을 연다. 소비 후 부모에게 알려 초기화(AsManagementView 미러).
  useEffect(() => {
    if (!initialForm) return;
    setFormInitial(initialForm);
    setShowForm(true);
    onPrefillConsumed?.();
    // initialForm 변화에만 반응.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialForm]);

  const handleSearch = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await searchIssueRequests(apiBaseUrl, searchQuery);
      setResults(data);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '이슈 조회 실패', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, searchQuery, onNotify]);

  useEffect(() => {
    void handleSearch();
  }, []);

  // 활동 기록 → 특정 건 포커스: results 로드 후 해당 건을 찾아 상세 자동 오픈. (AsManagementView 미러)
  const handledFocusNonce = useRef(0);
  useEffect(() => {
    if (!focusItem || focusItem.nonce === handledFocusNonce.current || results.length === 0) return;
    const target = results.find(r => r.id === focusItem.id);
    if (!target) return;
    handledFocusNonce.current = focusItem.nonce;
    setStatusFilter('ALL');
    openDetail(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusItem, results]);

  // 필터 탭 전환 시에만 안 맞는 열린 창을 닫는다. openIssueList 의존성 배제(상태 변경 직후 창 유지).
  useEffect(() => {
    if (statusFilter === 'ALL') return;
    setOpenIssueList(prev => prev.filter(x => x.status === statusFilter));
  }, [statusFilter]);

  // 검색/재로드로 results 가 갱신되면 열린 창의 각 항목도 새 results 의 동일 id 로 동기화.
  useEffect(() => {
    setOpenIssueList(prev =>
      prev
        .map(x => results.find(r => r.id === x.id) ?? null)
        .filter((x): x is IssueRequestDto => x != null),
    );
  }, [results]);

  const handleStatusChange = async (issue: IssueRequestDto, status: IssueStatus) => {
    try {
      const updated = await updateIssueRequest(apiBaseUrl, issue.id, { status });
      setResults(prev => prev.map(r => r.id === updated.id ? updated : r));
      setOpenIssueList(prev => prev.map(x => x.id === updated.id ? updated : x));
      onNotify('상태 변경 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '상태 변경 실패', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('이 이슈 내역을 삭제하시겠습니까?')) return;
    try {
      await deleteIssueRequest(apiBaseUrl, id);
      setResults(prev => prev.filter(r => r.id !== id));
      setOpenIssueList(prev => prev.filter(x => x.id !== id));
      onNotify('삭제 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  const visibleResults = statusFilter === 'ALL'
    ? results
    : results.filter(item => item.status === statusFilter);
  const groupedResults = groupIssueRequestsByProduct(visibleResults);

  return (
    <>
    <div className="as-management-view">
      <div className="as-search-bar">
        <input
          className="text-input"
          placeholder="서버명, 고객사명, 시리얼, 사이트명, 담당자 이름으로 검색"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void handleSearch()}
        />
        <button className="ghost-button is-small" onClick={() => void handleSearch()} disabled={isLoading}>
          {isLoading ? '검색중…' : '검색'}
        </button>
        <button
          className="primary-button is-small"
          onClick={() => { setFormInitial(undefined); setShowForm(true); }}
        >
          + 이슈 등록
        </button>
      </div>

      <div className="as-status-filter issue-status-filter">
        {/* 2단계 상태 — 활성/해결. "활성 N" 을 우선 노출(전체 → 활성 → 해결). */}
        {([
          { value: 'ALL', label: '전체', count: results.length },
          { value: 'OPEN', label: '활성', count: results.filter(item => item.status === 'OPEN').length },
          { value: 'DONE', label: '해결', count: results.filter(item => item.status === 'DONE').length },
        ] as const).map(option => (
          <button
            key={option.value}
            className={`as-status-filter-button ${statusFilter === option.value ? 'is-active' : ''} ${option.value === 'OPEN' ? 'is-open-filter' : ''}`}
            type="button"
            onClick={() => setStatusFilter(option.value as 'ALL' | IssueStatus)}
          >
            <span>{option.label}</span>
            <strong>{option.count}</strong>
          </button>
        ))}
      </div>

      <div className="as-list-panel">
        {visibleResults.length === 0 && !isLoading && (
          <div className="as-empty issue-empty">아직 이슈사항이 없어요.</div>
        )}
        {groupedResults.map(group => {
          const openCount = group.items.filter(item => item.status === 'OPEN').length;
          const doneCount = group.items.filter(item => item.status === 'DONE').length;
          // 제품(시리얼)에 매핑된 그룹이면 제목/시리얼 클릭 → 해당 납품 상세(GroupDetailModal) 열기.
          const first = group.items[0];
          const canOpenDelivery =
            first?.customerId != null && Boolean(first.shipDate) && Boolean(first.productName);
          const openDelivery = () => canOpenDelivery && handleOpenDelivery(first);
          return (
            <div className="as-group-card" key={group.groupKey}>
              <div className="as-group-header">
                <div className="as-group-title">
                  {canOpenDelivery ? (
                    <strong
                      className="as-group-product is-linked"
                      role="button"
                      tabIndex={0}
                      title="납품 상세 보기"
                      onClick={openDelivery}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openDelivery();
                        }
                      }}>
                      {group.productName}
                    </strong>
                  ) : (
                    <strong className="as-group-product">{group.productName}</strong>
                  )}
                  <span className="as-group-org">
                    {group.customerName}
                    {group.siteName ? (
                      <em className="as-row-site"> · {group.siteName}{group.siteRegion ? ` (${group.siteRegion})` : ''}</em>
                    ) : null}
                  </span>
                  {(formatLabelRange(group.labelStart, group.labelEnd) || group.systemSerialNo) && (
                    <div className="as-serial-row">
                      {formatLabelRange(group.labelStart, group.labelEnd) ? (
                        <span
                          className={`as-label-chip${canOpenDelivery ? ' is-linked' : ''}`}
                          title={canOpenDelivery ? '납품 상세 보기' : '사내 S/N(납품 라벨 번호·제품코드)'}
                          role={canOpenDelivery ? 'button' : undefined}
                          tabIndex={canOpenDelivery ? 0 : undefined}
                          onClick={canOpenDelivery ? openDelivery : undefined}
                          onKeyDown={
                            canOpenDelivery
                              ? e => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openDelivery();
                                  }
                                }
                              : undefined
                          }>
                          <span className="as-chip-tag">사내 S/N</span>
                          {formatLabelRange(group.labelStart, group.labelEnd)}
                        </span>
                      ) : null}
                      {group.systemSerialNo && (
                        <span className="as-serial-chip" title="제품 S/N(시스템 시리얼 넘버)">
                          <span className="as-chip-tag">제품 S/N</span>
                          {group.systemSerialNo}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {/* 토스 위계: "활성 N" 을 액센트로 우선 노출, 해결은 무채색 보조. */}
                <div className="as-group-counts issue-group-counts">
                  {openCount > 0 ? (
                    <span className="is-open-count">진행중 {openCount}</span>
                  ) : (
                    <span className="is-all-done">모두 완료</span>
                  )}
                  {doneCount > 0 && <span className="is-done-count">완료 {doneCount}</span>}
                </div>
              </div>
              <div className="as-group-items">
                {group.items.map(issue => (
                  <IssueListRow
                    key={issue.id}
                    issue={issue}
                    isSelected={openIssueList.some(x => x.id === issue.id)}
                    onClick={() => openDetail(issue)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>

      {/* 이슈 등록 — 드래그 가능 + 배경 블러/딤 없는 플로팅 폼. */}
      {showForm && (
        <IssueCreateForm
          apiBaseUrl={apiBaseUrl}
          onNotify={onNotify}
          initialValues={formInitial}
          onClose={() => { setShowForm(false); setFormInitial(undefined); }}
          onCreated={() => {
            setShowForm(false);
            setFormInitial(undefined);
            void handleSearch();
          }}
        />
      )}

      {/* 상세를 드래그 가능한 플로팅 창으로 띄운다(여러 개 동시, 백드롭 없음). */}
      {openIssueList.map((issue, i) => (
        <IssueDetailPanel
          currentUser={currentUser}
          key={issue.id}
          floating
          apiBaseUrl={apiBaseUrl}
          issue={issue}
          index={i}
          zIndex={70 + i}
          onFocus={() => focusDetail(issue.id)}
          onClose={() => closeDetail(issue.id)}
          onOpenDelivery={handleOpenDelivery}
          onStatusChange={handleStatusChange}
          onDelete={handleDelete}
          onPatched={(updated) => {
            setResults(prev => prev.map(r => r.id === updated.id ? updated : r));
            setOpenIssueList(prev => prev.map(x => x.id === updated.id ? updated : x));
          }}
          onNotify={onNotify}
          users={bundle.users ?? []}
        />
      ))}

      {/* 납품 상세 — 이슈 상세 플로팅(zIndex 70+) 보다 위에 오도록 zIndex 80. */}
      {openDeliveryRow && (
        <GroupDetailModal
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          currentUser={currentUser}
          groupRow={openDeliveryRow}
          zIndex={80}
          onClose={() => setOpenDeliveryRow(null)}
          onNotify={onNotify}
          // 납품정보 수정 저장 후 이슈 목록(results)을 즉시 재조회한다. 안 넘기면 저장은 되지만
          // 목록이 stale 로 남아 탭 재진입해야 반영되던 버그(A/S 뷰와 동일 패턴).
          onRefreshList={() => void handleSearch()}
        />
      )}
    </>
  );
}
