import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';

import { fetchActivityLogs } from '../../api';
import type { ActivityLogDto, AppUserDto } from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';

const PAGE_SIZE = 30;

// Date → 'yyyy-MM-dd'(로컬). toISOString()은 UTC 라 자정 전후 하루가 밀려 쓰지 않는다.
function toDateInput(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 현재 from~to 가 해당 빠른 기간(오늘 기준)과 정확히 일치하는지 — 세그먼트 활성 표시용.
function isQuickRange(unit: 'day' | 'week' | 'month', from: string, to: string) {
  const today = new Date();
  const start = new Date(today);
  if (unit === 'week') start.setDate(start.getDate() - 7);
  if (unit === 'month') start.setMonth(start.getMonth() - 1);
  return from === toDateInput(start) && to === toDateInput(today);
}

// action(ActivityAction enum) 별 한글 라벨 — 뱃지 텍스트. 미정의 값은 원문 노출(안전한 폴백).
const ACTION_LABEL: Record<string, string> = {
  PRODUCT_CREATED: '제품 등록',
  PRODUCT_CANCELED: '제품 취소',
  PRODUCT_DELIVERED: '납품 완료',
  DELIVERY_ASSIGNED: '납품 배정',
  AS_CREATED: '기술지원 등록',
  AS_STATUS_CHANGED: '기술지원 상태변경',
  AS_DELETED: '기술지원 삭제',
  ISSUE_CREATED: '이슈 등록',
  ISSUE_STATUS_CHANGED: '이슈 상태변경',
  ISSUE_DELETED: '이슈 삭제',
};

// 동작 그룹 필터 — 10가지 액션을 업무 단위로 묶은 것. actions 가 빈 배열이면 '전체'.
// 백엔드가 IN 조건으로 걸러주므로 페이징·건수가 필터 결과 기준으로 맞는다.
const ACTION_GROUPS: { key: string; label: string; actions: string[] }[] = [
  { key: 'all', label: '전체', actions: [] },
  // 제품(등록·취소)과 납품(완료·배정)은 담당도 시점도 달라 그룹을 나눈다.
  { key: 'product', label: '제품', actions: ['PRODUCT_CREATED', 'PRODUCT_CANCELED'] },
  { key: 'delivery', label: '납품', actions: ['PRODUCT_DELIVERED', 'DELIVERY_ASSIGNED'] },
  { key: 'as', label: '기술지원', actions: ['AS_CREATED', 'AS_STATUS_CHANGED', 'AS_DELETED'] },
  { key: 'issue', label: '이슈', actions: ['ISSUE_CREATED', 'ISSUE_STATUS_CHANGED', 'ISSUE_DELETED'] },
];

// 현재 선택된 필터가 이 그룹과 정확히 같은 집합인지 — 그룹 칩 활성 표시용.
// 뱃지 클릭으로 단일 액션만 골라둔 상태에서는 어느 그룹도 활성이 아니다.
function isGroupActive(groupActions: string[], selected: string[]) {
  return groupActions.length === selected.length && groupActions.every(a => selected.includes(a));
}

// 뱃지 톤 — 생성/변경/삭제 대략 3계열. 톤은 기존 로그인 뱃지 팔레트(테마 토큰) 재사용.
function badgeStyle(action: string): CSSProperties {
  const tone = action.endsWith('_DELETED') || action.endsWith('_CANCELED')
    ? { bg: 'var(--v2-danger-soft, #fdecec)', fg: 'var(--v2-danger, #c0392b)' }
    : action.endsWith('_CREATED')
      ? { bg: 'var(--v2-blue-soft)', fg: 'var(--v2-blue)' }
      : { bg: 'var(--v2-line-1, #eef0f3)', fg: 'var(--v2-ink-2)' };
  return {
    padding: '2px 9px',
    borderRadius: 999,
    background: tone.bg,
    color: tone.fg,
    fontSize: 11.5,
    fontWeight: 700,
    whiteSpace: 'nowrap',
    flexShrink: 0,
  };
}

// 활동 기록(ADMIN 전용) — 시간 · 사용자 · 무엇을 했는지 한 줄씩 최신순.
// 백엔드가 created_at 내림차순으로 PageResponse 를 내려주므로 프론트 재정렬 불필요.
// 사용자 필터는 bundle.users 재사용(드롭다운), 기간은 네이티브 date input, 페이징은 "더 보기" 누적.
export function ActivityLogView({
  apiBaseUrl,
  users,
  onNotify,
  onOpenTarget,
}: {
  apiBaseUrl: string;
  users: AppUserDto[];
  onNotify: NotifyHandler;
  // 행 클릭 → 기록 대상으로 이동(제품=납품 상세 모달, A/S·이슈=해당 탭 + 상세 오픈). App 이 라우팅.
  onOpenTarget: (linkType: string, linkRef: string) => void;
}) {
  const [logs, setLogs] = useState<ActivityLogDto[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 필터. actorId 는 '' = 전체. 기간 기본값은 오늘 하루.
  const [actorId, setActorId] = useState<string>('');
  const [from, setFrom] = useState<string>(() => toDateInput(new Date()));
  const [to, setTo] = useState<string>(() => toDateInput(new Date()));
  // 동작 필터. 빈 배열 = 전체. 그룹 칩은 여러 액션을, 표의 뱃지 클릭은 한 액션만 담는다.
  const [actionFilter, setActionFilter] = useState<string[]>([]);

  // 빠른 기간 — 오늘 기준 지난 N일/개월을 from~to 로 세팅.
  const setQuickRange = (unit: 'day' | 'week' | 'month') => {
    const today = new Date();
    const start = new Date(today);
    if (unit === 'week') start.setDate(start.getDate() - 7);
    if (unit === 'month') start.setMonth(start.getMonth() - 1);
    setFrom(toDateInput(start));
    setTo(toDateInput(today));
  };

  // 필터가 바뀌면 첫 페이지부터 다시. append=true 면 기존 목록 뒤에 이어붙인다(더 보기).
  const load = useCallback(
    async (nextPage: number, append: boolean) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchActivityLogs(apiBaseUrl, {
          actorId: actorId ? Number(actorId) : undefined,
          from: from || undefined,
          to: to || undefined,
          actions: actionFilter.length > 0 ? actionFilter : undefined,
          page: nextPage,
          size: PAGE_SIZE,
        });
        setTotalPages(res.totalPages);
        setPage(res.page);
        setLogs(prev => (append ? [...prev, ...res.content] : res.content));
      } catch (err) {
        const message =
          err instanceof Error ? `활동 기록 조회 실패: ${err.message}` : '활동 기록 조회 중 오류가 발생했습니다.';
        setError(message);
        onNotify(message, 'error');
      } finally {
        setIsLoading(false);
      }
    },
    [apiBaseUrl, actorId, from, to, actionFilter, onNotify],
  );

  useEffect(() => {
    void load(0, false);
  }, [load]);

  // 드롭다운용 사용자 목록 — id 있는 사용자만, 이름 오름차순.
  const actorOptions = useMemo(
    () =>
      users
        .filter(u => u.id != null)
        .slice()
        .sort((a, b) => a.userName.localeCompare(b.userName, 'ko')),
    [users],
  );

  const hasMore = page + 1 < totalPages;

  return (
    <section className="part-registry-layout">
      <article className="panel user-registry-panel">
        <div className="panel-heading">
          <div>
            <h3>활동 기록</h3>
          </div>
          <div className="summary-badge">{logs.length}건</div>
        </div>

        {/* 필터 행 — 사용자 드롭다운 + 기간(네이티브 date). */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '0 0 16px' }}>
          <select
            value={actorId}
            onChange={e => setActorId(e.target.value)}
            aria-label="사용자 필터"
            style={{ width: 180, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--v2-line-2)', fontSize: 13 }}>
            <option value="">전체 사용자</option>
            {actorOptions.map(u => (
              <option key={u.id} value={String(u.id)}>
                {u.userName}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={from}
            max={to || '9999-12-31'}
            onChange={e => setFrom(e.target.value)}
            aria-label="시작일"
            style={{ width: 150, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--v2-line-2)', fontSize: 13 }}
          />
          <span style={{ color: 'var(--v2-ink-2)' }}>~</span>
          <input
            type="date" max="9999-12-31"
            value={to}
            min={from || undefined}
            onChange={e => setTo(e.target.value)}
            aria-label="종료일"
            style={{ width: 150, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--v2-line-2)', fontSize: 13 }}
          />
          {/* 빠른 기간 — 오늘 / 1주일 / 1개월 (오늘 기준 소급). 팀 현황의 세그먼트 칩 톤 재사용. */}
          <div className="roster-seg" role="group" aria-label="빠른 기간">
            {(['day', 'week', 'month'] as const).map(unit => (
              <button
                key={unit}
                type="button"
                className={`roster-seg-btn${isQuickRange(unit, from, to) ? ' is-active' : ''}`}
                onClick={() => setQuickRange(unit)}>
                {unit === 'day' ? '오늘' : unit === 'week' ? '1주일' : '1개월'}
              </button>
            ))}
          </div>
        </div>

        {/* 동작 필터 — 그룹 칩(전체/제품·납품/A/S/이슈). 표의 뱃지를 눌러 단일 액션으로 좁힌
            상태에서는 어느 그룹 칩도 활성이 아니며, 옆에 해제 버튼이 뜬다. */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '0 0 16px' }}>
          <div className="roster-seg" role="group" aria-label="동작 필터">
            {ACTION_GROUPS.map(group => (
              <button
                key={group.key}
                type="button"
                className={`roster-seg-btn${isGroupActive(group.actions, actionFilter) ? ' is-active' : ''}`}
                onClick={() => setActionFilter(group.actions)}>
                {group.label}
              </button>
            ))}
          </div>
          {actionFilter.length === 1 ? (
            <button
              type="button"
              className="activity-filter-chip"
              title="누르면 동작 필터를 해제합니다"
              onClick={() => setActionFilter([])}>
              {ACTION_LABEL[actionFilter[0]] ?? actionFilter[0]}
              <span aria-hidden>✕</span>
            </button>
          ) : null}
        </div>

        {/* ERP식 로그 테이블 — 일시 | 사용자 | 동작 | 내용. 기존 고객사 목록 테이블 톤 재사용. */}
        <div className="customer-list-table-wrap">
          {logs.length === 0 && !isLoading ? (
            <div className="customer-list-empty">{error ?? '표시할 활동 기록이 없습니다.'}</div>
          ) : (
            <table className="customer-list-table activity-log-table">
              <thead>
                <tr>
                  <th style={{ width: 150 }}>일시</th>
                  <th style={{ width: 110 }}>사용자</th>
                  <th style={{ width: 120 }}>동작</th>
                  <th>내용</th>
                </tr>
              </thead>
              <tbody>
                {logs.map(log => {
                  const clickable = log.linkType != null && log.linkRef != null;
                  return (
                    <tr
                      key={log.id}
                      className={clickable ? 'activity-log-row is-clickable' : 'activity-log-row'}
                      title={clickable ? '클릭하면 해당 기록 대상으로 이동합니다' : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={clickable ? () => onOpenTarget(log.linkType!, log.linkRef!) : undefined}
                      onKeyDown={
                        clickable
                          ? e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onOpenTarget(log.linkType!, log.linkRef!);
                              }
                            }
                          : undefined
                      }>
                      <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {/* 백엔드 LocalDateTime ISO('yyyy-MM-ddTHH:mm:ss') → 'yyyy-MM-dd HH:mm' */}
                        {log.createdAt.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td>
                        <strong>{log.actorName ?? '시스템'}</strong>
                      </td>
                      <td>
                        {/* 뱃지 클릭 = 그 동작만 보기. 행 클릭(상세 이동)과 겹치므로 전파를 끊는다.
                            같은 뱃지를 다시 누르면 해제. */}
                        <button
                          type="button"
                          style={{ ...badgeStyle(log.action), border: 0, cursor: 'pointer' }}
                          title={
                            actionFilter.length === 1 && actionFilter[0] === log.action
                              ? '클릭하면 동작 필터를 해제합니다'
                              : `클릭하면 '${ACTION_LABEL[log.action] ?? log.action}' 만 봅니다`
                          }
                          onClick={e => {
                            e.stopPropagation();
                            setActionFilter(prev =>
                              prev.length === 1 && prev[0] === log.action ? [] : [log.action],
                            );
                          }}>
                          {ACTION_LABEL[log.action] ?? log.action}
                        </button>
                      </td>
                      <td className="activity-log-summary">
                        {log.summary}
                        {clickable ? <span className="activity-log-go" aria-hidden>↗</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="action-row part-registry-action-row" style={{ justifyContent: 'center' }}>
          {hasMore ? (
            <button
              type="button"
              className="light-button"
              disabled={isLoading}
              onClick={() => void load(page + 1, true)}>
              {isLoading ? '불러오는 중...' : '더 보기'}
            </button>
          ) : (
            <span className="inline-message">{isLoading ? '불러오는 중...' : ''}</span>
          )}
        </div>
      </article>
    </section>
  );
}
