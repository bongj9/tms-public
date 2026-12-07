import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  confirmProductDelivered,
  fetchAsRequestAttachmentBlob,
  fetchAsRequestAttachments,
  fetchCustomerContacts,
  fetchSiteContacts,
  searchAsRequests,
  searchIssueRequests,
  updateAsRequest,
  uploadAsRequestAttachment,
} from '../../api';
import { fetchGroupDetail, searchProducts } from '../../api/productQueryApi';
import { AS_SERVICE_TYPE_LABEL, inboundAtLabel } from '../as-management/asListShared';
import { ISSUE_CATEGORY_LABEL } from '../issue-management/issueListShared';
import {
  DELIVERABLE_STATUSES,
  formatDate,
  formatDateTime,
  isDeliverableStatus,
  preDeliveryStageWarning,
  statusLabel,
} from '../../utils/format';
import type {
  AppUserDto,
  AsRequestAttachmentDto,
  AsRequestDto,
  CustomerContactDto,
  IssueRequestDto,
  ProductGroupDetail,
  ProductGroupRow,
  SiteContactDto,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';

// 로컬 오늘 날짜 yyyy-MM-dd (백엔드 shipDate 필터용). new Date().toISOString() 는 UTC 라 KST 자정 근처 오차 → 로컬 조립.
function todayStr(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 모바일 뷰포트(<=768px) 전용 화면. 데스크톱 레이아웃과 완전 분리된 셸.
// 조회는 기존 검색 API 재사용, 쓰기 액션(납품완료·A/S완료·사진첨부)도 데스크톱이 쓰는 API를 그대로 호출한다
// (권한은 백엔드가 강제). 신규 엔드포인트/DTO/타입 없음.

type MobileTab = 'schedule' | 'delivery' | 'as' | 'issue';

// hint 있는 탭만 검색창을 쓴다. schedule(내 일정)은 검색 없이 내 배정 목록.
const TABS: Array<{ key: MobileTab; label: string; hint?: string }> = [
  { key: 'schedule', label: '내 일정' },
  { key: 'delivery', label: '납품이력', hint: '고객사 · SN · 제품명' },
  { key: 'as', label: '기술지원 이력', hint: '증상 · 고객사 · SN' },
  { key: 'issue', label: '이슈 이력', hint: '증상 · 고객사 · SN' },
];

const AS_STATUS_LABEL: Record<AsRequestDto['status'], string> = {
  RECEIVED: '진행중',
  COMPLETED: '완료',
};

const ISSUE_STATUS_LABEL: Record<IssueRequestDto['status'], string> = {
  OPEN: '진행중',
  DONE: '완료',
};

// 검색어 변경 시 300ms 디바운스 후 재조회.
// - enabled: 해당 탭이 활성일 때만 조회(마운트 시 3탭 동시 fetch 방지).
// - searchEmpty: 빈 검색어에도 조회할지. 납품 탭=true(오늘 납품), A/S·이슈=false(입력 전 조회 금지).
function useMobileSearch<T>(
  run: (q: string) => Promise<T[]>,
  onNotify: NotifyHandler,
  failMsg: string,
  opts: { enabled: boolean; searchEmpty: boolean },
) {
  const { enabled, searchEmpty } = opts;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const doSearch = useCallback(
    (q: string) => {
      setLoading(true);
      run(q)
        .then(data => {
          setResults(data);
          setLoaded(true);
        })
        .catch(e => onNotify(e instanceof Error ? e.message : failMsg, 'error'))
        .finally(() => setLoading(false));
    },
    [run, onNotify, failMsg],
  );

  useEffect(() => {
    if (!enabled) return;
    // A/S·이슈: 빈 검색어면 조회하지 않고 이전 결과도 비운다(안내 문구만 노출).
    if (!searchEmpty && query.trim() === '') {
      setResults([]);
      setLoaded(false);
      return;
    }
    const timer = window.setTimeout(() => doSearch(query), 300);
    return () => window.clearTimeout(timer);
  }, [enabled, searchEmpty, query, doSearch]);

  // 쓰기 액션 성공 후 현재 검색어 그대로 재조회(목록 자동 갱신용).
  const reload = useCallback(() => doSearch(query), [doSearch, query]);

  return { query, setQuery, results, loading, loaded, reload };
}

export function MobileShell({
  apiBaseUrl,
  currentUser,
  onNotify,
  onLogout,
}: {
  apiBaseUrl: string;
  currentUser: AppUserDto | null;
  onNotify: NotifyHandler;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<MobileTab>('schedule');
  const myId = currentUser?.id ?? null;
  // 납품 상세 시트로 열린 그룹 행. null 이면 시트 닫힘.
  const [detailRow, setDetailRow] = useState<ProductGroupRow | null>(null);

  // 내 일정 = 나에게 배정된 납품 대상 묶음. MyTasksView.fetchMyInDelivery 와 동일하게 조기 배정
  // (QC대기/QC완료 단계 지정 건)까지 statuses 다중 조회. 외근자가 나갈 건을 카드로 보고 여기서 납품완료 처리.
  const [myDeliveries, setMyDeliveries] = useState<ProductGroupRow[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleLoaded, setScheduleLoaded] = useState(false);
  const reloadSchedule = useCallback(() => {
    if (myId == null) {
      setMyDeliveries([]);
      setScheduleLoaded(true);
      return;
    }
    setScheduleLoading(true);
    searchProducts(apiBaseUrl, {
      page: 0,
      size: 100,
      sort: 'shipDate,desc',
      statuses: DELIVERABLE_STATUSES,
      deliveredById: myId,
    })
      .then(res => {
        setMyDeliveries(res.content ?? []);
        setScheduleLoaded(true);
      })
      .catch(e => onNotify(e instanceof Error ? e.message : '내 일정 조회 실패', 'error'))
      .finally(() => setScheduleLoading(false));
  }, [apiBaseUrl, myId, onNotify]);
  useEffect(() => {
    if (tab === 'schedule') reloadSchedule();
  }, [tab, reloadSchedule]);

  // 각 탭의 fetcher — apiBaseUrl 첫-인자 패턴. useCallback 으로 안정화(디바운스 effect 루프 방지).
  // 납품: 검색어 없으면 오늘(shipDate=오늘) 납품건만. 검색어 있으면 전체 검색.
  const runDelivery = useCallback((q: string) => {
    const trimmed = q.trim();
    // ponytail: 오늘 목록 상한 size 100 — 백엔드 ProductSearchRequest 가 size 를 100 으로 클램프하므로
    // 그 이상 요청해도 조용히 잘린다. 하루 납품이 100건을 넘으면 페이지네이션 필요.
    const params = trimmed
      ? { q: trimmed, page: 0, size: 30, sort: 'shipDate,desc' }
      : { startDate: todayStr(), endDate: todayStr(), page: 0, size: 100, sort: 'shipDate,desc' };
    return searchProducts(apiBaseUrl, params).then(r => r.content);
  }, [apiBaseUrl]);
  const runAs = useCallback((q: string) => searchAsRequests(apiBaseUrl, q.trim()), [apiBaseUrl]);
  const runIssue = useCallback((q: string) => searchIssueRequests(apiBaseUrl, q.trim()), [apiBaseUrl]);

  const delivery = useMobileSearch<ProductGroupRow>(runDelivery, onNotify, '납품 이력 조회 실패', {
    enabled: tab === 'delivery',
    searchEmpty: true,
  });
  const as = useMobileSearch<AsRequestDto>(runAs, onNotify, '기술지원 이력 조회 실패', {
    enabled: tab === 'as',
    searchEmpty: false,
  });
  const issue = useMobileSearch<IssueRequestDto>(runIssue, onNotify, '이슈 이력 조회 실패', {
    enabled: tab === 'issue',
    searchEmpty: false,
  });

  // 검색 탭(delivery/as/issue)만 검색 상태를 쓴다. schedule 은 검색 없음.
  const search = tab === 'delivery' ? delivery : tab === 'as' ? as : tab === 'issue' ? issue : null;
  const activeTabInfo = TABS.find(t => t.key === tab)!;
  // A/S·이슈 탭에서 검색어가 비어 있으면 입력 안내만(초기 자동 조회 금지).
  const awaitingInput = (tab === 'as' || tab === 'issue') && (search?.query.trim() ?? '') === '';

  return (
    <div className="ms-shell">
      <header className="ms-topbar">
        <span className="ms-brand">TMS</span>
        <span className="ms-topbar-right">
          {currentUser ? <span className="ms-user">{currentUser.userName}</span> : null}
          <button type="button" className="ms-logout" onClick={onLogout}>
            로그아웃
          </button>
        </span>
      </header>

      {search && activeTabInfo.hint ? (
        <div className="ms-search">
          <input
            type="search"
            inputMode="search"
            placeholder={`검색 (${activeTabInfo.hint})`}
            value={search.query}
            onChange={e => search.setQuery(e.target.value)}
          />
        </div>
      ) : null}

      <main className="ms-body">
        {tab === 'schedule' ? (
          <>
            {scheduleLoaded ? (
              <p className="ms-count">
                내 배정 납품 <b>{myDeliveries.length.toLocaleString()}</b>건
              </p>
            ) : null}
            {scheduleLoading ? <p className="ms-loading">불러오는 중…</p> : null}
            {!scheduleLoading && scheduleLoaded && myDeliveries.length === 0 ? (
              <p className="ms-empty">배정된 납품 일정이 없습니다.</p>
            ) : null}
            <div className="ms-list">
              {myDeliveries.map(row => (
                <ScheduleCard key={row.groupId} row={row} onOpen={() => setDetailRow(row)} />
              ))}
            </div>
          </>
        ) : (
          <>
            {/* 납품 탭 헤더: 검색어 없으면 오늘 납품 건수, 있으면 검색 결과 건수. */}
            {tab === 'delivery' && delivery.loaded ? (
              <p className="ms-count">
                {delivery.query.trim() === '' ? '오늘 납품' : '검색 결과'}{' '}
                <b>{delivery.results.length.toLocaleString()}</b>건
              </p>
            ) : null}

            {awaitingInput ? (
              <p className="ms-empty">검색어를 입력하세요.</p>
            ) : (
              <>
                {search?.loading ? <p className="ms-loading">불러오는 중…</p> : null}
                {search && !search.loading && search.loaded && search.results.length === 0 ? (
                  <p className="ms-empty">검색 조건에 맞는 결과가 없습니다.</p>
                ) : null}
                <div className="ms-list">
                  {tab === 'delivery'
                    ? delivery.results.map(row => (
                        <DeliveryCard key={row.groupId} row={row} onOpen={() => setDetailRow(row)} />
                      ))
                    : null}
                  {tab === 'as'
                    ? as.results.map(item => (
                        <AsCard
                          key={item.id}
                          item={item}
                          apiBaseUrl={apiBaseUrl}
                          onNotify={onNotify}
                          onCompleted={() => as.reload()}
                        />
                      ))
                    : null}
                  {tab === 'issue'
                    ? issue.results.map(item => <IssueCard key={item.id} item={item} />)
                    : null}
                </div>
              </>
            )}
          </>
        )}
      </main>

      {detailRow ? (
        <DeliverySheet
          apiBaseUrl={apiBaseUrl}
          row={detailRow}
          currentUser={currentUser}
          onClose={() => setDetailRow(null)}
          onNotify={onNotify}
          onCompleted={() => {
            reloadSchedule();
            delivery.reload();
          }}
        />
      ) : null}

      <nav className="ms-tabbar" role="tablist" aria-label="모바일 조회 탭">
        {TABS.map(t => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`ms-tab ${tab === t.key ? 'is-active' : ''}`}
            onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

// ── 카드 컴포넌트 (각자 아코디언 open 상태를 로컬로 소유) ─────────────────────

function Row({ label, value }: { label: string; value: ReactNode }) {
  if (value == null || value === '') return null;
  return (
    <div className="ms-field">
      <span className="ms-field-label">{label}</span>
      <span className="ms-field-value">{value}</span>
    </div>
  );
}

function Card({
  title,
  sub,
  statusText,
  statusTone,
  summary,
  detail,
}: {
  title: ReactNode;
  sub?: ReactNode;
  statusText: string;
  statusTone: 'default' | 'done' | 'bad';
  summary: ReactNode;
  detail: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className={`ms-card ${open ? 'is-open' : ''}`}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onClick={() => setOpen(o => !o)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setOpen(o => !o);
        }
      }}>
      <div className="ms-card-head">
        <span className="ms-card-title">{title}</span>
        <span className={`ms-status is-${statusTone}`}>{statusText}</span>
      </div>
      {sub ? <div className="ms-card-sub">{sub}</div> : null}
      <div className="ms-card-fields">{summary}</div>
      {open ? <div className="ms-card-detail">{detail}</div> : null}
    </div>
  );
}

function deliveryTone(status: string): 'default' | 'done' | 'bad' {
  return status === 'FAILED' ? 'bad' : status === 'DELIVERED' ? 'done' : 'default';
}

// 내 일정 카드 — 배정된 납품중 건. 납품일이 오늘이면 "오늘" 칩으로 강조. 탭 → 상세 시트.
function ScheduleCard({ row, onOpen }: { row: ProductGroupRow; onOpen: () => void }) {
  const isToday = row.deliveryScheduledDate === todayStr();
  return (
    <div
      className="ms-card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}>
      <div className="ms-card-head">
        <span className="ms-card-title">{row.customerName}</span>
        {/* 단계 칩은 항상 표시 — 조기 배정(QC대기/QC완료) 건이 오늘 납품이어도 아직 QC 전임을 인지시킨다. */}
        <span className="ms-status is-default">{statusLabel(row.status ?? '')}</span>
        {isToday ? <span className="ms-status is-today">오늘</span> : null}
      </div>
      <div className="ms-card-sub">
        {row.productName}
        {row.siteName ? ` · ${row.siteName}` : ''}
      </div>
      <div className="ms-card-fields">
        <Row label="납품일" value={row.deliveryScheduledDate ?? '-'} />
        <Row label="수량" value={`${row.totalQty.toLocaleString()}대`} />
        <Row label="생산일" value={row.shipDate ?? '-'} />
      </div>
    </div>
  );
}

// 연락처 한 줄 — 번호 있으면 원탭 전화(tel:). tel 스킴은 숫자/+만 허용해 공백·하이픈 제거.
function ContactRow({
  kind,
  name,
  position,
  phone,
}: {
  kind: string;
  name: string;
  position?: string | null;
  phone?: string | null;
}) {
  return (
    <li className="ms-contact-row">
      <span className="ms-contact-kind">{kind}</span>
      <span className="ms-contact-name">
        {name}
        {position ? ` · ${position}` : ''}
      </span>
      {phone && phone.trim() ? (
        <a className="ms-contact-tel" href={`tel:${phone.replace(/[^0-9+]/g, '')}`}>
          {phone}
        </a>
      ) : (
        <span className="ms-contact-nophone">번호 없음</span>
      )}
    </li>
  );
}

// 납품 카드 — 탭하면 아코디언이 아니라 풀스크린 상세 시트를 연다(onOpen).
function DeliveryCard({ row, onOpen }: { row: ProductGroupRow; onOpen: () => void }) {
  const status = row.status ?? '';
  return (
    <div
      className="ms-card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}>
      <div className="ms-card-head">
        <span className="ms-card-title">{row.customerName}</span>
        <span className={`ms-status is-${deliveryTone(status)}`}>{statusLabel(status)}</span>
      </div>
      <div className="ms-card-sub">
        {row.productName}
        {row.siteName ? ` · ${row.siteName}` : ''}
      </div>
      <div className="ms-card-fields">
        <Row label="수량" value={`${row.totalQty.toLocaleString()}대`} />
        <Row label="생산일" value={row.shipDate ?? '-'} />
        <Row label="납품일" value={row.deliveryScheduledDate ?? '-'} />
      </div>
    </div>
  );
}

// 납품 상세 시트 — 데스크톱 GroupDetailModal 과 동일한 fetchGroupDetail(그룹 상세 API) 재사용.
// 조회 + 연락처(원탭 전화) + 납품완료 처리(본인 배정 건). 납품완료는 데스크톱과 동일하게
// fetchGroupDetail 라벨 → confirmProductDelivered 병렬(MyTasksView.handleConfirmDelivered 미러).
function DeliverySheet({
  apiBaseUrl,
  row,
  currentUser,
  onClose,
  onNotify,
  onCompleted,
}: {
  apiBaseUrl: string;
  row: ProductGroupRow;
  currentUser: AppUserDto | null;
  onClose: () => void;
  onNotify: NotifyHandler;
  onCompleted: () => void;
}) {
  const [detail, setDetail] = useState<ProductGroupDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [siteContacts, setSiteContacts] = useState<SiteContactDto[]>([]);
  const [customerContacts, setCustomerContacts] = useState<CustomerContactDto[]>([]);

  useEffect(() => {
    if (row.customerId == null || !row.shipDate) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchGroupDetail(apiBaseUrl, row.customerId, row.shipDate, row.productName, row.siteId)
      .then(setDetail)
      .catch(e => onNotify(e instanceof Error ? e.message : '납품 상세 조회 실패', 'error'))
      .finally(() => setLoading(false));
  }, [apiBaseUrl, row, onNotify]);

  // 연락처 — 로드 실패는 시트를 막지 않고 해당 목록만 비워둔다(allSettled).
  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      row.siteId != null ? fetchSiteContacts(apiBaseUrl, row.siteId) : Promise.resolve([]),
      row.customerId != null
        ? fetchCustomerContacts(apiBaseUrl, row.customerId)
        : Promise.resolve([]),
    ]).then(([s, c]) => {
      if (cancelled) return;
      if (s.status === 'fulfilled') setSiteContacts(s.value as SiteContactDto[]);
      if (c.status === 'fulfilled') setCustomerContacts(c.value as CustomerContactDto[]);
    });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, row.siteId, row.customerId]);

  const myId = currentUser?.id ?? null;
  // 납품완료 노출 조건 — 납품완료 가능 단계(조기 배정 포함) & 본인이 주담당 또는 추가담당. (백엔드도 강제하지만 프론트에서도 정확히)
  const canComplete =
    isDeliverableStatus(row.status) &&
    myId != null &&
    (row.deliveredById === myId || row.additionalAssignees.some(a => a.id === myId));

  const handleComplete = async () => {
    if (!detail) return;
    if (
      !window.confirm(
        `${preDeliveryStageWarning(row.status)}${row.customerName} · ${row.productName} ${row.totalQty.toLocaleString()}대를 납품완료로 처리할까요?`,
      )
    )
      return;
    setCompleting(true);
    try {
      const results = await Promise.allSettled(
        detail.labels.map(l => confirmProductDelivered(apiBaseUrl, l.productId)),
      );
      const failed = results.filter(r => r.status === 'rejected');
      if (failed.length > 0) {
        const reason = (failed[0] as PromiseRejectedResult).reason;
        onNotify(reason instanceof Error ? reason.message : `${failed.length}건 처리 실패`, 'error');
        // 부분 성공분(이미 DELIVERED)을 반영하도록 목록 재조회. 시트는 열어두고 그룹 상세도 재조회해
        // 옛 상태(재시도 시 완료 라벨 재실패)를 없앤다. 데스크톱 MyTasksView 실패 분기와 동일 재동기화.
        onCompleted();
        if (row.customerId != null && row.shipDate) {
          fetchGroupDetail(apiBaseUrl, row.customerId, row.shipDate, row.productName, row.siteId)
            .then(setDetail)
            .catch(() => {});
        }
      } else {
        onNotify('납품완료로 처리되었습니다.', 'success');
        onCompleted();
        onClose();
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '납품완료 처리 실패', 'error');
    } finally {
      setCompleting(false);
    }
  };

  const status = row.status ?? '';
  // 누가 뭘 언제 — 조립 → QC → 납품 순(생산 흐름 = 시간 순). 사람/날짜 둘 다 없는 단계는 생략.
  // ponytail: 고정 순서. 데이터가 시간 역전되면 when 기준 정렬 필요.
  const steps = detail
    ? [
        { label: '조립', who: detail.assembleUserName, when: detail.assembledAt },
        { label: 'QC', who: detail.qcUserName, when: detail.qcConfirmedAt },
        {
          label: '납품',
          who: detail.deliveredByShipping ? '탁송(업체 직접 발송)' : detail.deliveredByName,
          when: detail.shipDate,
        },
      ].filter(s => s.who || s.when)
    : [];

  return (
    <div className="ms-sheet" role="dialog" aria-modal="true" aria-label="납품 상세">
      <header className="ms-sheet-head">
        <button type="button" className="ms-sheet-close" onClick={onClose} aria-label="뒤로가기">
          ← 뒤로
        </button>
        <span className={`ms-status is-${deliveryTone(status)}`}>{statusLabel(status)}</span>
      </header>

      <div className="ms-sheet-body">
        <div className="ms-sheet-title">
          <strong>{row.customerName}</strong>
          <span>{row.productName}</span>
          <small>
            {row.siteName || '납품지역 미지정'}
            {row.shipDate ? ` · 생산일 ${row.shipDate}` : ''}
            {` · ${row.totalQty.toLocaleString()}대`}
          </small>
        </div>

        {loading ? <p className="ms-loading">불러오는 중…</p> : null}
        {!loading && !detail ? <p className="ms-empty">상세 정보를 불러올 수 없습니다.</p> : null}

        {detail ? (
          <>
            {steps.length > 0 ? (
              <section className="ms-sheet-section">
                <h4>진행 내역</h4>
                <ol className="ms-timeline">
                  {steps.map(s => (
                    <li key={s.label} className="ms-timeline-step">
                      <span className="ms-timeline-label">{s.label}</span>
                      <span className="ms-timeline-who">{s.who ?? '-'}</span>
                      <span className="ms-timeline-when">
                        {s.when
                          ? s.when.length > 10
                            ? formatDateTime(s.when)
                            : formatDate(s.when)
                          : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            <section className="ms-sheet-section">
              <h4>서버 스펙 (대표 구성)</h4>
              {detail.representativeBom.length > 0 ? (
                <ul className="ms-spec-list">
                  {detail.representativeBom.map(part => (
                    <li key={part.productPartId} className="ms-spec-row">
                      <span className="ms-spec-cat">{part.category}</span>
                      <span className="ms-spec-name">{part.partName}</span>
                      <span className="ms-spec-qty">×{part.quantity}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ms-empty">등록된 부품 구성이 없습니다.</p>
              )}
              {(detail.specVariantCount ?? 0) > 1 ? (
                <small className="ms-spec-note">
                  ※ 그룹 내 {detail.specVariantCount}종의 사양 혼재 — 대표 구성만 표시
                </small>
              ) : null}
            </section>

            <section className="ms-sheet-section">
              <h4>시리얼 ({detail.labels.length.toLocaleString()}건)</h4>
              <ul className="ms-serial-list">
                {detail.labels.map(l => (
                  <li key={l.productId} className="ms-serial-row">
                    <span className="ms-serial-code">
                      {l.productCode ?? (l.isDirectDelivery ? '부품 직접 납품' : '-')}
                    </span>
                    <span className="ms-serial-sn">{l.systemSerialNo ?? ''}</span>
                    {l.isAdditional ? <span className="ms-serial-tag">추가</span> : null}
                  </li>
                ))}
              </ul>
            </section>

            {detail.salesOwnerName ? (
              <section className="ms-sheet-section">
                <h4>영업 담당</h4>
                <p className="ms-field-value">{detail.salesOwnerName}</p>
              </section>
            ) : null}

            {detail.memo ? (
              <section className="ms-sheet-section">
                <h4>메모</h4>
                <p className="ms-field-value">{detail.memo}</p>
              </section>
            ) : null}
          </>
        ) : null}

        {/* 연락처 — 그룹 상세와 독립(로드 실패 시 조용히 생략). 번호는 원탭 전화. */}
        {siteContacts.length + customerContacts.length > 0 ? (
          <section className="ms-sheet-section">
            <h4>연락처</h4>
            <ul className="ms-contact-list">
              {siteContacts.map(c => (
                <ContactRow
                  key={`s-${c.id}`}
                  kind="현장"
                  name={c.contactName}
                  position={c.position}
                  phone={c.phoneNumber}
                />
              ))}
              {customerContacts.map(c => (
                <ContactRow
                  key={`c-${c.id}`}
                  kind="고객사"
                  name={c.contactName}
                  position={c.position}
                  phone={c.phoneNumber}
                />
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      {/* 납품완료 — 본인 배정 & IN_DELIVERY 일 때만. 상세 로드 후에만(라벨 필요) 활성. */}
      {canComplete && detail ? (
        <div className="ms-sheet-action">
          <button
            type="button"
            className="ms-action-btn"
            disabled={completing}
            onClick={() => void handleComplete()}>
            {completing ? '처리 중…' : '납품완료 처리'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function AsCard({
  item,
  apiBaseUrl,
  onNotify,
  onCompleted,
}: {
  item: AsRequestDto;
  apiBaseUrl: string;
  onNotify: NotifyHandler;
  onCompleted: () => void;
}) {
  const productText = item.productName ?? item.freeProductInfo ?? '제품 미지정';
  const createdDate = item.createdAt?.slice(0, 10) ?? '-';
  return (
    <Card
      title={item.issueSummary}
      sub={
        <>
          {productText}
          {item.customerName ? ` · ${item.customerName}` : ''}
          {item.siteName ? ` · ${item.siteName}` : ''}
        </>
      }
      statusText={AS_STATUS_LABEL[item.status]}
      statusTone={item.status === 'COMPLETED' ? 'done' : 'default'}
      summary={
        <>
          <Row label="처리 담당자" value={item.handledByName} />
          <Row
            label="지원 유형"
            value={item.serviceType ? AS_SERVICE_TYPE_LABEL[item.serviceType] : '-'}
          />
          <Row label="접수일" value={createdDate} />
        </>
      }
      detail={
        <>
          <Row label="SN" value={item.systemSerialNo ?? item.productCode ?? '-'} />
          <Row label={inboundAtLabel(item.serviceType)} value={item.inboundAt?.slice(0, 10) ?? null} />
          <Row label="방문일" value={item.visitDate ?? null} />
          <Row label="완료일" value={item.resolvedAt?.slice(0, 10) ?? null} />
          <Row label="영업 담당자" value={item.salesUserName ?? null} />
          <Row
            label="추가 담당자"
            value={
              item.additionalHandlers.length > 0
                ? item.additionalHandlers.map(h => h.userName).join(', ')
                : null
            }
          />
          <Row label="작업 내용" value={item.workReport ?? null} />
          {/* 아코디언이 열렸을 때만 마운트 → 훅/첨부 로드는 열람 시에만 실행. */}
          <AsActions
            item={item}
            apiBaseUrl={apiBaseUrl}
            onNotify={onNotify}
            onCompleted={onCompleted}
          />
        </>
      }
    />
  );
}

// A/S 처리완료 + 현장 사진 첨부 — 카드 상세(아코디언 열림) 안에서만 마운트.
// 완료: updateAsRequest(status COMPLETED [+ workReport]). 첨부: 기존 A/S 첨부 API 재사용(최대 10MB 이미지).
function AsActions({
  item,
  apiBaseUrl,
  onNotify,
  onCompleted,
}: {
  item: AsRequestDto;
  apiBaseUrl: string;
  onNotify: NotifyHandler;
  onCompleted: () => void;
}) {
  const [workReport, setWorkReport] = useState('');
  const [completing, setCompleting] = useState(false);
  const [attachments, setAttachments] = useState<AsRequestAttachmentDto[]>([]);
  const [previews, setPreviews] = useState<Record<number, string>>({});
  const [uploading, setUploading] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const previewsRef = useRef<Record<number, string>>({});

  // 첨부 목록 + 이미지 blob → objectURL. AsDetailPanel.loadAttachments 미러(오브젝트URL 정리 포함).
  const loadAttachments = useCallback(async () => {
    try {
      const items = await fetchAsRequestAttachments(apiBaseUrl, item.id);
      const entries = await Promise.all(
        items.map(async a => {
          try {
            const blob = await fetchAsRequestAttachmentBlob(apiBaseUrl, a.id);
            return [a.id, URL.createObjectURL(blob)] as const;
          } catch {
            return [a.id, ''] as const;
          }
        }),
      );
      const next: Record<number, string> = {};
      entries.forEach(([id, url]) => {
        if (url) next[id] = url;
      });
      Object.values(previewsRef.current).forEach(u => URL.revokeObjectURL(u));
      previewsRef.current = next;
      setAttachments(items);
      setPreviews(next);
    } catch {
      /* 첨부 로드 실패는 조용히 무시(본 흐름 차단 안 함). */
    }
  }, [apiBaseUrl, item.id]);

  useEffect(() => {
    void loadAttachments();
    return () => {
      Object.values(previewsRef.current).forEach(u => URL.revokeObjectURL(u));
      previewsRef.current = {};
    };
  }, [loadAttachments]);

  const handleComplete = async () => {
    if (!window.confirm('이 기술지원을 처리완료로 변경할까요?')) return;
    setCompleting(true);
    try {
      await updateAsRequest(apiBaseUrl, item.id, {
        status: 'COMPLETED',
        ...(workReport.trim() ? { workReport: workReport.trim() } : {}),
      });
      onNotify('기술지원 처리완료', 'success');
      onCompleted();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '기술지원 처리완료 실패', 'error');
    } finally {
      setCompleting(false);
    }
  };

  const handleUpload = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    setUploading(true);
    // 파일별 개별 try/catch — 중간 실패가 루프를 끊지 않게 하고, 성공분은 항상 화면에 반영한다.
    const failed: string[] = [];
    for (const file of list) {
      try {
        await uploadAsRequestAttachment(apiBaseUrl, item.id, file);
      } catch {
        failed.push(file.name);
      }
    }
    await loadAttachments();
    setUploading(false);
    if (failed.length === 0) {
      onNotify('사진 업로드 완료', 'success');
    } else {
      onNotify(`업로드 실패: ${failed.join(', ')}`, 'error');
    }
  };

  const canComplete = item.status === 'RECEIVED';

  return (
    <div
      className="ms-as-actions"
      onClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}>
      {/* 사진 첨부 */}
      <div className="ms-as-photos">
        <div className="ms-as-photos-head">
          <span>현장 사진 ({attachments.length})</span>
          <label className={`ms-photo-add${uploading ? ' is-disabled' : ''}`}>
            {uploading ? '업로드중…' : '+ 사진'}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploading}
              onChange={e => {
                void handleUpload(e.target.files);
                e.currentTarget.value = '';
              }}
            />
          </label>
        </div>
        {attachments.length > 0 ? (
          <div className="ms-photo-grid">
            {attachments.map(a =>
              previews[a.id] ? (
                <button
                  key={a.id}
                  type="button"
                  className="ms-photo-thumb"
                  onClick={() => setViewer(previews[a.id])}
                  title={a.originalFileName}>
                  <img src={previews[a.id]} alt={a.originalFileName} />
                </button>
              ) : (
                <span key={a.id} className="ms-photo-thumb is-empty">
                  미리보기 없음
                </span>
              ),
            )}
          </div>
        ) : null}
        <small className="ms-photo-hint">최대 10MB 이미지</small>
      </div>

      {/* 처리완료 — RECEIVED 일 때만. 작업내용은 선택 입력. */}
      {canComplete ? (
        <div className="ms-as-complete">
          <textarea
            className="ms-as-report"
            rows={2}
            placeholder="작업 내용 (선택)"
            value={workReport}
            onChange={e => setWorkReport(e.target.value)}
          />
          <button
            type="button"
            className="ms-action-btn"
            disabled={completing}
            onClick={() => void handleComplete()}>
            {completing ? '처리 중…' : '처리완료'}
          </button>
        </div>
      ) : null}

      {viewer ? (
        <div className="ms-photo-viewer" role="dialog" aria-modal="true" onClick={() => setViewer(null)}>
          <img src={viewer} alt="첨부 사진" />
        </div>
      ) : null}
    </div>
  );
}

function IssueCard({ item }: { item: IssueRequestDto }) {
  const productText = item.productName ?? item.freeProductInfo ?? '제품 미지정';
  const dateText = (item.issueDate ?? item.createdAt)?.slice(0, 10) ?? '-';
  return (
    <Card
      title={item.issueSummary}
      sub={
        <>
          {item.category ? `[${ISSUE_CATEGORY_LABEL[item.category]}] ` : ''}
          {productText}
          {item.customerName ? ` · ${item.customerName}` : ''}
        </>
      }
      statusText={ISSUE_STATUS_LABEL[item.status]}
      statusTone={item.status === 'DONE' ? 'done' : 'default'}
      summary={
        <>
          <Row label="처리 담당자" value={item.handledByName ?? '-'} />
          <Row label="등록일" value={dateText} />
          <Row label="분류" value={item.category ? ISSUE_CATEGORY_LABEL[item.category] : null} />
        </>
      }
      detail={
        <>
          <Row label="SN" value={item.systemSerialNo ?? item.productCode ?? '-'} />
          <Row label="납품지역" value={item.siteName ?? null} />
          <Row label="완료일" value={item.resolvedAt?.slice(0, 10) ?? null} />
          <Row label="영업 담당자" value={item.salesUserName ?? null} />
          <Row
            label="추가 담당자"
            value={
              item.additionalHandlers.length > 0
                ? item.additionalHandlers.map(h => h.userName).join(', ')
                : null
            }
          />
          <Row label="작업 내용" value={item.workReport ?? null} />
        </>
      }
    />
  );
}
