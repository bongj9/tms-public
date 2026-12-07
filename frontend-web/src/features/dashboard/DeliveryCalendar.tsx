import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import {
  createCalendarMemo,
  deleteCalendarMemo,
  fetchCalendarMemos,
  fetchEngineerDashboard,
  patchProductsDeliveryScheduledDate,
} from '../../api';
import { formatDate, statusLabel } from '../../utils/format';
import type {
  AppUserDto,
  CalendarMemoDto,
  EngineerDeliverySchedule,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';

// 주말(토·일) 컬럼 제거 — 월~금 5열만 표시.
const WEEKDAY_LABELS = ['월', '화', '수', '목', '금'];

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// dateKey('YYYY-MM-DD')에 days 를 더한 새 dateKey. 주간 이동/주 날짜 계산용.
function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return toLocalDateKey(dt);
}

// dateKey 가 속한 주의 월요일 dateKey.
function mondayOfKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay(); // 0=일~6=토
  return addDaysToKey(dateKey, dow === 0 ? -6 : 1 - dow);
}

// 달력 칩 한 개 = 묶음(거래처·서버명·납품처) 대표 일정 + 그 묶음의 SN 총수(groupCount)와 SN id 목록(productIds).
type ChipItem = EngineerDeliverySchedule & { groupCount: number; productIds: number[] };

type CalendarCell = {
  dateKey: string;
  dayOfMonth: number;
  weekday: number; // 0=일 ~ 6=토
  isCurrentMonth: boolean;
  isToday: boolean;
  // 금요일 셀에만: 그 주 주말(토·일) 날짜키. 주말 컬럼이 없으므로 주말 납품건은 여기 묶어 표시한다.
  weekendKeys?: string[];
};

/**
 * 외부 달력 라이브러리 없이(의존성 최소 원칙) 월간 그리드를 직접 만든다.
 * 해당 월 1일이 속한 주의 일요일부터 마지막 날이 속한 주의 토요일까지 — 그 달에 필요한 주 수만.
 * (6주 고정 아님: 5주면 되는 달에 다음 달 한 줄이 통째로 붙어 zoom-to-fit 폰트가 작아지던 문제 해결.
 *  마지막 주는 다음 달 며칠로만 채운다 — 예: 30일이 화요일이면 그 주 수·목·금·토만.)
 */
function buildCalendarCells(year: number, month: number, todayKey: string): CalendarCell[] {
  const firstOfMonth = new Date(year, month - 1, 1);
  // 그리드 시작 = 1일이 속한 주의 월요일. (일요일이면 직전 월요일이 6일 전)
  const firstDow = firstOfMonth.getDay(); // 0=일~6=토
  const gridStart = new Date(firstOfMonth);
  gridStart.setDate(firstOfMonth.getDate() - (firstDow === 0 ? 6 : firstDow - 1));

  // 필요한 주 수 = (월요일 기준 1일 앞 요일 수 + 그 달 일수)를 주 단위로 올림.
  const startOffset = firstDow === 0 ? 6 : firstDow - 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalWeeks = Math.ceil((startOffset + daysInMonth) / 7);

  const cells: CalendarCell[] = [];
  for (let week = 0; week < totalWeeks; week += 1) {
    // 이 주의 월요일. 월~금 5칸만 만들고, 금요일 칸에 그 주 토·일 날짜키를 묶어 붙인다.
    const mondayDate = new Date(gridStart);
    mondayDate.setDate(gridStart.getDate() + week * 7);
    for (let d = 0; d < 5; d += 1) {
      const cellDate = new Date(mondayDate);
      cellDate.setDate(mondayDate.getDate() + d);
      const dateKey = toLocalDateKey(cellDate);
      const cell: CalendarCell = {
        dateKey,
        dayOfMonth: cellDate.getDate(),
        weekday: cellDate.getDay(),
        isCurrentMonth: cellDate.getMonth() === month - 1,
        isToday: dateKey === todayKey,
      };
      if (d === 4) {
        // 금요일: 이 주 토(+1)·일(+2) 날짜키 부착 → 주말 납품건이 조용히 사라지지 않도록.
        cell.weekendKeys = [addDaysToKey(dateKey, 1), addDaysToKey(dateKey, 2)];
      }
      cells.push(cell);
    }
  }
  return cells;
}

