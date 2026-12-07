import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { claimAssemble, completeQc, fetchWeeklyBoard } from '../../api';
import type {
  AppUserDto,
  InventoryBundle,
  ProductGroupRow,
  WeeklyBoardGroup,
  WeeklyBoardLabel,
} from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import { formatDate } from '../../utils/format';
import { GroupDetailModal } from '../deliveries/GroupDetailModal';

/**
 * 주간 작업 보드(생산팀 대시보드 "주간작업" 뷰).
 *
 * 이번 주(월~일, shipDate 기준)의 시스템 묶음을 요일 섹션으로 세로 배치하고,
 * 각 묶음 카드의 SN 행마다 [조립][QC] 독립 마일스톤 토글을 둔다.
 *  - 조립 토글 → claimAssemble(로그인 사용자=조립자 기록, 상태 불변)
 *  - QC 토글   → completeQc(QC완료자/시각 기록)
 * 둘은 순서 강제 없는 독립 마일스톤이다(새 상태 개념 없음).
 *
 * 비주얼 언어는 QC 박스(.qc-pending-*)를 따라 전체 폭 세로 레이아웃으로 통일한다.
 * 처리 성공 후 보드를 서버에서 다시 받아 최신화한다.
 */

const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const;

/** onNotify 미전달(대시보드 옵셔널)일 때 GroupDetailModal 의 필수 onNotify 에 넘길 noop. */
const noopNotify: NotifyHandler = () => {};

