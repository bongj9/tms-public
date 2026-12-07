import { useEffect, useRef, useState } from 'react';

import { dismissTimetreeSchedule, fetchMyPendingSchedules } from '../api';
import type { AppUserDto, TimeTreeScheduleDto } from '../types/inventory';
import type { AsFormState } from '../features/as-management/AsManagementView';
import type { IssueFormState } from '../features/issue-management/IssueCreateForm';
import { formatDate } from '../utils/format';

/**
 * "내 일정(미처리)"(TimeTree) 카드 — 대시보드·내 업무 공용.
 * 한 줄에 고객사·작업·날짜·접수 버튼이 들어오는 촘촘한 리스트. 동행자는 "추가 기술지원자" 칩으로.
 * 연동 실패는 카드 안에서 조용히 처리 — 부모 화면 전체는 깨지지 않는다.
 */
export function TodayScheduleCard({
  apiBaseUrl,
  currentUser,
  onStartAsIntake,
  onStartIssueIntake,
  collapsible = false,
  defaultCollapsed = false,
  expandSignal,
}: {
  apiBaseUrl: string;
  currentUser: AppUserDto | null;
  onStartAsIntake: (prefill: Partial<AsFormState>) => void;
  onStartIssueIntake: (prefill: Partial<IssueFormState>) => void;
  // 접기 지원(내 업무 전용). 미지정 시 기존처럼 항상 펼쳐서 렌더 — 대시보드 동작 불변. 접혀도 fetch 는 수행.
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  // 알림 클릭 포커스 신호. 값(nonce)이 바뀔 때마다 이 카드를 강제로 펼치고 스크롤. undefined=대상 아님.
  expandSignal?: number;
}) {
  const [schedules, setSchedules] = useState<TimeTreeScheduleDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [collapsed, setCollapsed] = useState(collapsible && defaultCollapsed);
  const showBody = !collapsible || !collapsed;
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (expandSignal === undefined) return;
    setCollapsed(false);
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [expandSignal]);
  // [특이사항 없음] 10초 유예 실행취소 — 누르면 서버에 바로 보내지 않고 행을 "처리됨 · 되돌리기"
  // 스트립으로 바꾼 뒤, 10초가 지나야 실제 반영한다. 되돌리기를 누르면 서버엔 아무것도 안 간다.
  const UNDO_GRACE_MS = 10_000;
  const [pendingDismiss, setPendingDismiss] = useState<Set<string>>(new Set());
  const dismissTimersRef = useRef<Map<string, number>>(new Map());

  /** 유예 만료 — 이제 실제 서버 반영. 실패하면 행을 되살려 재시도 여지를 남긴다. */
  const commitDismiss = (eventUuid: string) => {
    dismissTimersRef.current.delete(eventUuid);
    dismissTimetreeSchedule(apiBaseUrl, eventUuid)
      .then(() => setSchedules(prev => prev.filter(x => x.eventUuid !== eventUuid)))
      .catch(() => {
        /* 실패 시 스트립 해제 → 행 원상복구 */
      })
      .finally(() =>
        setPendingDismiss(prev => {
          const next = new Set(prev);
          next.delete(eventUuid);
          return next;
        }),
      );
  };

  const handleDismiss = (eventUuid: string) => {
    if (pendingDismiss.has(eventUuid)) return;
    setPendingDismiss(prev => new Set(prev).add(eventUuid));
    dismissTimersRef.current.set(
      eventUuid,
      window.setTimeout(() => commitDismiss(eventUuid), UNDO_GRACE_MS),
    );
  };

  const handleUndoDismiss = (eventUuid: string) => {
    const timer = dismissTimersRef.current.get(eventUuid);
    if (timer != null) {
      window.clearTimeout(timer);
      dismissTimersRef.current.delete(eventUuid);
    }
    setPendingDismiss(prev => {
      const next = new Set(prev);
      next.delete(eventUuid);
      return next;
    });
  };

  // 유예 중에 화면을 떠나면(언마운트) 누른 처리를 즉시 반영 — "눌렀는데 안 됐다"를 방지.
  useEffect(
    () => () => {
      for (const [uuid, timer] of dismissTimersRef.current) {
        window.clearTimeout(timer);
        void dismissTimetreeSchedule(apiBaseUrl, uuid);
      }
      dismissTimersRef.current.clear();
    },
    [apiBaseUrl],
  );

  useEffect(() => {
    let alive = true;
    setIsLoading(true);
    setHasError(false);
    fetchMyPendingSchedules(apiBaseUrl)
      .then(list => { if (alive) setSchedules(list); })
      .catch(() => { if (alive) setHasError(true); })
      .finally(() => { if (alive) setIsLoading(false); });
    return () => { alive = false; };
  }, [apiBaseUrl]);

  const badge =
    !isLoading && !hasError ? <div className="summary-badge">{schedules.length}건</div> : null;

  return (
    <section className="panel" ref={sectionRef}>
      {collapsible ? (
        // 접이식 헤더 — 다른 내 업무 섹션과 동일한 토글 UX(제목 + 건수 뱃지 + 캐럿). 헤더 전체가 토글 버튼.
        <button
          type="button"
          className={`panel-heading my-task-collapse-head${collapsed ? '' : ' is-open'}`}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(c => !c)}>
          <div>
            <h3>
              <span className="my-task-collapse-caret">{collapsed ? '▸' : '▾'}</span> 출장 일정 · 기술지원 접수 대기
            </h3>
          </div>
          {badge}
        </button>
      ) : (
        <div className="panel-heading">
          <div>
            <h3>출장 일정 · 기술지원 접수 대기</h3>
          </div>
          {badge}
        </div>
      )}

      {!showBody ? null : isLoading ? (
        <p className="panel-copy">일정을 불러오는 중…</p>
      ) : hasError ? (
        <p className="panel-copy">일정을 불러오지 못했습니다.</p>
      ) : schedules.length === 0 ? (
        <p className="empty-state">처리할 일정이 없습니다. 깔끔하네요 👍</p>
      ) : (
        <div className="tsched-list">
          {schedules.map((s, index) => {
            const customer = s.matchedCustomerName || s.customerText || '고객사 미상';
            const work = s.workSummary || s.rawTitle;
            // 유예 중인 행 — 원래 자리에서 "처리됨 · 되돌리기" 스트립으로 바뀐다(지메일식 실행취소).
            if (pendingDismiss.has(s.eventUuid)) {
              return (
                <div className="tsched-row" key={`${s.eventUuid}-${index}`}>
                  <div className="tsched-undo-strip">
                    <span>
                      <strong>{customer}</strong> 일정을 특이사항 없음으로 처리했습니다.
                    </span>
                    <button
                      type="button"
                      className="tsched-undo-btn"
                      onClick={() => handleUndoDismiss(s.eventUuid)}>
                      되돌리기
                    </button>
                  </div>
                </div>
              );
            }
            return (
              <div className="tsched-row" key={`${s.eventUuid}-${index}`}>
                <div className="tsched-main">
                  <span className="tsched-date">{formatDate(s.date)}</span>
                  <span className="tsched-customer">{customer}</span>
                  {work && <span className="tsched-work">{work}</span>}
                  {s.companions.map((name, i) => (
                    <span className="tsched-chip" key={`${name}-${i}`} title="추가 기술지원자">{name}</span>
                  ))}
                  <div className="tsched-actions">
                    <button
                      type="button"
                      className="tsched-none-btn"
                      onClick={() => handleDismiss(s.eventUuid)}
                    >
                      특이사항 없음
                    </button>
                    <button
                      type="button"
                      className="tsched-issue-btn"
                      onClick={() =>
                        onStartIssueIntake({
                          productUnknown: true,
                          productId: null,
                          freeProductInfo: s.customerText ? `${s.customerText} / ${s.rawTitle}` : s.rawTitle,
                          issueSummary: s.workSummary || s.rawTitle,
                          issueDate: s.date,
                          timetreeEventUuid: s.eventUuid,
                        })
                      }
                    >
                      이슈 접수
                    </button>
                    <button
                      type="button"
                      className="tsched-as-btn"
                      onClick={() =>
                        onStartAsIntake({
                          serviceType: 'FIELD_VISIT',
                          visitDate: s.date,
                          productUnknown: true,
                          productId: null,
                          freeProductInfo: s.customerText ? `${s.customerText} / ${s.rawTitle}` : s.rawTitle,
                          issueSummary: s.workSummary || s.rawTitle,
                          handledById: currentUser?.id ?? null,
                          timetreeEventUuid: s.eventUuid,
                        })
                      }
                    >
                      기술지원 접수
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