// 납품 일정 달력(월간/주간 · 드래그로 납품예정일 이동 · 주간 메모).
// 데이터 조회(요약/드릴다운)는 부모(EngineerDashboardView)가, 달력 표현/조작은 이 컴포넌트가 담당한다.
export function DeliveryCalendar({
  apiBaseUrl,
  monthlySchedule,
  isLoading,
  calendarOnly = false,
  currentUser,
  viewYear,
  viewMonth,
  setViewYear,
  setViewMonth,
  onNotify,
  onOpenDetail,
  refreshAfterEdit,
}: {
  apiBaseUrl: string;
  // 부모 요약(summary.monthlySchedule) — 현재 보고 있는 달의 납품 일정.
  monthlySchedule: EngineerDeliverySchedule[];
  isLoading: boolean;
  // 라이브 배경화면(키오스크)용: 달력만 렌더하는 스코프.
  calendarOnly?: boolean;
  currentUser: AppUserDto | null;
  // 부모가 소유하는 조회 기준 연/월(reloadSummary 가 이 값으로 조회) — 달력 네비게이션이 이 값을 바꾼다.
  viewYear: number;
  viewMonth: number;
  setViewYear: Dispatch<SetStateAction<number>>;
  setViewMonth: Dispatch<SetStateAction<number>>;
  onNotify?: NotifyHandler;
  // 칩 클릭 → 부모의 상세 모달(GroupDetailModal) 오픈.
  onOpenDetail: (item: EngineerDeliverySchedule) => void;
  // 이동 확정 후 부모 재조회(요약/드릴다운).
  refreshAfterEdit: () => void;
}) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);
  // 주간 뷰가 두 달에 걸칠 때(월~금이 월 경계 넘음) 금요일 달의 일정을 추가 조회해 병합한다. 아니면 빈 배열.
  const [crossMonthSchedule, setCrossMonthSchedule] = useState<EngineerDeliverySchedule[]>([]);

  // ── 달력 드래그앤드랍(납품일 = shipDate 분할 이동) ────────────────────
  // 달력은 shipDate 기준(EngineerDeliverySchedule.deliveryDate = Product.shipDate).
  // 그룹 칩을 다른 날 칸에 떨어뜨리면 팝업에서 "몇 대 이동할지" 물은 뒤, 그 그룹의 SN 중
  // id 내림차순 N개(나중 등록분부터)의 shipDate 를 그 날짜로 옮긴다 → 남은 대수는 원래 날에 남아 분할된다.
  const [draggingItem, setDraggingItem] = useState<ChipItem | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);
  const [isMovingDelivery, setIsMovingDelivery] = useState(false);
  // 드롭 후 이동 대수를 입력받는 팝업. maxQty=칩이 나타내는 그룹의 총 대수(기본값도 이 값).
  const [movePrompt, setMovePrompt] = useState<{
    item: ChipItem;
    targetDateKey: string;
    maxQty: number;
  } | null>(null);
  const [moveQty, setMoveQty] = useState(1);

  // 달력 칩을 targetDateKey 칸에 떨어뜨렸을 때 — 이동 대수 입력 팝업을 연다.
  // 같은 날이거나 이동 가능 대수 0이면 열지 않는다(no-op).
  const openMovePrompt = useCallback(
    (item: ChipItem, targetDateKey: string) => {
      if (item.deliveryDate === targetDateKey) return; // 같은 날 = 변화 없음
      const maxQty = item.groupCount;
      if (maxQty < 1) return; // 이동 가능 대수 0
      setMovePrompt({ item, targetDateKey, maxQty });
      setMoveQty(maxQty); // 기본값 = 전체
    },
    [],
  );

  // 팝업 [이동] 확정 — 그룹의 SN 중 id 오름차순(앞 번호부터) qty 개를 targetDate 로 이동.
  // 납품완료 건 제외는 백엔드가 처리하고 skippedCount 로 알려준다(LabelInfo 엔 SN별 상태가 없어 프론트 필터 불가).
  const handleConfirmMove = useCallback(async () => {
    if (!movePrompt) return;
    const { item, targetDateKey } = movePrompt;
    const qty = Math.max(1, Math.min(moveQty, movePrompt.maxQty));
    // 칩이 들고 있는 SN id 를 오름차순(앞 번호 SN부터: -1, -2, -3 …) qty 개 slice — 우회 조회 불필요.
    const productIds = [...item.productIds].sort((a, b) => a - b).slice(0, qty);
    if (productIds.length === 0) {
      onNotify?.('이동할 SN이 없습니다.', 'error');
      return;
    }
    setIsMovingDelivery(true);
    try {
      const result = await patchProductsDeliveryScheduledDate(apiBaseUrl, {
        productIds,
        newDate: targetDateKey,
      });
      let msg = `${result.movedCount}대 이동 완료`;
      if (result.skippedCount > 0) msg += ` · ${result.skippedCount}대는 취소/불량으로 제외`;
      // 보고 있는 달 밖으로 옮기면 칩이 현재 화면에서 사라져 "안 바뀐 것처럼" 보인다 → 어느 달에서 볼지 안내.
      const [ty, tm] = targetDateKey.split('-').map(Number);
      if (ty !== viewYear || tm !== viewMonth) msg += ` — ${tm}월 달력에서 확인하세요`;
      onNotify?.(msg, 'success');
      setMovePrompt(null);
      refreshAfterEdit(); // 캘린더/요약 재조회(SSE 미수신 대비)
    } catch (error) {
      onNotify?.(
        error instanceof Error ? error.message : '납품일 이동 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsMovingDelivery(false);
    }
  }, [apiBaseUrl, moveQty, movePrompt, onNotify, refreshAfterEdit, viewYear, viewMonth]);

  // 월간 조회 + (월말 걸친 주면) 금요일 달 조회를 productId 기준 중복 제거해 병합.
  const mergedSchedule = useMemo(() => {
    const base = monthlySchedule;
    if (crossMonthSchedule.length === 0) return base;
    const seen = new Set(base.map(s => s.productId));
    return [...base, ...crossMonthSchedule.filter(s => !seen.has(s.productId))];
  }, [monthlySchedule, crossMonthSchedule]);

  const schedulesByDate = useMemo(() => {
    // 정렬 순서: QC대기(PENDING) → 배정대기 → 납품중 → 납품완료.
    const stageRank: Record<string, number> = {
      PENDING: 0,
      DELIVERY_PENDING: 1,
      IN_DELIVERY: 2,
      DELIVERED: 3,
    };
    // 같은 납품건(묶음)은 한 칩으로 합친다. 묶음 키 = 거래처·서버명·납품처(+지역).
    // 한 계약에 SN 이 10개여도 달력엔 1칩 + "×10" 으로 표시(대표 1건 보관, groupCount 누적).
    const byDate = new Map<string, Map<string, ChipItem>>();
    for (const item of mergedSchedule) {
      if (!item.deliveryDate) continue;
      const groupKey = [
        item.customerName ?? '',
        item.productName ?? '',
        item.siteName ?? '',
        item.siteRegion ?? '',
      ].join('|');
      let dateMap = byDate.get(item.deliveryDate);
      if (!dateMap) {
        dateMap = new Map();
        byDate.set(item.deliveryDate, dateMap);
      }
      const existing = dateMap.get(groupKey);
      if (existing) {
        existing.groupCount += 1;
        existing.productIds.push(item.productId); // 이동 대상 SN 직접 수집(우회 조회 불필요)
        // 묶음 내 단계가 섞여 있으면 가장 앞단계(낮은 rank)를 대표로 — 진행을 보수적으로 표시.
        if ((stageRank[item.status] ?? 9) < (stageRank[existing.status] ?? 9)) {
          existing.status = item.status;
        }
      } else {
        dateMap.set(groupKey, { ...item, groupCount: 1, productIds: [item.productId] });
      }
    }
    // 날짜별로 단계 순서 정렬: 납품대기 → 납품중 → 납품완료(→ 그 외).
    const result = new Map<string, ChipItem[]>();
    for (const [date, dateMap] of byDate) {
      const list = [...dateMap.values()];
      list.sort((a, b) => (stageRank[a.status] ?? 9) - (stageRank[b.status] ?? 9));
      result.set(date, list);
    }
    return result;
  }, [mergedSchedule]);

  // 같은 날 같은 고객사의 납품건들을 한 칩으로 합친다. 칩엔 고객사 + 총대수·건수를 보여주고,
  // 여러 건이면 눌러서 펼쳐(건별 표시), 한 건이면 바로 상세를 연다.
  const customerGroupsByDate = useMemo(() => {
    // 정렬 순서: QC대기(PENDING) → 배정대기 → 납품중 → 납품완료.
    const stageRank: Record<string, number> = {
      PENDING: 0,
      DELIVERY_PENDING: 1,
      IN_DELIVERY: 2,
      DELIVERED: 3,
    };
    type Item = ChipItem;
    type CustGroup = {
      key: string;
      customerName: string;
      siteRegion: string;
      totalQty: number;
      status: string;
      items: Item[];
    };
    const result = new Map<string, CustGroup[]>();
    for (const [date, list] of schedulesByDate) {
      const byCust = new Map<string, CustGroup>();
      for (const item of list) {
        const name = item.customerName ?? '고객사 미지정';
        let g = byCust.get(name);
        if (!g) {
          g = {
            key: name,
            customerName: name,
            siteRegion: item.siteRegion ?? '',
            totalQty: 0,
            status: item.status,
            items: [],
          };
          byCust.set(name, g);
        }
        g.items.push(item);
        g.totalQty += item.groupCount;
        // 묶음 내 단계가 섞이면 가장 앞단계(낮은 rank)를 대표로 — 진행을 보수적으로 표시.
        if ((stageRank[item.status] ?? 9) < (stageRank[g.status] ?? 9)) g.status = item.status;
      }
      result.set(
        date,
        [...byCust.values()].sort((a, b) => (stageRank[a.status] ?? 9) - (stageRank[b.status] ?? 9)),
      );
    }
    return result;
  }, [schedulesByDate]);

  // 펼쳐진 고객사 그룹 — 키 = `${dateKey}|${고객사명}`.
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const toggleGroupExpand = (dateKey: string, custKey: string) => {
    const k = `${dateKey}|${custKey}`;
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const calendarCells = useMemo(
    () => buildCalendarCells(viewYear, viewMonth, todayKey),
    [viewYear, viewMonth, todayKey],
  );

  // "+N건 더보기"로 펼친 날짜(dateKey) 집합.
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());
  const toggleDayExpand = (dateKey: string) => {
    setExpandedDays(prev => {
      const next = new Set(prev);
      if (next.has(dateKey)) next.delete(dateKey);
      else next.add(dateKey);
      return next;
    });
  };

  const goToPreviousMonth = () => {
    setExpandedDays(new Set());
    setViewMonth(current => {
      if (current === 1) {
        setViewYear(year => year - 1);
        return 12;
      }
      return current - 1;
    });
  };

  const goToNextMonth = () => {
    setExpandedDays(new Set());
    setViewMonth(current => {
      if (current === 12) {
        setViewYear(year => year + 1);
        return 1;
      }
      return current + 1;
    });
  };

  const goToThisMonth = () => {
    setExpandedDays(new Set());
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth() + 1);
  };

  // ── 월간/주간 토글 + 주간 뷰 상태 ─────────────────────────────────────
  const [calMode, setCalMode] = useState<'month' | 'week'>('month');
  // 주간 뷰가 보여줄 주의 월요일 dateKey. 기본 = 이번 주.
  const [weekMonday, setWeekMonday] = useState(() => mondayOfKey(todayKey));
  // 주간 뷰 5일(월~금) 날짜키.
  const weekDates = useMemo(
    () => Array.from({ length: 5 }, (_, i) => addDaysToKey(weekMonday, i)),
    [weekMonday],
  );
  // 주 이동 시 그 주 월요일이 속한 달로 요약 조회를 맞춘다(월간 데이터 재사용 — 새 API 없음).
  // 월말에 걸친 주(월~금이 두 달)는 아래 crossMonthSchedule effect 가 금요일 달을 추가 조회해 병합한다.
  const syncMonthToWeek = useCallback((mondayKey: string) => {
    const [y, m] = mondayKey.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m);
  }, [setViewYear, setViewMonth]);
  // 주간 뷰가 월 경계에 걸치면(월요일 달 ≠ 금요일 달) 금요일 달을 추가 조회해 병합. 아니면 비운다(추가 호출 없음).
  useEffect(() => {
    const fridayKey = weekDates[4];
    if (calMode !== 'week' || weekMonday.slice(0, 7) === fridayKey.slice(0, 7)) {
      setCrossMonthSchedule([]);
      return;
    }
    const [fy, fm] = fridayKey.split('-').map(Number);
    let cancelled = false;
    fetchEngineerDashboard(apiBaseUrl, fy, fm)
      .then(r => {
        if (!cancelled) setCrossMonthSchedule(r.monthlySchedule ?? []);
      })
      .catch(() => {
        if (!cancelled) setCrossMonthSchedule([]);
      });
    return () => {
      cancelled = true;
    };
  }, [calMode, weekMonday, weekDates, apiBaseUrl]);

  const goToPreviousWeek = () => {
    const next = addDaysToKey(weekMonday, -7);
    setWeekMonday(next);
    syncMonthToWeek(next);
  };
  const goToNextWeek = () => {
    const next = addDaysToKey(weekMonday, 7);
    setWeekMonday(next);
    syncMonthToWeek(next);
  };
  const goToThisWeek = () => {
    const m = mondayOfKey(todayKey);
    setWeekMonday(m);
    syncMonthToWeek(m);
  };
  const switchToWeekMode = () => {
    // 주간 진입 시 현재 보고 있는 달 안의 주로 정렬(이번 달이면 이번 주).
    const anchor =
      viewYear === today.getFullYear() && viewMonth === today.getMonth() + 1
        ? todayKey
        : `${viewYear}-${String(viewMonth).padStart(2, '0')}-01`;
    setWeekMonday(mondayOfKey(anchor));
    setCalMode('week');
  };
  // 월간 셀 메모 뱃지 클릭 → 그 날짜가 속한 주의 주간 뷰로 점프.
  const jumpToWeekOf = (dateKey: string) => {
    const m = mondayOfKey(dateKey);
    setWeekMonday(m);
    syncMonthToWeek(m);
    setCalMode('week');
  };

  // ── 주간 뷰 메모 ──────────────────────────────────────────────────────
  const [memos, setMemos] = useState<CalendarMemoDto[]>([]);
  const [memoDrafts, setMemoDrafts] = useState<Record<string, string>>({});
  const [memoSubmitting, setMemoSubmitting] = useState<Set<string>>(new Set());
  const [memoDeletingIds, setMemoDeletingIds] = useState<Set<number>>(new Set());
  // 인라인 메모 입력창이 펼쳐진 날짜키 집합(평소엔 "+ 메모" 고스트 버튼).
  const [openMemoInputs, setOpenMemoInputs] = useState<Set<string>>(new Set());

  // 조회 범위: 주간이면 그 주 월~금, 월간이면 현재 보고 있는 달 1일~말일(같은 API 재사용, 새 엔드포인트 없음).
  const memoRange = useMemo<[string, string]>(() => {
    if (calMode === 'week') return [weekDates[0], weekDates[4]];
    const mm = String(viewMonth).padStart(2, '0');
    const lastDay = new Date(viewYear, viewMonth, 0).getDate();
    return [`${viewYear}-${mm}-01`, `${viewYear}-${mm}-${String(lastDay).padStart(2, '0')}`];
  }, [calMode, weekDates, viewYear, viewMonth]);

  const loadMemos = useCallback(() => {
    fetchCalendarMemos(apiBaseUrl, memoRange[0], memoRange[1])
      .then(setMemos)
      .catch(() => {
        /* 메모 조회 실패는 조용히(백엔드 병렬 구현 중일 수 있음). */
      });
  }, [apiBaseUrl, memoRange]);

  // 주/월이 바뀌거나 모드가 바뀔 때 메모 로드(두 모드 모두 메모 표시).
  useEffect(() => {
    loadMemos();
  }, [loadMemos]);

  // 켜둔 화면(캘린더 전용 등)에서 다른 사람이 추가한 메모도 새로고침 없이 보이게 — 10초 배경 재조회.
  // 메모 등록은 SSE 신호를 안 쏘므로 폴링이 유일한 갱신 경로. 조회가 가벼워(월 범위·인덱스) 부담 없음.
  useEffect(() => {
    const timer = window.setInterval(loadMemos, 10 * 1000);
    return () => window.clearInterval(timer);
  }, [loadMemos]);

  const memosByDate = useMemo(() => {
    const map = new Map<string, CalendarMemoDto[]>();
    for (const memo of memos) {
      const list = map.get(memo.memoDate);
      if (list) list.push(memo);
      else map.set(memo.memoDate, [memo]);
    }
    return map;
  }, [memos]);

  const handleAddMemo = async (dateKey: string) => {
    const content = (memoDrafts[dateKey] ?? '').trim();
    if (!content) return;
    setMemoSubmitting(prev => new Set(prev).add(dateKey));
    try {
      const created = await createCalendarMemo(apiBaseUrl, { memoDate: dateKey, content });
      setMemos(prev => [...prev, created]);
      setMemoDrafts(prev => ({ ...prev, [dateKey]: '' }));
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : '메모 추가에 실패했습니다.', 'error');
    } finally {
      setMemoSubmitting(prev => {
        const next = new Set(prev);
        next.delete(dateKey);
        return next;
      });
    }
  };

  const handleDeleteMemo = async (id: number) => {
    setMemoDeletingIds(prev => new Set(prev).add(id));
    try {
      await deleteCalendarMemo(apiBaseUrl, id);
      setMemos(prev => prev.filter(m => m.id !== id));
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : '메모 삭제에 실패했습니다.', 'error');
    } finally {
      setMemoDeletingIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // 한 날짜의 고객사 묶음 칩 목록을 렌더(월간 셀 / 금요일의 주말 묶음 / 주간 뷰가 공유).
  const renderDayEvents = (dateKey: string) =>
    (customerGroupsByDate.get(dateKey) ?? []).map(group => {
      const single = group.items.length === 1;
      const groupKey = `${dateKey}|${group.key}`;
      const expanded = expandedGroups.has(groupKey);
      const dragId = group.items[0].productId;
      // 다중 묶음 드래그용 합성 칩 — 묶음 안 모든 건의 SN 을 합쳐 한 번에 일괄 이동한다.
      // (백엔드 일괄 변경 API 가 productIds 배열을 받으므로 단일 칩과 같은 경로를 탄다.)
      const dragItem: ChipItem = single
        ? group.items[0]
        : {
            ...group.items[0],
            productName: `${group.items.length}건 일괄`,
            groupCount: group.items.reduce((sum, it) => sum + it.groupCount, 0),
            productIds: group.items.flatMap(it => it.productIds),
          };
      return (
        <div className="engineer-calendar-custgroup" key={group.key}>
          <button
            type="button"
            className={`engineer-calendar-event engineer-calendar-custchip status-${group.status.toLowerCase()}${draggingItem?.productId === dragId ? ' is-dragging' : ''}${!single && expanded ? ' is-expanded' : ''}`}
            draggable={!isMovingDelivery}
            onDragStart={event => {
              setDraggingItem(dragItem);
              event.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={() => {
              setDraggingItem(null);
              setDragOverDateKey(null);
            }}
            onClick={() => {
              if (single) onOpenDetail(group.items[0]);
              else toggleGroupExpand(dateKey, group.key);
            }}
            title={`${group.customerName}${group.siteRegion ? ` · ${group.siteRegion}` : ''} · 총 ${group.totalQty}대 · ${group.items.length}건 · 끌어서 납품예정일 이동${single ? '' : ' · 눌러서 펼치기'}`}>
            <span className="engineer-event-dot" aria-hidden="true" />
            <span className="engineer-event-text">
              <span className="engineer-event-headline">{group.customerName}</span>
              <span className="engineer-event-sub">
                {single ? group.items[0].productName : `${group.items.length}건`}
                <span className="engineer-event-qty">{group.totalQty}대</span>
              </span>
              {/* 담당자 — 오른쪽 끝에 붙이면 제품명이 길 때 잘려서, 하위 칩과 같은 셋째 줄로.
                  단일 칩만(다중 묶음은 펼친 하위 칩이 건별 담당 표시). */}
              {single ? (
                <span
                  className={`engineer-event-assignee${group.items[0].assigneeName ? '' : ' is-unassigned'}`}>
                  담당{' '}
                  <em className="engineer-event-assignee-name">
                    {group.items[0].assigneeName ?? '미지정'}
                    {group.items[0].additionalAssigneeCount > 0
                      ? ` 외 ${group.items[0].additionalAssigneeCount}`
                      : ''}
                  </em>
                </span>
              ) : null}
            </span>
            {!single ? (
              <span className="engineer-custchip-caret" aria-hidden="true">
                {expanded ? '▴' : '▾'}
              </span>
            ) : null}
          </button>
          {!single && expanded ? (
            <div className="engineer-calendar-subevents">
              {group.items.map(item => (
                <button
                  type="button"
                  className={`engineer-calendar-event engineer-calendar-subevent status-${item.status.toLowerCase()}${draggingItem?.productId === item.productId ? ' is-dragging' : ''}`}
                  key={`${item.productId}`}
                  draggable={!isMovingDelivery}
                  onDragStart={event => {
                    setDraggingItem(item);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => {
                    setDraggingItem(null);
                    setDragOverDateKey(null);
                  }}
                  onClick={() => onOpenDetail(item)}
                  title={`${item.productName} · ${item.groupCount}대 · ${item.assigneeName ?? '담당자 미지정'}${item.additionalAssigneeCount > 0 ? ` 외 ${item.additionalAssigneeCount}명` : ''} · ${statusLabel(item.status)} · 끌어서 납품예정일 이동`}>
                  <span className="engineer-event-dot" aria-hidden="true" />
                  <span className="engineer-event-text">
                    <span className="engineer-event-sub">
                      {item.productName}
                      <span className="engineer-event-qty">{item.groupCount}대</span>
                    </span>
                    <span
                      className={`engineer-event-assignee${item.assigneeName ? '' : ' is-unassigned'}`}>
                      담당{' '}
                      <em className="engineer-event-assignee-name">
                        {item.assigneeName ?? '미지정'}
                        {item.additionalAssigneeCount > 0 ? ` 외 ${item.additionalAssigneeCount}명` : ''}
                      </em>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      );
    });

  // 주간 뷰 한 날짜의 메모 리스트(포스트잇) + 인라인 추가 입력.
  const renderDayMemos = (dateKey: string) => {
    const dayMemos = memosByDate.get(dateKey) ?? [];
    const submitting = memoSubmitting.has(dateKey);
    const inputOpen = openMemoInputs.has(dateKey);
    const closeInput = () =>
      setOpenMemoInputs(prev => {
        const next = new Set(prev);
        next.delete(dateKey);
        return next;
      });
    return (
      <div className="engineer-cal-memos">
        {dayMemos.map(memo => {
          const isOwn = currentUser?.id != null && memo.authorUserId === currentUser.id;
          // 이니셜 = 작성자명 첫 글자. 색 = authorUserId 안정 해시(id % 6), 탈퇴(null)=중립.
          const initial = (memo.authorName ?? '?').trim().charAt(0) || '?';
          const paletteIdx = memo.authorUserId == null ? 'x' : String(memo.authorUserId % 6);
          const time =
            memo.createdAt && memo.createdAt.length >= 16 ? memo.createdAt.slice(11, 16) : '';
          return (
            <div className="engineer-cal-memo" key={memo.id}>
              <span
                className={`engineer-cal-memo-badge engineer-cal-memo-badge--${paletteIdx}`}
                aria-hidden="true">
                {initial}
              </span>
              <span className="engineer-cal-memo-body">
                <span className="engineer-cal-memo-text">📌 {memo.content}</span>
                <span className="engineer-cal-memo-foot">
                  <span className="engineer-cal-memo-author">{memo.authorName}</span>
                  {time ? (
                    <span className="engineer-cal-memo-time" title={memo.createdAt}>
                      {time}
                    </span>
                  ) : null}
                </span>
              </span>
              {isOwn ? (
                <button
                  type="button"
                  className="engineer-cal-memo-del"
                  disabled={memoDeletingIds.has(memo.id)}
                  onClick={() => void handleDeleteMemo(memo.id)}
                  aria-label="메모 삭제">
                  ✕
                </button>
              ) : null}
            </div>
          );
        })}
        {inputOpen ? (
          <input
            type="text"
            className="engineer-cal-memo-input"
            placeholder="현장 특이사항·담당자 조율 메모…"
            autoFocus
            value={memoDrafts[dateKey] ?? ''}
            disabled={submitting}
            onChange={e => setMemoDrafts(prev => ({ ...prev, [dateKey]: e.target.value }))}
            onBlur={() => {
              if (!(memoDrafts[dateKey] ?? '').trim()) closeInput();
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAddMemo(dateKey);
              } else if (e.key === 'Escape') {
                closeInput();
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="engineer-cal-memo-add"
            onClick={() => setOpenMemoInputs(prev => new Set(prev).add(dateKey))}>
            + 메모
          </button>
        )}
      </div>
    );
  };

  // 백엔드 EngineerDashboardSummaryDto 는 항상 팀 전체 기준 집계(per-user 미적용)이므로 팀 전체 라벨 고정.
  const calendarTitleSuffix = '납품 일정';

  return (
    <>
      <section className={`panel engineer-calendar-panel${calendarOnly ? ' engineer-calendar-kiosk' : ''}`}>
        <div className="panel-heading">
          <div>
            <div className="section-label">Delivery Calendar</div>
            <h3>
              {calMode === 'week'
                ? `${weekDates[0]} ~ ${weekDates[4]} ${calendarTitleSuffix}`
                : `${viewYear}년 ${viewMonth}월 ${calendarTitleSuffix}`}
            </h3>
            <p className="panel-copy">
              날짜 칸에 거래처·지역과 납품 서버가 표시됩니다. 일정을 눌러 상세를 확인하세요.
            </p>
          </div>
          <div className="engineer-calendar-nav">
            <div className="engineer-calendar-legend" aria-hidden="true">
              <span className="engineer-calendar-legend-item">
                <span className="engineer-event-dot engineer-legend-dot--qc-pending" />
                QC대기
              </span>
              <span className="engineer-calendar-legend-item">
                <span className="engineer-event-dot engineer-legend-dot--pending" />
                배정 대기
              </span>
              <span className="engineer-calendar-legend-item">
                <span className="engineer-event-dot engineer-legend-dot--in-delivery" />
                납품중
              </span>
              <span className="engineer-calendar-legend-item">
                <span className="engineer-event-dot engineer-legend-dot--delivered" />
                납품완료
              </span>
            </div>
            {/* 월간/주간 토글 (TimeTree 스타일 세그먼트) */}
            <div className="engineer-cal-modetoggle" role="group" aria-label="달력 보기 전환">
              <button
                type="button"
                className={`engineer-cal-modebtn${calMode === 'month' ? ' is-active' : ''}`}
                aria-pressed={calMode === 'month'}
                onClick={() => setCalMode('month')}>
                월간
              </button>
              <button
                type="button"
                className={`engineer-cal-modebtn${calMode === 'week' ? ' is-active' : ''}`}
                aria-pressed={calMode === 'week'}
                onClick={switchToWeekMode}>
                주간
              </button>
            </div>
            <div className="engineer-calendar-nav-buttons">
              {calMode === 'week' ? (
                <>
                  <button className="light-button" onClick={goToPreviousWeek} type="button">
                    ‹ 이전주
                  </button>
                  <button className="light-button" onClick={goToThisWeek} type="button">
                    이번주
                  </button>
                  <button className="light-button" onClick={goToNextWeek} type="button">
                    다음주 ›
                  </button>
                </>
              ) : (
                <>
                  <button className="light-button" onClick={goToPreviousMonth} type="button">
                    ‹ 이전달
                  </button>
                  <button className="light-button" onClick={goToThisMonth} type="button">
                    오늘
                  </button>
                  <button className="light-button" onClick={goToNextMonth} type="button">
                    다음달 ›
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {isLoading ? <p className="panel-copy">일정을 불러오는 중…</p> : null}

        {calMode === 'week' ? (
          <div className="engineer-calendar-grid engineer-week-grid" role="grid">
            {weekDates.map((dateKey, index) => {
              const [, , dd] = dateKey.split('-');
              const isToday = dateKey === todayKey;
              const cellClassNames = [
                'engineer-calendar-cell engineer-week-cell',
                isToday ? 'is-today' : '',
                draggingItem && dragOverDateKey === dateKey && draggingItem.deliveryDate !== dateKey
                  ? 'is-drop-target'
                  : '',
              ]
                .filter(Boolean)
                .join(' ');
              const dayCount = (schedulesByDate.get(dateKey) ?? []).length;
              return (
                <div
                  className={cellClassNames}
                  key={dateKey}
                  role="gridcell"
                  onDragOver={event => {
                    if (!draggingItem) return;
                    event.preventDefault();
                    if (dragOverDateKey !== dateKey) setDragOverDateKey(dateKey);
                  }}
                  onDragLeave={() => {
                    if (dragOverDateKey === dateKey) setDragOverDateKey(null);
                  }}
                  onDrop={event => {
                    event.preventDefault();
                    const dropped = draggingItem;
                    setDragOverDateKey(null);
                    setDraggingItem(null);
                    if (dropped) openMovePrompt(dropped, dateKey);
                  }}>
                  <div className="engineer-calendar-cell-head">
                    <span className="engineer-calendar-date">
                      {WEEKDAY_LABELS[index]} {dd}
                    </span>
                    {dayCount > 0 ? (
                      <span className="engineer-calendar-count">{dayCount}</span>
                    ) : null}
                  </div>
                  <div className="engineer-calendar-events">{renderDayEvents(dateKey)}</div>
                  {renderDayMemos(dateKey)}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="engineer-calendar-grid" role="grid">
            {WEEKDAY_LABELS.map(weekday => (
              <div className="engineer-calendar-weekday" key={weekday} role="columnheader">
                {weekday}
              </div>
            ))}

            {calendarCells.map(cell => {
              // "납품건은 그 날짜가 현재 표시 중인 달일 때만 보인다" — 그리드 채움용 다른 달 칸은 빈 placeholder.
              const isOutside = !cell.isCurrentMonth;
              const monthPrefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}`;
              const daySchedules = isOutside ? [] : (schedulesByDate.get(cell.dateKey) ?? []);
              // 금요일 셀의 주말(토·일) 묶음 — 이번 달 주말만 카운트/표시.
              //  월 시작이 토/일이면 그 주말이 걸린 금요일은 지난달(outside) 칸이라, outside 여도 이번 달
              //  주말 건이 있으면 묶음은 계속 노출한다(1·2일 주말 유실 방지). 월말 금요일에 붙은 다음달
              //  토/일은 이제 다음달 소관이므로 제외된다.
              const weekendKeys = (cell.weekendKeys ?? []).filter(k => k.startsWith(monthPrefix));
              const weekendCount = weekendKeys.reduce(
                (sum, k) => sum + (schedulesByDate.get(k)?.length ?? 0),
                0,
              );
              const weekendExpanded = expandedDays.has(`weekend|${cell.dateKey}`);
              // outside 칸은 이번 달 주말 묶음을 얹을 때만 내용이 있고, 그 외엔 완전 빈 칸.
              const isEmpty = isOutside && weekendCount === 0;
              const dropEnabled = !isOutside;
              const cellClassNames = [
                'engineer-calendar-cell',
                isOutside ? 'is-outside' : '',
                isEmpty ? 'is-empty' : '',
                cell.isToday ? 'is-today' : '',
                daySchedules.length > 0 ? 'has-events' : '',
                dropEnabled &&
                draggingItem &&
                dragOverDateKey === cell.dateKey &&
                draggingItem.deliveryDate !== cell.dateKey
                  ? 'is-drop-target'
                  : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <div
                  className={cellClassNames}
                  key={cell.dateKey}
                  role="gridcell"
                  onDragOver={dropEnabled ? event => {
                    if (!draggingItem) return;
                    event.preventDefault();
                    if (dragOverDateKey !== cell.dateKey) setDragOverDateKey(cell.dateKey);
                  } : undefined}
                  onDragLeave={dropEnabled ? () => {
                    if (dragOverDateKey === cell.dateKey) setDragOverDateKey(null);
                  } : undefined}
                  onDrop={dropEnabled ? event => {
                    event.preventDefault();
                    const dropped = draggingItem;
                    setDragOverDateKey(null);
                    setDraggingItem(null);
                    if (dropped) openMovePrompt(dropped, cell.dateKey);
                  } : undefined}>
                  {isOutside ? null : (
                    <div className="engineer-calendar-cell-head">
                      <span className="engineer-calendar-date">{cell.dayOfMonth}</span>
                      {(memosByDate.get(cell.dateKey)?.length ?? 0) > 0 ? (
                        <button
                          type="button"
                          className="engineer-calendar-memobadge"
                          title={`메모 ${memosByDate.get(cell.dateKey)!.length}개 · 눌러서 주간 뷰로`}
                          onClick={e => {
                            e.stopPropagation();
                            jumpToWeekOf(cell.dateKey);
                          }}>
                          📝
                          {memosByDate.get(cell.dateKey)!.length > 1
                            ? memosByDate.get(cell.dateKey)!.length
                            : ''}
                          {' 메모 있음'}
                        </button>
                      ) : null}
                      {daySchedules.length > 0 ? (
                        <span className="engineer-calendar-count">{daySchedules.length}</span>
                      ) : null}
                    </div>
                  )}
                  <div className="engineer-calendar-events">
                    {isOutside ? null : renderDayEvents(cell.dateKey)}
                    {weekendCount > 0 ? (
                      <div className="engineer-calendar-weekend">
                        <button
                          type="button"
                          className="engineer-calendar-more engineer-weekend-toggle"
                          onClick={() => toggleDayExpand(`weekend|${cell.dateKey}`)}>
                          {weekendExpanded ? '▴ ' : '▾ '}
                          주말(토/일) {weekendCount}건
                        </button>
                        {weekendExpanded
                          ? weekendKeys.map(k => {
                              const [, wm, wd] = k.split('-');
                              if ((schedulesByDate.get(k)?.length ?? 0) === 0) return null;
                              return (
                                <div className="engineer-weekend-day" key={k}>
                                  <div className="engineer-weekend-daylabel">{Number(wm)}/{Number(wd)}</div>
                                  {renderDayEvents(k)}
                                </div>
                              );
                            })
                          : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {movePrompt ? (
        <div
          className="engineer-detail-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => !isMovingDelivery && setMovePrompt(null)}>
          <div
            className="engineer-detail-card engineer-move-card"
            onClick={event => event.stopPropagation()}>
            <header className="engineer-detail-head">
              <div className="engineer-detail-title">
                <h3>납품예정일 이동</h3>
              </div>
              <button
                className="engineer-detail-close"
                onClick={() => setMovePrompt(null)}
                disabled={isMovingDelivery}
                type="button"
                aria-label="닫기">
                ✕
              </button>
            </header>
            <div className="engineer-detail-body">
              <p className="engineer-move-summary">
                「{movePrompt.item.productName} ×{movePrompt.maxQty}」 예정일{' '}
                {formatDate(movePrompt.item.deliveryDate)} → {formatDate(movePrompt.targetDateKey)}
              </p>
              <label className="engineer-move-qty">
                <span>이동 대수</span>
                <input
                  type="number"
                  className="text-input is-small"
                  min={1}
                  max={movePrompt.maxQty}
                  value={moveQty}
                  disabled={isMovingDelivery}
                  onChange={e => {
                    const n = Number(e.target.value);
                    if (Number.isNaN(n)) return;
                    setMoveQty(Math.max(1, Math.min(n, movePrompt.maxQty)));
                  }}
                />
                <span className="engineer-move-qty-max">/ {movePrompt.maxQty}대</span>
              </label>
              <small className="engineer-detail-edit-note">
                앞 번호 SN부터 이동돼요. 남은 대수는 원래 날짜에 남아 분할됩니다.
                납품완료된 건은 제외됩니다.
              </small>
              <div className="engineer-detail-edit-buttons">
                <button
                  className="ghost-button"
                  onClick={() => setMovePrompt(null)}
                  disabled={isMovingDelivery}
                  type="button">
                  취소
                </button>
                <button
                  className="primary-button"
                  onClick={() => void handleConfirmMove()}
                  disabled={isMovingDelivery}
                  type="button">
                  {isMovingDelivery ? '이동 중…' : '이동'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