/** today 기준 이번 주 월요일 0시를 구한다(로컬 타임존). */
function startOfThisWeekMonday(today: Date): Date {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // getDay(): 0=일 … 6=토. 월요일이 주 시작이 되도록 보정.
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

/** Date → 'YYYY-MM-DD'(로컬). shipDate 비교 키로 사용. */
function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** ISO datetime/date 문자열의 날짜 부분만 짧게(MM.DD). 표시용. */
function shortDate(value: string | null): string {
  if (!value) return '';
  const formatted = formatDate(value);
  return formatted || '';
}

/** 완료수/전체수에 따라 진행 배지 톤을 고른다(미완료/일부=중성 회색, 완료(N/N)일 때만 강조). */
function progressTone(done: number, total: number): 'empty' | 'partial' | 'full' {
  if (total === 0 || done === 0) return 'empty';
  if (done >= total) return 'full';
  return 'partial';
}

/**
 * WeeklyBoardGroup → ProductGroupRow (GroupDetailModal 이 fetchGroupDetail 에 쓰는 키만 채운다).
 * 나머지 ProductGroupRow 필드는 옵셔널이거나 모달이 상세 재조회로 채우므로 최소만 매핑한다.
 */
function toGroupRow(group: WeeklyBoardGroup): ProductGroupRow {
  return {
    groupId: group.groupId,
    productName: group.productName,
    customerId: group.customerId,
    customerName: group.customerName,
    siteId: group.siteId,
    siteName: group.siteName,
    shipDate: group.shipDate,
    totalQty: group.totalQty,
    productCount: group.productCount,
    labelStart: null,
    labelEnd: null,
    status: null,
    additionalAssignees: [],
  };
}

export function WeeklyBoardView({
  apiBaseUrl,
  bundle,
  currentUser,
  onNotify,
  onRefresh,
  onCountsChange,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onNotify?: NotifyHandler;
  onRefresh?: (options?: RefreshOptions) => Promise<InventoryBundle>;
  /** 현재 보고 있는 주의 묶음 수를 상위로 보고(내 업무 상단 요약 등). */
  onCountsChange?: (groupCount: number) => void;
}) {
  const [groups, setGroups] = useState<WeeklyBoardGroup[]>([]);
  const [loading, setLoading] = useState(false);
  // 보고 있는 주 오프셋(0=이번 주, +1=다음 주, -1=지난 주). 이전/다음 버튼으로 이동.
  const [weekOffset, setWeekOffset] = useState(0);
  // 처리 중인 (productId + 액션) 키 집합 — 해당 체크박스/버튼 disabled.
  const [processing, setProcessing] = useState<Set<string>>(new Set());
  // 펼쳐진 묶음(groupId) 집합 — 행별 로컬 토글(여러 개 동시 펼침 무방).
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  // 펼쳐진 고객사 그룹 키(`${dayKey}__${customerId}`) 집합 — 같은 날짜·고객사 묶음을 눌러 펼친다.
  const [expandedCustomers, setExpandedCustomers] = useState<Set<string>>(new Set());

  // 묶음 상세 플로팅 창(GroupDetailModal) — 납품이력/내업무와 동일 패턴.
  // 동시에 여러 개 표시, 배열 뒤쪽일수록 위(zIndex↑), 같은 묶음 재클릭 시 맨 앞으로 포커스.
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

  // 보고 있는 주의 월요일(이번 주 월요일 + 오프셋*7일)과 그 주의 7일.
  const monday = useMemo(() => {
    const base = startOfThisWeekMonday(new Date());
    base.setDate(base.getDate() + weekOffset * 7);
    return base;
  }, [weekOffset]);
  const weekStartKey = useMemo(() => toDateKey(monday), [monday]);
  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = new Date(monday);
        date.setDate(monday.getDate() + i);
        return { key: toDateKey(date), label: WEEKDAY_LABELS[i], date };
      }),
    [monday],
  );
  // 주 범위 표시용 라벨("6.16 – 6.22")과 상대 표현("이번 주/다음 주/지난 주/N주 후·전").
  const weekRangeLabel = useMemo(() => {
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return `${monday.getMonth() + 1}.${monday.getDate()} – ${sunday.getMonth() + 1}.${sunday.getDate()}`;
  }, [monday]);
  const weekRelativeLabel = useMemo(() => {
    if (weekOffset === 0) return '이번 주';
    if (weekOffset === 1) return '다음 주';
    if (weekOffset === -1) return '지난 주';
    return weekOffset > 0 ? `${weekOffset}주 후` : `${-weekOffset}주 전`;
  }, [weekOffset]);

  // 액션(조립/QC 체크) 성공 후 조용한 갱신 — 전체 스피너 없이 현재 주를 다시 받는다.
  const refresh = useCallback(async () => {
    try {
      const list = await fetchWeeklyBoard(apiBaseUrl, weekStartKey);
      setGroups(list);
      onCountsChange?.(list.length);
    } catch (error) {
      onNotify?.(
        error instanceof Error
          ? `주간 작업 보드를 불러오지 못했습니다: ${error.message}`
          : '주간 작업 보드를 불러오지 못했습니다.',
        'error',
      );
    }
  }, [apiBaseUrl, weekStartKey, onNotify, onCountsChange]);

  // 주 변경/최초 로드 — 스피너를 띄우고 해당 주를 받는다(out-of-order 응답은 cancelled 가드로 무시).
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWeeklyBoard(apiBaseUrl, weekStartKey)
      .then(list => {
        if (!cancelled) {
          setGroups(list);
          onCountsChange?.(list.length);
        }
      })
      .catch(error => {
        if (!cancelled) {
          setGroups([]);
          onNotify?.(
            error instanceof Error
              ? `주간 작업 보드를 불러오지 못했습니다: ${error.message}`
              : '주간 작업 보드를 불러오지 못했습니다.',
            'error',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, weekStartKey, onNotify, onCountsChange]);

  // shipDate → 묶음 목록. 이번 주 밖(또는 null)은 별도 버킷에 모은다.
  const groupsByDay = useMemo(() => {
    const map = new Map<string, WeeklyBoardGroup[]>();
    weekDays.forEach(d => map.set(d.key, []));
    const others: WeeklyBoardGroup[] = [];
    for (const group of groups) {
      const key = group.shipDate ?? '';
      if (key && map.has(key)) {
        map.get(key)!.push(group);
      } else {
        others.push(group);
      }
    }
    return { map, others };
  }, [groups, weekDays]);

  // 전체 SN 평탄화 → 상단 요약 진행도(조립/QC).
  const summary = useMemo(() => {
    let total = 0;
    let assembled = 0;
    let qcDone = 0;
    for (const group of groups) {
      for (const label of group.labels ?? []) {
        total += 1;
        if (label.assembled) assembled += 1;
        if (label.qcDone) qcDone += 1;
      }
    }
    return { total, assembled, qcDone };
  }, [groups]);

  // (productId, 'assemble'|'qc') 단위 처리 — 성공 시 보드 reload.
  const runAction = useCallback(
    async (action: 'assemble' | 'qc', productIds: number[]) => {
      if (productIds.length === 0) return;
      const keys = productIds.map(id => `${action}:${id}`);
      setProcessing(prev => {
        const next = new Set(prev);
        keys.forEach(k => next.add(k));
        return next;
      });
      try {
        // 서버가 알려주는 실제 처리 건수를 그대로 말한다 — 요청 개수로 성공을 지어내면
        // 전부 스킵돼도 "처리했습니다"가 떠서 반영 안 되는 이유를 찾을 수 없게 된다.
        const { updated } =
          action === 'assemble'
            ? await claimAssemble(apiBaseUrl, productIds)
            : await completeQc(apiBaseUrl, productIds);
        await refresh();
        const verb = action === 'assemble' ? '조립완료로 기록했습니다' : 'QC완료 처리했습니다';
        if (updated === 0) {
          onNotify?.('처리된 건이 없습니다 — 이미 기록됐거나 취소된 건입니다.', 'info');
        } else {
          const skipped = productIds.length - updated;
          onNotify?.(
            `${verb} (${updated}대${skipped > 0 ? `, 이미 처리된 ${skipped}대 제외` : ''}).`,
            'success',
          );
        }
      } catch (error) {
        const verb = action === 'assemble' ? '조립완료 기록' : 'QC완료 처리';
        onNotify?.(
          error instanceof Error
            ? `${verb} 중 오류가 발생했습니다: ${error.message}`
            : `${verb} 중 오류가 발생했습니다.`,
          'error',
        );
      } finally {
        setProcessing(prev => {
          const next = new Set(prev);
          keys.forEach(k => next.delete(k));
          return next;
        });
      }
    },
    [apiBaseUrl, onNotify, refresh],
  );

  const toggleExpanded = useCallback((groupId: number) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  const toggleCustomer = useCallback((custKey: string) => {
    setExpandedCustomers(prev => {
      const next = new Set(prev);
      if (next.has(custKey)) next.delete(custKey);
      else next.add(custKey);
      return next;
    });
  }, []);

  const renderSnRow = (label: WeeklyBoardLabel) => {
    const assembleKey = `assemble:${label.productId}`;
    const qcKey = `qc:${label.productId}`;
    const assembleProcessing = processing.has(assembleKey);
    const qcProcessing = processing.has(qcKey);
    const stage = label.qcDone ? 'qc' : label.assembled ? 'assembled' : 'pending';
    return (
      <div className={`wb-sn-row is-${stage}`} key={label.productId}>
        <span className="wb-sn-dot" aria-hidden="true" />
        <span className="wb-sn-serial">
          <span className="wb-sn-code">{label.productCode}</span>
          {label.systemSerialNo ? (
            <span className="wb-sn-no">{label.systemSerialNo}</span>
          ) : null}
        </span>

        {label.assembled ? (
          <span className="wb-sn-milestone is-assemble is-done">
            <span className="wb-sn-milestone-tick" aria-hidden="true">
              ✓
            </span>
            <span className="wb-sn-milestone-meta">
              <span className="wb-sn-milestone-name">
                {label.assembleUserName ?? '조립완료'}
              </span>
              {label.assembledAt ? (
                <span className="wb-sn-milestone-when">{shortDate(label.assembledAt)}</span>
              ) : null}
            </span>
          </span>
        ) : (
          <button
            type="button"
            className="wb-sn-milestone is-assemble"
            disabled={assembleProcessing}
            onClick={() => void runAction('assemble', [label.productId])}>
            <span className="wb-sn-milestone-box" aria-hidden="true" />
            <span className="wb-sn-milestone-label">
              {assembleProcessing ? '처리 중…' : '조립'}
            </span>
          </button>
        )}

        {label.qcDone ? (
          <span className="wb-sn-milestone is-qc is-done">
            <span className="wb-sn-milestone-tick" aria-hidden="true">
              ✓
            </span>
            <span className="wb-sn-milestone-meta">
              <span className="wb-sn-milestone-name">{label.qcUserName ?? 'QC완료'}</span>
              {label.qcConfirmedAt ? (
                <span className="wb-sn-milestone-when">
                  {shortDate(label.qcConfirmedAt)}
                </span>
              ) : null}
            </span>
          </span>
        ) : (
          <button
            type="button"
            className="wb-sn-milestone is-qc"
            disabled={qcProcessing}
            onClick={() => void runAction('qc', [label.productId])}>
            <span className="wb-sn-milestone-box" aria-hidden="true" />
            <span className="wb-sn-milestone-label">{qcProcessing ? '처리 중…' : 'QC'}</span>
          </button>
        )}
      </div>
    );
  };

  const renderGroupCard = (group: WeeklyBoardGroup) => {
    const labels = group.labels ?? [];
    const total = labels.length;
    const assembledCount = labels.filter(l => l.assembled).length;
    const qcCount = labels.filter(l => l.qcDone).length;
    const assembleAllIds = labels.filter(l => !l.assembled).map(l => l.productId);
    const qcAllIds = labels.filter(l => !l.qcDone).map(l => l.productId);
    // 묶음 전체 처리 중이면 해당 일괄 버튼 disabled.
    const assembleBusy = assembleAllIds.some(id => processing.has(`assemble:${id}`));
    const qcBusy = qcAllIds.some(id => processing.has(`qc:${id}`));
    const isOpen = expanded.has(group.groupId);
    const assembleTone = progressTone(assembledCount, total);
    const qcTone = progressTone(qcCount, total);

    return (
      <div className="wb-card" key={group.groupId}>
        <div className="wb-card-main">
          <button
            type="button"
            className={`wb-toggle${isOpen ? ' is-open' : ''}`}
            aria-expanded={isOpen}
            aria-label={isOpen ? '접기' : 'SN 펼치기'}
            onClick={() => toggleExpanded(group.groupId)}>
            ▾
          </button>

          <span className="wb-card-info">
            <span className="wb-card-top">
              <button
                type="button"
                className="wb-card-detail-link"
                title="제품 사양 보기"
                onClick={() => openDetail(toGroupRow(group))}>
                <strong className="wb-card-customer">{group.customerName}</strong>
                <span className="wb-card-product">{group.productName}</span>
              </button>
              {group.siteName ? <span className="wb-card-site">{group.siteName}</span> : null}
            </span>
            <span className="wb-card-meta">
              <span className="wb-card-qty">{group.productCount.toLocaleString()}대</span>
              <span className={`wb-badge is-${assembleTone}`}>
                조립 {assembledCount}/{total}
              </span>
              <span className={`wb-badge is-${qcTone}`}>
                QC {qcCount}/{total}
              </span>
            </span>
          </span>

          <span className="wb-card-actions">
            <button
              type="button"
              className="wb-bulk-btn wb-detail-btn"
              onClick={() => openDetail(toGroupRow(group))}>
              제품 사양 보기
            </button>
            <button
              type="button"
              className="wb-bulk-btn is-assemble"
              disabled={assembleAllIds.length === 0 || assembleBusy}
              onClick={() => void runAction('assemble', assembleAllIds)}>
              {assembleAllIds.length === 0 ? '조립 완료' : '전체 조립완료'}
            </button>
            <button
              type="button"
              className="wb-bulk-btn is-qc"
              disabled={qcAllIds.length === 0 || qcBusy}
              onClick={() => void runAction('qc', qcAllIds)}>
              {qcAllIds.length === 0 ? 'QC 완료' : '전체 QC완료'}
            </button>
          </span>
        </div>

        {isOpen ? (
          <div className="wb-sn-list">
            {labels.length === 0 ? (
              <p className="wb-sn-empty">표시할 SN이 없습니다.</p>
            ) : (
              labels.map(renderSnRow)
            )}
          </div>
        ) : null}
      </div>
    );
  };

  // 같은 날짜(섹션) 안의 묶음을 고객사 단위로 다시 그룹핑한다(등장 순서 보존).
  const groupByCustomer = (sectionGroups: WeeklyBoardGroup[]) => {
    const map = new Map<number, { customerName: string; groups: WeeklyBoardGroup[] }>();
    for (const g of sectionGroups) {
      const cid = g.customerId ?? -1;
      if (!map.has(cid)) map.set(cid, { customerName: g.customerName, groups: [] });
      map.get(cid)!.groups.push(g);
    }
    return Array.from(map.entries()).map(([customerId, v]) => ({ customerId, ...v }));
  };

  // 고객사 그룹 — 기본은 접힘. 헤더를 누르면 그 고객사의 시스템 묶음(카드)들이 펼쳐진다.
  // 헤더에는 묶음 수·총 대수와 조립/QC 진행도를 요약해 보여준다.
  const renderCustomerGroup = (
    sectionKey: string,
    customerId: number,
    customerName: string,
    custGroups: WeeklyBoardGroup[],
  ) => {
    const custKey = `${sectionKey}__${customerId}`;
    const isOpen = expandedCustomers.has(custKey);
    let total = 0;
    let assembled = 0;
    let qc = 0;
    let qty = 0;
    for (const g of custGroups) {
      qty += g.productCount;
      for (const l of g.labels ?? []) {
        total += 1;
        if (l.assembled) assembled += 1;
        if (l.qcDone) qc += 1;
      }
    }
    return (
      <div className={`wb-customer${isOpen ? ' is-open' : ''}`} key={custKey}>
        <button
          type="button"
          className="wb-customer-head"
          aria-expanded={isOpen}
          onClick={() => toggleCustomer(custKey)}>
          <span className="wb-customer-caret" aria-hidden="true">▾</span>
          <span className="wb-customer-name">{customerName}</span>
          <span className="wb-customer-meta">
            <span className="wb-customer-count">
              {custGroups.length}건 · {qty.toLocaleString()}대
            </span>
            <span className={`wb-badge is-${progressTone(assembled, total)}`}>
              조립 {assembled}/{total}
            </span>
            <span className={`wb-badge is-${progressTone(qc, total)}`}>
              QC {qc}/{total}
            </span>
          </span>
        </button>
        {isOpen ? (
          <div className="wb-customer-body">{custGroups.map(renderGroupCard)}</div>
        ) : null}
      </div>
    );
  };

  const renderSection = (
    sectionKey: string,
    header: ReactNode,
    sectionGroups: WeeklyBoardGroup[],
  ) => (
    <section className="wb-day" key={sectionKey}>
      <div className="wb-day-head">{header}</div>
      <div className="wb-day-body">
        {groupByCustomer(sectionGroups).map(c =>
          renderCustomerGroup(sectionKey, c.customerId, c.customerName, c.groups),
        )}
      </div>
    </section>
  );

  return (
    <section className="panel weekly-board-panel">
      <div className="panel-heading">
        <div>
          <div className="section-label warm">Weekly Board</div>
          <h3>주간 조립/QC 일정</h3>
          <p className="panel-copy">
            한 주(월~일, 생산일 기준) 작업일정을 SN 단위로 봅니다. 조립·QC를 각각 체크하면{' '}
            {currentUser?.userName ?? '본인'} 이름으로 기록됩니다. 묶음을 누르면 상세를 볼 수 있습니다.
          </p>
        </div>
        <div className="wb-weeknav">
          <button
            type="button"
            className="wb-weeknav-btn"
            aria-label="지난 주"
            onClick={() => setWeekOffset(o => o - 1)}>
            ‹
          </button>
          <span className="wb-weeknav-label">
            <span className="wb-weeknav-relative">{weekRelativeLabel}</span>
            <span className="wb-weeknav-range">{weekRangeLabel}</span>
          </span>
          <button
            type="button"
            className="wb-weeknav-btn"
            aria-label="다음 주"
            onClick={() => setWeekOffset(o => o + 1)}>
            ›
          </button>
          {weekOffset !== 0 ? (
            <button
              type="button"
              className="wb-weeknav-today"
              onClick={() => setWeekOffset(0)}>
              이번 주
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <p className="panel-copy">주간 작업 보드를 불러오는 중…</p>
      ) : groups.length === 0 ? (
        <p className="empty-state">{weekRelativeLabel}({weekRangeLabel})에 작업할 시스템이 없습니다.</p>
      ) : (
        <>
          <div className="wb-summary">
            <span
              className={`wb-summary-chip is-${progressTone(summary.assembled, summary.total)}`}>
              <span className="wb-summary-chip-label">조립</span>
              <span className="wb-summary-chip-value">
                {summary.assembled}
                <span className="wb-summary-chip-total">/{summary.total}</span>
              </span>
            </span>
            <span className={`wb-summary-chip is-${progressTone(summary.qcDone, summary.total)}`}>
              <span className="wb-summary-chip-label">QC</span>
              <span className="wb-summary-chip-value">
                {summary.qcDone}
                <span className="wb-summary-chip-total">/{summary.total}</span>
              </span>
            </span>
          </div>

          <div className="wb-days">
            {weekDays.map(day => {
              const dayGroups = groupsByDay.map.get(day.key) ?? [];
              if (dayGroups.length === 0) return null;
              return renderSection(
                day.key,
                <>
                  <span className="wb-day-weekday">{day.label}</span>
                  <span className="wb-day-date">
                    {`${day.date.getMonth() + 1}.${day.date.getDate()}`}
                  </span>
                  <span className="wb-day-count">{dayGroups.length}건</span>
                </>,
                dayGroups,
              );
            })}

            {groupsByDay.others.length > 0
              ? renderSection(
                  '__others__',
                  <>
                    <span className="wb-day-weekday is-muted">생산일 미지정 / 이번 주 외</span>
                    <span className="wb-day-count">{groupsByDay.others.length}건</span>
                  </>,
                  groupsByDay.others,
                )
              : null}
          </div>
        </>
      )}

      {openRows.map((r, i) => (
        <GroupDetailModal
          key={r.groupId}
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          currentUser={currentUser}
          groupRow={r}
          index={i}
          zIndex={70 + i}
          onFocus={() => focusDetail(r.groupId)}
          onClose={() => closeDetail(r.groupId)}
          onNotify={onNotify ?? noopNotify}
          onRefresh={onRefresh}
          onRefreshList={() => void refresh()}
        />
      ))}
    </section>
  );
}
