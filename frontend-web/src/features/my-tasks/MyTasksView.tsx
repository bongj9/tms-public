import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getCoreRowModel,
  getExpandedRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ExpandedState,
  type SortingState,
} from '@tanstack/react-table';

import {
  confirmProductDelivered,
  deleteAsRequest,
  deleteIssueRequest,
  getNotifications,
  getUnreadBroadcastRefs,
  markNotificationRead,
  removeSelfFromDelivery,
  searchAsRequests,
  searchIssueRequests,
  updateAsRequest,
  updateIssueRequest,
} from '../../api';
import { fetchGroupDetail, searchProducts } from '../../api/productQueryApi';
import { DeliveryTeamCombobox } from '../../components/DeliveryTeamCombobox';
import { AsStatusPill } from '../../components/AsStatusPill';
import { IssueStatusPill } from '../../components/IssueStatusPill';
import { StatusPill } from '../../components/StatusPill';
import { TodayScheduleCard } from '../../components/TodayScheduleCard';
import type {
  AppUserDto,
  AsRequestDto,
  AsStatus,
  BroadcastRefDto,
  InventoryBundle,
  IssueRequestDto,
  IssueStatus,
  ProductGroupRow,
} from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import {
  DELIVERABLE_STATUSES,
  formatDate,
  isDeliverableStatus,
  preDeliveryStageWarning,
} from '../../utils/format';
import type { AsFormState } from '../as-management/AsManagementView';
import type { IssueFormState } from '../issue-management/IssueCreateForm';
import { AsDetailPanel } from '../as-management/AsDetailPanel';
import { IssueDetailPanel } from '../issue-management/IssueDetailPanel';
import { WeeklyBoardView } from '../dashboard/WeeklyBoardView';
import { GroupDetailModal } from '../deliveries/GroupDetailModal';

// 팀 현황(TeamRoster) — 요청으로 화면에서 일시 숨김. 컴포넌트/데이터 로직은 그대로 보존하며,
// 이 플래그만 true 로 바꾸면 로스터 렌더 + 관련 팀 데이터/미확인 refs 조회가 다시 살아난다.
const SHOW_TEAM_ROSTER = false;

// 내 업무 섹션 위치 변경 — 섹션 key 고정. 순서는 개인별 localStorage(myTasks.sectionOrder.<userId>)에 저장.
type SectionKey = 'delivery' | 'assign' | 'schedule' | 'as' | 'issue';

function loadSectionOrder(key: string | null): SectionKey[] {
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is SectionKey => typeof x === 'string') : [];
  } catch {
    // 파싱 실패(손상된 값 등)는 무시하고 기본 순서로 폴백.
    return [];
  }
}

// 방어적 병합: 저장값 중 알 수 없는 key 는 무시(base 에 없는 것 제외), base 에 있는데 저장값에 빠진 key 는
// 뒤에 붙임 → 나중에 섹션이 추가돼도 저장된 옛 순서가 새 섹션을 통째로 떨어뜨리지 않게.
function mergeSectionOrder(saved: SectionKey[], base: SectionKey[]): SectionKey[] {
  const known = new Set(base);
  const seen = new Set<SectionKey>();
  const result: SectionKey[] = [];
  for (const k of saved) {
    if (known.has(k) && !seen.has(k)) {
      result.push(k);
      seen.add(k);
    }
  }
  for (const k of base) {
    if (!seen.has(k)) result.push(k);
  }
  return result;
}

/**
 * "내 업무" — 로그인한 사용자의 역할에 맞춰 지금 처리해야 할 것만 모아 보여준다.
 * 다른 탭으로 보내지 않고 이 화면에서 바로 처리한다(QC완료/납품완료 체크/담당자 지정/A/S 처리).
 *  - 생산팀(PRODUCTION): 이번 주 QC 확인할 건 → 체크 시 QC완료(배정 대기 전이)
 *  - 기술지원팀(ENGINEER): 내 납품(납품완료 체크) · 배정 대기(담당자 지정) · 내 담당 A/S(상세 인라인)
 *  - 관리자(ADMIN): 위 전체를 팀 기준으로(본인 한정 없이) 표시
 *  영업(SALES)은 이 탭을 보지 않는다(App 의 visibleTabs 에서 제외).
 */
export function MyTasksView({
  apiBaseUrl,
  bundle,
  currentUser,
  users,
  onStartAsIntake,
  onStartIssueIntake,
  onNotify,
  onRefresh,
  onBroadcastRead,
  focusSection,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  users: AppUserDto[];
  // TimeTree 일정 → AS접수 폼 시드(공용 카드에서 호출). 부모(App)가 AS 탭으로 전환하며 prefill 전달.
  onStartAsIntake: (prefill: Partial<AsFormState>) => void;
  // TimeTree 일정 → 이슈접수 폼 시드. 부모(App)가 이슈 탭으로 전환하며 prefill 전달.
  onStartIssueIntake: (prefill: Partial<IssueFormState>) => void;
  onNotify: NotifyHandler;
  onRefresh?: (options?: RefreshOptions) => Promise<InventoryBundle>;
  // 로스터에서 브로드캐스트 알림을 읽음처리했을 때 부모(App)의 탭 배지 폴링을 즉시 재실행하도록 알림.
  onBroadcastRead?: () => void;
  // 알림 클릭 → 특정 섹션 자동 펼침 신호. section=펼칠 섹션 key, nonce=매 클릭 증가(연타 재발화). null=신호 없음.
  focusSection?: { section: string; nonce: number } | null;
}) {
  const role = currentUser?.role ?? null;
  const myId = currentUser?.id ?? null;
  const isAdmin = role === 'ADMIN';
  // 부장·상무·소장·실장은 서버 가드 없이 프론트 판단으로 팀 전체를 본다(백엔드 JobTitleRank>=50 계약 거울).
  // ADMIN 과 동치로 취급. 실장은 현재 DB에 없어 실질 영향 0이나 계약 정렬 위해 포함.
  const isSupervisor =
    currentUser?.jobTitle === '부장' ||
    currentUser?.jobTitle === '상무' ||
    currentUser?.jobTitle === '소장' ||
    currentUser?.jobTitle === '실장';
  const isTeamView = isAdmin || isSupervisor;
  const showQc = role === 'PRODUCTION' || isAdmin;
  const showEngineer = role === 'ENGINEER' || isTeamView;
  // 배정 대기(담당자 미정) 섹션은 배정 권한자(ADMIN·부장급 팀뷰)에게만 의미가 있어
  // 기술지원팀 사원~차장에게는 숨긴다. 저장된 sectionOrder 는 건드리지 않고 렌더에서만 제외.
  const showAssignSection = isTeamView;
  // 순수 기술지원팀(ENGINEER, 팀뷰 아님)만 업무 흐름 순서로 재배치 + 현황 섹션 접기.
  // 팀뷰(ADMIN/부장/상무)·그 외는 기존 순서·동작 그대로 유지.
  const isEngineerFlow = role === 'ENGINEER' && !isTeamView;
  // 재배치(납품·배정대기 우선) 대상: ENGINEER 개인뷰 + 직급 관리자(부장/상무/소장) 팀뷰.
  // ADMIN 팀뷰는 기존 순서 유지 — 직급 관리자와 달리 전사 관리 관점이라 별도 판단(요청서 §1 fallback).
  const isReorderFlow = isEngineerFlow || isSupervisor;

  // 섹션 위치 변경 — 역할별 기본 순서(저장값 없을 때) + 개인 저장 순서 병합. 저장값이 기본을 덮어씀.
  const defaultSectionOrder = useMemo<SectionKey[]>(
    () =>
      isReorderFlow
        ? isSupervisor
          ? ['assign', 'delivery', 'schedule', 'as', 'issue']
          : ['delivery', 'assign', 'schedule', 'as', 'issue']
        : ['schedule', 'as', 'issue', 'delivery', 'assign'],
    [isReorderFlow, isSupervisor],
  );
  const orderStorageKey = myId != null ? `myTasks.sectionOrder.${myId}` : null;
  const [sectionOrder, setSectionOrder] = useState<SectionKey[]>(() =>
    mergeSectionOrder(loadSectionOrder(orderStorageKey), defaultSectionOrder),
  );
  const [reorderMode, setReorderMode] = useState(false);
  const [dragKey, setDragKey] = useState<SectionKey | null>(null);
  const applySectionOrder = useCallback(
    (next: SectionKey[]) => {
      setSectionOrder(next);
      if (orderStorageKey) {
        try {
          localStorage.setItem(orderStorageKey, JSON.stringify(next));
        } catch {
          /* 저장 실패는 무시(다음 조작 때 재시도). */
        }
      }
    },
    [orderStorageKey],
  );
  const resetSectionOrder = useCallback(() => {
    if (orderStorageKey) {
      try {
        localStorage.removeItem(orderStorageKey);
      } catch {
        /* 무시 */
      }
    }
    setSectionOrder(defaultSectionOrder);
  }, [orderStorageKey, defaultSectionOrder]);
  const moveSection = useCallback(
    (key: SectionKey, dir: -1 | 1) => {
      // 보이는 순서 기준으로 스왑 — 숨긴 섹션(배정 대기)과 스왑하면 겉보기 무동작이 된다.
      // 숨긴 키는 mergeSectionOrder 가 뒤에 이어붙여 보존(해당 사용자에겐 어차피 미노출).
      const vis = showAssignSection ? [...sectionOrder] : sectionOrder.filter(k => k !== 'assign');
      const i = vis.indexOf(key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= vis.length) return;
      [vis[i], vis[j]] = [vis[j], vis[i]];
      applySectionOrder(mergeSectionOrder(vis, sectionOrder));
    },
    [sectionOrder, showAssignSection, applySectionOrder],
  );
  const dropOnSection = useCallback(
    (targetKey: SectionKey) => {
      if (!dragKey || dragKey === targetKey) return;
      const next = sectionOrder.filter(k => k !== dragKey);
      next.splice(next.indexOf(targetKey), 0, dragKey);
      applySectionOrder(next);
      setDragKey(null);
    },
    [dragKey, sectionOrder, applySectionOrder],
  );

  const engineerUsers = useMemo(
    () => users.filter(u => u.status !== 'INACTIVE' && u.role === 'ENGINEER'),
    [users],
  );
  // 팀뷰는 아래 섹션을 팀 전체로 본다(직원별 확인은 상단 로스터의 인라인 펼침으로). 비팀뷰는 본인(myId).
  const effectiveFilterId = isTeamView ? null : myId;
  // 이번 주 미확인 브로드캐스트 참조 — 로스터 미확인 카운트(actor별)와 항목별 점(●) 둘 다 여기서 파생.
  // 주간 리셋은 백엔드 창(weekStart)에서 자동. 팀뷰일 때만 조회.
  const [broadcastRefs, setBroadcastRefs] = useState<BroadcastRefDto[]>([]);
  const refreshBroadcastRefs = useCallback(() => {
    getUnreadBroadcastRefs(apiBaseUrl).then(setBroadcastRefs).catch(() => {});
  }, [apiBaseUrl]);
  useEffect(() => {
    if (!isTeamView || !SHOW_TEAM_ROSTER) return;
    refreshBroadcastRefs();
  }, [isTeamView, refreshBroadcastRefs]);

  // 로스터에서 A/S·이슈 항목을 열람하면 그 건의 미확인 브로드캐스트 알림(linkType+linkRef 매칭)을 읽음처리.
  // 읽음 후 refs 재조회 → 그 항목의 점(●) 소거 + actor 카운트 감소. 부모의 탭 배지(ByTab) 폴링도 재실행.
  const markBroadcastRead = useCallback(
    async (linkType: string, refId: number) => {
      try {
        const list = await getNotifications(apiBaseUrl);
        const targets = list.filter(
          n => n.id != null && !n.isRead && n.linkType === linkType && n.linkRef === String(refId),
        );
        if (targets.length === 0) return;
        await Promise.all(targets.map(n => markNotificationRead(apiBaseUrl, n.id as number)));
        refreshBroadcastRefs();
        onBroadcastRead?.();
      } catch {
        /* 읽음처리 실패는 조용히 무시(열람 자체는 이미 됨). */
      }
    },
    [apiBaseUrl, refreshBroadcastRefs, onBroadcastRead],
  );

  // 생산팀/관리자 — QC·조립을 한 화면에서 처리하는 주간 작업 보드(WeeklyBoardView)를 그대로 가져온다.
  // 보드가 보고하는 이번 주 묶음 수만 상단 요약(처리할 항목 N건)에 합산한다.
  const [weeklyGroupCount, setWeeklyGroupCount] = useState(0);
  const [myInDelivery, setMyInDelivery] = useState<ProductGroupRow[]>([]);
  const [assignPending, setAssignPending] = useState<ProductGroupRow[]>([]);
  const [myAs, setMyAs] = useState<AsRequestDto[]>([]);
  const [myIssues, setMyIssues] = useState<IssueRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmBusy, setConfirmBusy] = useState<Set<number>>(new Set());
  // "모두 납품완료" 일괄 처리 진행 상태(전체 비활성화 + i/N 표시).
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(0);
  const [asExpandedId, setAsExpandedId] = useState<number | null>(null);
  const [issueExpandedId, setIssueExpandedId] = useState<number | null>(null);
  // 팀 현황 로스터(콕핏) — 팀 전체 집계용. 상태 필터(미처리만/전체)를 클라에서 적용하려 원본 그대로 보관.
  // ponytail: 필터=전체일 땐 reload 조회와 겹치지만 콕핏 독립성 위해 별도 조회. 갱신은 팀뷰 진입 1회 —
  // 로스터에서 처리해도 카운트 실시간 반영 X(다음 진입 시 최신화). 모니터링 스냅샷이라 허용.
  const [teamAs, setTeamAs] = useState<AsRequestDto[]>([]);
  const [teamIssues, setTeamIssues] = useState<IssueRequestDto[]>([]);
  const [teamDelivery, setTeamDelivery] = useState<ProductGroupRow[]>([]);
  useEffect(() => {
    if (!isTeamView || !SHOW_TEAM_ROSTER) return;
    let cancelled = false;
    Promise.all([
      searchAsRequests(apiBaseUrl, '', null, null),
      searchIssueRequests(apiBaseUrl, '', null, null),
      searchProducts(apiBaseUrl, { page: 0, size: 200, sort: 'shipDate,desc', status: 'IN_DELIVERY' }),
    ])
      .then(([asList, issueList, delivery]) => {
        if (cancelled) return;
        setTeamAs(asList ?? []);
        setTeamIssues(issueList ?? []);
        setTeamDelivery(delivery.content ?? []);
      })
      .catch(() => {
        /* 로스터 조회 실패는 조용히 무시(본 흐름 차단 안 함). */
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, isTeamView]);
  const handleWeeklyCounts = useCallback((groupCount: number) => {
    setWeeklyGroupCount(groupCount);
  }, []);

  // 시스템(묶음) 행 클릭 시 납품이력과 동일한 상세 플로팅 창(GroupDetailModal)을 띄운다.
  // 동시에 여러 개 표시 — 배열 뒤쪽일수록 위(zIndex↑)에 쌓이고, 같은 묶음 재클릭 시 맨 앞으로.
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

  // "내 납품" 조회 — 납품완료 전 전 단계(QC대기/배정대기/납품중)에 나에게 지정된 건까지 모두 본다.
  // QC 완료 전에 담당자로 지정돼도 내업무에 떠야 하므로 status 단일 고정 대신 다중 statuses 로 조회.
  // 비관리자는 서버측 deliveredById 필터로 좁혀 받는다. 관리자는 deliveredById 생략(전체).
  const fetchMyInDelivery = useCallback(async (): Promise<ProductGroupRow[]> => {
    const res = await searchProducts(apiBaseUrl, {
      page: 0,
      size: 100,
      sort: 'shipDate,desc',
      // 조기 배정(QC완료 COMPLETED 포함) 건까지 모두 조회. DELIVERABLE_STATUSES = 백엔드 confirmDelivered 계약 거울.
      statuses: DELIVERABLE_STATUSES,
      ...(effectiveFilterId == null ? {} : { deliveredById: effectiveFilterId }),
    });
    return res.content ?? [];
  }, [apiBaseUrl, effectiveFilterId]);

  const reload = useCallback(async () => {
    if (!role) return;
    setLoading(true);
    try {
      const tasks: Promise<unknown>[] = [];
      // 생산팀 조립/QC 보드(WeeklyBoardView)는 자체 로드하므로 여기서 조회하지 않는다.
      if (showEngineer) {
        tasks.push(fetchMyInDelivery().then(rows => setMyInDelivery(rows)));
        tasks.push(
          searchProducts(apiBaseUrl, {
            page: 0,
            size: 100,
            sort: 'shipDate,desc',
            status: 'DELIVERY_PENDING',
          }).then(res => setAssignPending(res.content ?? [])),
        );
        tasks.push(
          // 비관리자는 서버측 handledById 필터로 좁혀 받는다. 관리자는 전체.
          // 서버는 상태 필터가 없으므로 RECEIVED 클라 필터는 유지.
          searchAsRequests(apiBaseUrl, '', null, effectiveFilterId).then(list =>
            setMyAs((list ?? []).filter(a => a.status === 'RECEIVED')),
          ),
        );
        tasks.push(
          // 미처리 이슈(OPEN) — A/S 와 동일 패턴. 서버 상태 필터 없어 OPEN 클라 필터.
          searchIssueRequests(apiBaseUrl, '', null, effectiveFilterId).then(list =>
            setMyIssues((list ?? []).filter(i => i.status === 'OPEN')),
          ),
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      onNotify(
        error instanceof Error ? `내 업무를 불러오지 못했습니다: ${error.message}` : '내 업무를 불러오지 못했습니다.',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, role, effectiveFilterId, showEngineer, fetchMyInDelivery, onNotify]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // 기술지원팀 — 납품완료 체크(묶음 전체). 납품이력과 동일 흐름.
  const handleConfirmDelivered = async (row: ProductGroupRow) => {
    if (row.customerId == null) return;
    if (
      !window.confirm(
        `${preDeliveryStageWarning(row.status)}${row.customerName} · ${row.productName} ${row.totalQty.toLocaleString()}대를 납품완료로 처리할까요?`,
      )
    )
      return;
    setConfirmBusy(prev => new Set(prev).add(row.groupId));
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
        // 일부/전체 실패 시에만 전체 재조회로 정확성 회복.
        await reload();
      } else {
        // 성공 시 전체 reload 대신 해당 그룹만 로컬 제거(DELIVERED 전이로 "내 납품"에서 빠짐).
        onNotify('납품완료로 처리되었습니다.', 'success');
        setMyInDelivery(prev => prev.filter(r => r.groupId !== row.groupId));
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '납품완료 처리 실패', 'error');
    } finally {
      setConfirmBusy(prev => {
        const next = new Set(prev);
        next.delete(row.groupId);
        return next;
      });
    }
  };

  // "모두 납품완료" — 납품완료 가능한 그룹을 일괄 처리. 단건 handleConfirmDelivered 로직 재사용하되
  // 개별 confirm 없이 일괄 confirm 한 번. 그룹 간 순차(동시 폭주 방지), 그룹 내는 기존처럼 병렬.
  // 실패 그룹(예: 담당자 아님 서버 403)은 성공 그룹만 목록에서 빼고 사유를 그대로 보고(프론트 우회 없음).
  // 팀뷰(effectiveFilterId==null)에선 담당자가 아무도 없는 건은 '배정 대기' 섹션 소관이라 납품 섹션에서 제외
  // (이중 표시 제거). 개인뷰는 서버 deliveredById 필터로 본인 배정 건만 오므로 그대로 통과.
  const visibleInDelivery = useMemo(
    () =>
      effectiveFilterId != null
        ? myInDelivery
        : myInDelivery.filter(r => r.deliveredById != null || r.additionalAssignees.length > 0),
    [myInDelivery, effectiveFilterId],
  );
  // 납품완료 버튼과 동일 게이트 — 담당자 본인 또는 팀뷰(ADMIN·부장/상무/소장)만 일괄 대상.
  const deliverableRows = useMemo(
    () =>
      visibleInDelivery.filter(
        r =>
          isDeliverableStatus(r.status) &&
          r.customerId != null &&
          (isTeamView || r.deliveredById === myId || r.additionalAssignees.some(a => a.id === myId)),
      ),
    [visibleInDelivery, isTeamView, myId],
  );
  const handleConfirmAllDelivered = async () => {
    const rows = deliverableRows;
    if (rows.length < 2) return;
    const summary =
      rows
        .slice(0, 3)
        .map(r => `${r.customerName}·${r.productName}`)
        .join(', ') + (rows.length > 3 ? ' 외' : '');
    if (!window.confirm(`납품 ${rows.length}건(${summary})을 모두 납품완료로 처리할까요?`)) return;
    setBulkBusy(true);
    setBulkProgress(0);
    const okIds: number[] = [];
    const failReasons: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      setBulkProgress(i + 1);
      if (row.customerId == null) continue;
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
          failReasons.push(`${row.customerName}: ${reason instanceof Error ? reason.message : '처리 실패'}`);
        } else {
          okIds.push(row.groupId);
        }
      } catch (error) {
        failReasons.push(`${row.customerName}: ${error instanceof Error ? error.message : '처리 실패'}`);
      }
    }
    // 성공 그룹만 로컬 제거(DELIVERED 전이로 "내 납품"에서 빠짐). 실패 그룹은 목록에 남겨 재시도 가능.
    if (okIds.length > 0) setMyInDelivery(prev => prev.filter(r => !okIds.includes(r.groupId)));
    setBulkBusy(false);
    if (failReasons.length === 0) {
      onNotify(`${okIds.length}건 납품완료 처리되었습니다.`, 'success');
    } else {
      onNotify(`${okIds.length}건 완료, ${failReasons.length}건 실패: ${failReasons.join(' / ')}`, 'error');
    }
  };

  // "내가 아니에요" — 자동 배정 오배정 정정. 납품완료와 동일한 그룹 단위로 동작:
  // 그룹 상세의 각 productId 에 대해 DELETE .../delivery-assignees/me 를 호출해 본인을 담당에서 제외.
  // 백엔드가 멱등(담당 아니면 no-op)이라 allSettled 로 병렬 처리 후, 성공 시 그 그룹을 로컬 목록에서 제거.
  const handleRemoveSelf = async (row: ProductGroupRow) => {
    if (row.customerId == null) return;
    if (!window.confirm('이 납품 담당에서 빠질까요?')) return;
    setConfirmBusy(prev => new Set(prev).add(row.groupId));
    try {
      const detail = await fetchGroupDetail(
        apiBaseUrl,
        row.customerId,
        row.shipDate ?? '',
        row.productName,
        row.siteId ?? null,
      );
      const results = await Promise.allSettled(
        detail.labels.map(l => removeSelfFromDelivery(apiBaseUrl, l.productId)),
      );
      const failed = results.filter(r => r.status === 'rejected');
      if (failed.length > 0) {
        const reason = (failed[0] as PromiseRejectedResult).reason;
        onNotify(reason instanceof Error ? reason.message : `${failed.length}건 처리 실패`, 'error');
        await reload();
      } else {
        onNotify('담당에서 제외되었습니다.', 'success');
        setMyInDelivery(prev => prev.filter(r => r.groupId !== row.groupId));
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '담당 제외 처리 실패', 'error');
    } finally {
      setConfirmBusy(prev => {
        const next = new Set(prev);
        next.delete(row.groupId);
        return next;
      });
    }
  };

  // A/S — 인라인 상세에서 상태 변경/삭제/수정(AsManagementView 와 동일 핸들러).
  const handleAsStatusChange = async (as: AsRequestDto, status: AsStatus) => {
    try {
      const updated = await updateAsRequest(apiBaseUrl, as.id, { status });
      if (updated.status === 'RECEIVED' && (isTeamView || updated.handledById === myId)) {
        setMyAs(prev => prev.map(r => (r.id === updated.id ? updated : r)));
      } else {
        setMyAs(prev => prev.filter(r => r.id !== updated.id));
        setAsExpandedId(prev => (prev === updated.id ? null : prev));
      }
      onNotify('상태 변경 완료', 'success');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '상태 변경 실패', 'error');
    }
  };
  const handleAsDelete = async (id: number) => {
    if (!window.confirm('이 기술지원 내역을 삭제하시겠습니까?')) return;
    try {
      await deleteAsRequest(apiBaseUrl, id);
      setMyAs(prev => prev.filter(r => r.id !== id));
      setAsExpandedId(prev => (prev === id ? null : prev));
      onNotify('삭제 완료', 'success');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '삭제 실패', 'error');
    }
  };
  // 행 [이관] — 상세를 열지 않고 담당자만 교체. 내 목록에서는 handleAsPatched 규칙대로 빠진다.
  const handleAsTransfer = async (as: AsRequestDto, userId: number) => {
    const target = users.find(u => u.id === userId);
    if (!window.confirm(`이 기술지원 건을 '${target?.userName ?? userId}' 담당으로 이관할까요?\n(새 담당자에게 배정 알림이 갑니다)`)) return;
    try {
      const updated = await updateAsRequest(apiBaseUrl, as.id, { handledById: userId });
      handleAsPatched(updated);
      onNotify(`'${target?.userName ?? ''}' 담당으로 이관했습니다.`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? `이관 실패: ${e.message}` : '이관 중 오류가 발생했습니다.', 'error');
    }
  };

  const handleAsPatched = (updated: AsRequestDto) => {
    // 패널 편집폼 저장 시에도 빠른 버튼(handleAsStatusChange)과 동일 정합 규칙 적용:
    // RECEIVED & 내 담당이면 교체, 아니면(COMPLETED 저장·타인에게 재배정 등) 목록·확장상태에서 제거.
    if (updated.status === 'RECEIVED' && (isTeamView || updated.handledById === myId)) {
      setMyAs(prev => prev.map(r => (r.id === updated.id ? updated : r)));
    } else {
      setMyAs(prev => prev.filter(r => r.id !== updated.id));
      setAsExpandedId(prev => (prev === updated.id ? null : prev));
    }
  };

  // 이슈 — A/S 와 동일 규칙(OPEN=미처리 기준). 인라인 상세에서 상태 변경/삭제/수정.
  const handleIssueStatusChange = async (issue: IssueRequestDto, status: IssueStatus) => {
    try {
      const updated = await updateIssueRequest(apiBaseUrl, issue.id, { status });
      if (updated.status === 'OPEN' && (isTeamView || updated.handledById === myId)) {
        setMyIssues(prev => prev.map(r => (r.id === updated.id ? updated : r)));
      } else {
        setMyIssues(prev => prev.filter(r => r.id !== updated.id));
        setIssueExpandedId(prev => (prev === updated.id ? null : prev));
      }
      onNotify('상태 변경 완료', 'success');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '상태 변경 실패', 'error');
    }
  };
  const handleIssueDelete = async (id: number) => {
    if (!window.confirm('이 이슈를 삭제하시겠습니까?')) return;
    try {
      await deleteIssueRequest(apiBaseUrl, id);
      setMyIssues(prev => prev.filter(r => r.id !== id));
      setIssueExpandedId(prev => (prev === id ? null : prev));
      onNotify('삭제 완료', 'success');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '삭제 실패', 'error');
    }
  };
  const handleIssuePatched = (updated: IssueRequestDto) => {
    if (updated.status === 'OPEN' && (isTeamView || updated.handledById === myId)) {
      setMyIssues(prev => prev.map(r => (r.id === updated.id ? updated : r)));
    } else {
      setMyIssues(prev => prev.filter(r => r.id !== updated.id));
      setIssueExpandedId(prev => (prev === updated.id ? null : prev));
    }
  };

  // 배정 대기에서 담당자 지정 → 묶음 전체 IN_DELIVERY 전이. 전체 reload 대신:
  // (1) 해당 행을 assignPending 에서 로컬 제거, (2) "내 납품"만 가볍게 재조회해 새 건 반영.
  const handleAssigned = (row: ProductGroupRow) => {
    setAssignPending(prev => prev.filter(r => r.groupId !== row.groupId));
    fetchMyInDelivery()
      .then(rows => setMyInDelivery(rows))
      .catch(() => {
        /* IN_DELIVERY 재조회 실패는 무시(다음 reload 시 정합). 토스트는 콤보박스가 담당. */
      });
  };

  const totalCount = useMemo(
    () =>
      (showQc ? weeklyGroupCount : 0) +
      (showEngineer
        ? visibleInDelivery.length +
          (showAssignSection ? assignPending.length : 0) +
          myAs.length +
          myIssues.length
        : 0),
    [showQc, showEngineer, showAssignSection, weeklyGroupCount, visibleInDelivery, assignPending, myAs, myIssues],
  );
  const greeting = currentUser?.userName ? `${currentUser.userName}님` : '';

  // 오늘 내 일정(TimeTree) — 대시보드와 동일 공용 카드. 출장 일정에서 바로 AS접수 가능.
  const scheduleCard = (
    <TodayScheduleCard
      apiBaseUrl={apiBaseUrl}
      currentUser={currentUser}
      onStartAsIntake={onStartAsIntake}
      onStartIssueIntake={onStartIssueIntake}
      collapsible
      defaultCollapsed
      expandSignal={focusSection?.section === 'schedule' ? focusSection.nonce : undefined}
    />
  );

  // 기술지원팀 섹션들을 각각 상수로 만들어 역할별 순서로 재배치한다(로직/핸들러는 그대로).
  const asSection = (
    <TaskSection
      title={isTeamView ? '미처리 기술지원' : '내 담당 기술지원'}
      hint="행을 누르면 펼쳐서 바로 처리(상태 변경·수정)할 수 있습니다."
      count={myAs.length}
      loading={loading}
      // 모든 섹션 토글 가능·기본 접힘. 헤더(제목+건수 뱃지) 클릭 시 펼침.
      collapsible
      emptyText={isTeamView ? '미처리 기술지원이 없습니다.' : '나에게 배정된 기술지원이 없습니다.'}>
      {myAs.map(as => (
        <div className="my-task-as" key={as.id}>
          <div
            className={`my-task-row is-clickable${asExpandedId === as.id ? ' is-open' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => setAsExpandedId(prev => (prev === as.id ? null : as.id))}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setAsExpandedId(prev => (prev === as.id ? null : as.id));
              }
            }}>
            <span className="my-task-main">
              <strong>{as.customerName ?? '고객사 미지정'}</strong>
              <small>{as.productName ?? as.freeProductInfo ?? as.issueSummary}</small>
              {/* 담당 교체로 나에게 온 건 — "이전 → 새" + (마우스 올리면) 누가 언제 넘겼는지. */}
              {as.recentHandlerChange ? (
                <small
                  className="my-task-handler-change"
                  title={
                    `담당 변경: ${as.recentHandlerChange}` +
                    (as.recentHandlerChangeBy
                      ? ` (변경: ${as.recentHandlerChangeBy}${as.recentHandlerChangeAt ? ` · ${formatDate(as.recentHandlerChangeAt)}` : ''})`
                      : '')
                  }>
                  <span className="as-handler-prev">{as.recentHandlerChange.split(' → ')[0]}</span>
                  <span className="as-handler-arrow"> → </span>
                  <strong>{as.recentHandlerChange.split(' → ')[1]}</strong>
                </small>
              ) : null}
            </span>
            <span className="my-task-meta">
              {as.status !== 'COMPLETED' ? (
                <select
                  className="as-row-transfer"
                  value=""
                  title="담당자 이관 — 선택하면 그 사람에게 넘어갑니다"
                  onClick={e => e.stopPropagation()}
                  onKeyDown={e => e.stopPropagation()}
                  onChange={e => {
                    e.stopPropagation();
                    const id = Number(e.target.value);
                    if (id) void handleAsTransfer(as, id);
                    e.target.value = '';
                  }}>
                  <option value="">이관</option>
                  {users
                    .filter(u => u.id != null && (u.role === 'ENGINEER' || u.role === 'ADMIN') && u.status === 'ACTIVE')
                    .filter(u => u.id !== as.handledById)
                    .map(u => (
                      <option key={u.id} value={u.id ?? ''}>
                        {u.userName}
                      </option>
                    ))}
                </select>
              ) : null}
              <AsStatusPill status={as.status} />
              <span>{formatDate(as.createdAt ?? '') || ''}</span>
            </span>
          </div>
          {asExpandedId === as.id ? (
            <AsDetailPanel
              apiBaseUrl={apiBaseUrl}
              as={as}
              users={users}
              onStatusChange={handleAsStatusChange}
              onDelete={handleAsDelete}
              onPatched={handleAsPatched}
              onNotify={onNotify}
            />
          ) : null}
        </div>
      ))}
    </TaskSection>
  );

  // 이슈 모니터링 — 미처리(OPEN) 이슈. A/S 와 동일 인라인 처리 UX.
  const issueSection = (
    <TaskSection
      title={isTeamView ? '미처리 이슈' : '내 담당 이슈'}
      hint="행을 누르면 펼쳐서 바로 처리(상태 변경·수정)할 수 있습니다."
      count={myIssues.length}
      loading={loading}
      collapsible
      emptyText={isTeamView ? '미처리 이슈가 없습니다.' : '나에게 배정된 이슈가 없습니다.'}>
      {myIssues.map(issue => (
        <div className="my-task-as" key={issue.id}>
          <div
            className={`my-task-row is-clickable${issueExpandedId === issue.id ? ' is-open' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => setIssueExpandedId(prev => (prev === issue.id ? null : issue.id))}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIssueExpandedId(prev => (prev === issue.id ? null : issue.id));
              }
            }}>
            <span className="my-task-main">
              <strong>{issue.customerName ?? '고객사 미지정'}</strong>
              <small>{issue.productName ?? issue.freeProductInfo ?? issue.issueSummary}</small>
            </span>
            <span className="my-task-meta">
              <IssueStatusPill status={issue.status} />
              <span>{formatDate(issue.issueDate ?? issue.createdAt ?? '') || ''}</span>
            </span>
          </div>
          {issueExpandedId === issue.id ? (
            <IssueDetailPanel
              apiBaseUrl={apiBaseUrl}
              issue={issue}
              users={users}
              onStatusChange={handleIssueStatusChange}
              onDelete={handleIssueDelete}
              onPatched={handleIssuePatched}
              onNotify={onNotify}
            />
          ) : null}
        </div>
      ))}
    </TaskSection>
  );

  const deliverySection = (
    <TaskSection
      title={isTeamView ? '납품' : '내 납품'}
      hint="납품완료 전 지정 건(QC대기·배정대기·납품중)입니다. 납품중은 여기서 바로 완료 체크할 수 있습니다."
      count={visibleInDelivery.length}
      loading={loading}
      collapsible
      expandSignal={focusSection?.section === 'delivery' ? focusSection.nonce : undefined}
      emptyText={isTeamView ? '납품 건이 없습니다.' : '나에게 배정된 납품 건이 없습니다.'}>
      {/* 납품완료 가능한 건이 2건 이상이면 목록 상단에 일괄 처리 버튼(개별 confirm 생략, 일괄 confirm 1회). */}
      {deliverableRows.length >= 2 ? (
        <div className="my-task-bulk">
          <button
            type="button"
            className="my-task-action primary"
            disabled={bulkBusy}
            onClick={() => void handleConfirmAllDelivered()}>
            {bulkBusy
              ? `처리 중… (${bulkProgress}/${deliverableRows.length})`
              : `모두 납품완료 (${deliverableRows.length}건)`}
          </button>
        </div>
      ) : null}
      {visibleInDelivery.map(row => (
        <div className="my-task-row" key={row.groupId}>
          <span
            className="my-task-main is-clickable"
            role="button"
            tabIndex={0}
            title="상세 보기"
            onClick={() => openDetail(row)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openDetail(row);
              }
            }}>
            <strong>{row.customerName}</strong>
            <small>
              {row.productName}
              {row.siteName ? ` · ${row.siteName}` : ''}
            </small>
          </span>
          <span className="my-task-meta">
            {row.status ? <StatusPill value={row.status} /> : null}
            <span className="my-task-qty">{row.totalQty.toLocaleString()}대</span>
            <span>납품일 {row.deliveryScheduledDate ?? '~'}</span>
            {row.deliveredByName ? <span>담당 {row.deliveredByName}</span> : null}
            {/* 대리 승인(승인자 ≠ 납품자)일 때만 누가 대신 완료했는지 표시 — 납품자 본인 혼동 방지. */}
            {row.deliveredConfirmedByName && row.deliveredConfirmedById !== row.deliveredById ? (
              <span className="my-task-approved-by">{row.deliveredConfirmedByName} 승인</span>
            ) : null}
          </span>
          {/* 납품완료 처리 — 조기 배정(QC대기/QC완료 포함) 건도 노출. 단계 경고는 confirm 에서.
              담당자 본인은 자기 건을, 팀뷰(ADMIN·부장/상무/소장)는 팀원 건도 대신 승인 완료할 수 있다.
              백엔드가 승인자(actor)를 기록하므로, 대리 승인 시 누가 눌렀는지 상세에 남는다. */}
          {isDeliverableStatus(row.status) &&
          (isTeamView || row.deliveredById === myId || row.additionalAssignees.some(a => a.id === myId)) ? (
            <button
              type="button"
              className="my-task-action primary"
              disabled={confirmBusy.has(row.groupId)}
              onClick={() => void handleConfirmDelivered(row)}>
              {confirmBusy.has(row.groupId) ? '처리 중…' : '납품완료'}
            </button>
          ) : null}
          {/* "내가 아니에요" — 자동 배정 오배정 정정. 이 건 담당(정/부)이 본인일 때만 노출. */}
          {row.deliveredById === myId || row.additionalAssignees.some(a => a.id === myId) ? (
            <button
              type="button"
              className="my-task-action"
              disabled={confirmBusy.has(row.groupId)}
              onClick={() => void handleRemoveSelf(row)}>
              내가 아니에요
            </button>
          ) : null}
        </div>
      ))}
    </TaskSection>
  );

  // 위치 변경 편집 모드에서 헤더만 보여줄 때 쓰는 라벨(내용 렌더 생략).
  const sectionTitles: Record<SectionKey, string> = {
    delivery: isTeamView ? '납품' : '내 납품',
    assign: '배정 대기 (담당자 미정)',
    schedule: '오늘 일정 · 출장 보고',
    as: isTeamView ? '미처리 기술지원' : '내 담당 기술지원',
    issue: isTeamView ? '미처리 이슈' : '내 담당 이슈',
  };

  const assignSection = (
    <TaskSection
      title="배정 대기 (담당자 미정)"
      hint="기술지원 담당자를 지정하면 납품중으로 넘어갑니다."
      count={assignPending.length}
      loading={loading}
      collapsible
      emptyText="배정 대기 중인 건이 없습니다.">
      {assignPending.map(row => (
        <div className="my-task-row" key={row.groupId}>
          <span
            className="my-task-main is-clickable"
            role="button"
            tabIndex={0}
            title="상세 보기"
            onClick={() => openDetail(row)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openDetail(row);
              }
            }}>
            <strong>{row.customerName}</strong>
            <small>
              {row.productName}
              {row.siteName ? ` · ${row.siteName}` : ''}
            </small>
          </span>
          <span className="my-task-meta">
            <span className="my-task-qty">{row.totalQty.toLocaleString()}대</span>
            <span>납품일 {row.deliveryScheduledDate ?? '~'}</span>
          </span>
          <span className="my-task-assign">
            {/* 납품 담당(주 1명 + 추가 다수)을 한 콤보에서 다중 지정 — 납품이력 상세와 동일 UX/컴포넌트. */}
            <DeliveryTeamCombobox
              apiBaseUrl={apiBaseUrl}
              groupKey={{
                customerId: row.customerId,
                shipDate: row.shipDate,
                productName: row.productName,
                siteId: row.siteId,
              }}
              deliveredById={row.deliveredById ?? null}
              deliveredByName={row.deliveredByName ?? null}
              additionalAssignees={row.additionalAssignees}
              engineerUsers={engineerUsers}
              currentUser={currentUser}
              onChanged={() => handleAssigned(row)}
              onNotify={onNotify}
            />
          </span>
        </div>
      ))}
    </TaskSection>
  );

  // 렌더·순서 편집에 쓰는 섹션 목록 — 배정 대기는 권한자에게만 노출.
  const visibleSectionOrder = showAssignSection
    ? sectionOrder
    : sectionOrder.filter(key => key !== 'assign');

  const sectionNodes: Record<SectionKey, React.ReactNode> = {
    delivery: deliverySection,
    assign: assignSection,
    schedule: scheduleCard,
    as: asSection,
    issue: issueSection,
  };

  return (
    <div className="my-tasks-view">
      <section className="hero-panel my-tasks-hero">
        <div className="hero-heading">
          <div className="section-label">My Work</div>
          <h2>{greeting ? `${greeting}, 오늘 처리할 일` : '내 업무'}</h2>
          <p>
            {loading
              ? '불러오는 중…'
              : totalCount > 0
                ? `처리할 항목 ${totalCount.toLocaleString()}건이 있습니다.`
                : '처리할 항목이 없습니다. 깔끔하네요 👍'}
          </p>
        </div>
      </section>

      {/* 기술지원 흐름(showEngineer)은 일정 카드를 아래 순서 목록 안에서 렌더(위치 변경 대상). 그 외(순수 생산팀 등)만 상단에 둔다. */}
      {showEngineer ? null : scheduleCard}

      {/* 생산팀 · 관리자 — 조립/QC를 한 화면에서 처리하는 주간 작업 보드(대시보드와 동일 컴포넌트).
          별도 QC 체크리스트 박스는 두지 않고, SN별 조립·QC 체크와 제품 사양 보기를 여기서 모두 처리한다. */}
      {showQc ? (
        <WeeklyBoardView
          apiBaseUrl={apiBaseUrl}
          bundle={bundle}
          currentUser={currentUser}
          onNotify={onNotify}
          onRefresh={onRefresh}
          onCountsChange={handleWeeklyCounts}
        />
      ) : null}

      {/* 기술지원팀 · 관리자 — A/S 는 고객 대응이 급한 항목이라 맨 위로 올린다. */}
      {showEngineer ? (
        <>
          {isTeamView && SHOW_TEAM_ROSTER ? (
            <TeamRoster
              apiBaseUrl={apiBaseUrl}
              engineers={engineerUsers}
              users={users}
              teamAs={teamAs}
              teamIssues={teamIssues}
              teamDelivery={teamDelivery}
              broadcastRefs={broadcastRefs}
              onItemViewed={markBroadcastRead}
              onOpenDelivery={openDetail}
              onAsStatusChange={handleAsStatusChange}
              onAsDelete={handleAsDelete}
              onAsPatched={handleAsPatched}
              onIssueStatusChange={handleIssueStatusChange}
              onIssueDelete={handleIssueDelete}
              onIssuePatched={handleIssuePatched}
              onNotify={onNotify}
            />
          ) : null}

          {/* 위치 변경 — 개인별 저장 순서(sectionOrder)대로 섹션 렌더. key=섹션key 로 재정렬 시 접힘 상태 보존. */}
          <div className="my-task-reorder-bar">
            <button
              type="button"
              className="my-task-action"
              onClick={() => setReorderMode(m => !m)}>
              {reorderMode ? '완료' : '위치 변경'}
            </button>
            {reorderMode ? (
              <button type="button" className="my-task-action" onClick={resetSectionOrder}>
                기본 순서로 되돌리기
              </button>
            ) : null}
          </div>
          {reorderMode ? (
            <div className="my-task-reorder">
              <p className="panel-copy my-task-reorder-hint">
                드래그하거나 ▲▼ 로 섹션 순서를 바꾸세요. 변경은 이 기기에 자동 저장됩니다.
              </p>
              {visibleSectionOrder.map((key, i) => (
                <div
                  className={`my-task-reorder-row${dragKey === key ? ' is-dragging' : ''}`}
                  key={key}
                  draggable
                  onDragStart={() => setDragKey(key)}
                  onDragEnd={() => setDragKey(null)}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => dropOnSection(key)}>
                  <span className="my-task-reorder-grip" aria-hidden>
                    ⠿
                  </span>
                  <span className="my-task-reorder-title">{sectionTitles[key]}</span>
                  <span className="my-task-reorder-moves">
                    <button
                      type="button"
                      className="my-task-action"
                      disabled={i === 0}
                      aria-label={`${sectionTitles[key]} 위로`}
                      onClick={() => moveSection(key, -1)}>
                      ▲
                    </button>
                    <button
                      type="button"
                      className="my-task-action"
                      disabled={i === visibleSectionOrder.length - 1}
                      aria-label={`${sectionTitles[key]} 아래로`}
                      onClick={() => moveSection(key, 1)}>
                      ▼
                    </button>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            visibleSectionOrder.map(key => <Fragment key={key}>{sectionNodes[key]}</Fragment>)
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
              onNotify={onNotify}
              onRefresh={onRefresh}
              onRefreshList={() => void reload()}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

function TaskSection({
  title,
  hint,
  count,
  loading,
  emptyText,
  collapsible = false,
  expandSignal,
  children,
}: {
  title: string;
  hint?: string;
  count: number;
  loading: boolean;
  emptyText: string;
  // 접기 가능 여부(헤더 캐럿·토글 노출). 접기 가능한 섹션은 항상 기본 접힘으로 시작. localStorage 저장 X.
  collapsible?: boolean;
  // 알림 클릭 포커스 신호. 값(nonce)이 바뀔 때마다 이 섹션을 강제로 펼치고 스크롤. undefined=대상 아님.
  expandSignal?: number;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(collapsible);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (expandSignal === undefined) return;
    setCollapsed(false);
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [expandSignal]);
  const showBody = !collapsible || !collapsed;
  const badge = (
    <div className={`summary-badge${count === 0 ? ' is-zero' : ''}`}>{count}건</div>
  );
  return (
    <section className="panel my-task-section" ref={sectionRef}>
      {collapsible ? (
        // 접이식 헤더 — 제목 + 건수 뱃지 + 캐럿(▸/▾). 헤더 전체가 토글 버튼.
        <button
          type="button"
          className={`panel-heading my-task-collapse-head${collapsed ? '' : ' is-open'}`}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(c => !c)}>
          <div>
            <h3>
              <span className="my-task-collapse-caret">{collapsed ? '▸' : '▾'}</span> {title}
            </h3>
            {hint && showBody ? <p className="panel-copy">{hint}</p> : null}
          </div>
          {badge}
        </button>
      ) : (
        <div className="panel-heading">
          <div>
            <h3>{title}</h3>
            {hint ? <p className="panel-copy">{hint}</p> : null}
          </div>
          {badge}
        </div>
      )}
      {!showBody ? null : loading ? (
        <p className="panel-copy">불러오는 중…</p>
      ) : count === 0 ? (
        <p className="empty-state">{emptyText}</p>
      ) : (
        <div className="my-task-list">{children}</div>
      )}
    </section>
  );
}

type RosterSort = 'new' | 'delay' | 'done' | 'name';

// 팀 현황 콕핏 — 부장/상무·관리자 전용. 직원 1행 = 미처리 A/S·진행 이슈·납품중·신규(전부 클라 집계).
// 행 클릭 → 그 직원 담당 건 인라인 펼침. 각 항목 클릭 시 상세(A/S=AsDetailPanel, 이슈=IssueDetailPanel,
// 납품=GroupDetailModal)를 연다. 기존 직원 드롭다운은 이 로스터로 대체(제거)했다.
// ponytail: 로스터 카운트는 진입 시점 스냅샷 — 여기서 상태를 바꿔도(아래 핸들러는 섹션 state 갱신) 카운트는
// 다음 팀뷰 진입 때 최신화. 모니터링용이라 허용. 실시간 필요 시 mutation 후 팀조회 재실행 훅 연결.
type RosterRow = {
  u: AppUserDto;
  asItems: AsRequestDto[];
  issueItems: IssueRequestDto[];
  deliveryItems: ProductGroupRow[];
  unconfirmed: number;
  // 이번 주(월요일 00:00 이후) 마무리한 A/S·이슈 건수 — 관리감독용 "누가 끝냈나".
  doneThisWeek: number;
  oldest: string | null;
};

// 팀 현황 콕핏 — 부장/상무·관리자 전용. @tanstack/react-table 헤드리스로 정렬/행확장 구동(렌더/CSS 는 커스텀).
// 미확인 카운트·항목별 점(●)은 이번 주 브로드캐스트 refs 에서 파생. 항목 열람 시 읽음→refs 재조회로 점 소거.
function TeamRoster({
  apiBaseUrl,
  engineers,
  users,
  teamAs,
  teamIssues,
  teamDelivery,
  broadcastRefs,
  onItemViewed,
  onOpenDelivery,
  onAsStatusChange,
  onAsDelete,
  onAsPatched,
  onIssueStatusChange,
  onIssueDelete,
  onIssuePatched,
  onNotify,
}: {
  apiBaseUrl: string;
  engineers: AppUserDto[];
  users: AppUserDto[];
  teamAs: AsRequestDto[];
  teamIssues: IssueRequestDto[];
  teamDelivery: ProductGroupRow[];
  broadcastRefs: BroadcastRefDto[];
  onItemViewed: (linkType: string, refId: number) => void;
  onOpenDelivery: (row: ProductGroupRow) => void;
  onAsStatusChange: (as: AsRequestDto, status: AsStatus) => Promise<void>;
  onAsDelete: (id: number) => Promise<void>;
  onAsPatched: (updated: AsRequestDto) => void;
  onIssueStatusChange: (issue: IssueRequestDto, status: IssueStatus) => Promise<void>;
  onIssueDelete: (id: number) => Promise<void>;
  onIssuePatched: (updated: IssueRequestDto) => void;
  onNotify: NotifyHandler;
}) {
  // 빠른 필터: 전체 / 미처리 있음(밀린 사람) / 신규 있음(안 본 활동 있는 사람).
  const [quickFilter, setQuickFilter] = useState<'all' | 'pending' | 'new'>('all');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'unconfirmed', desc: true }]);
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [openAsId, setOpenAsId] = useState<number | null>(null);
  const [openIssueId, setOpenIssueId] = useState<number | null>(null);

  // 이번 주 월요일 00:00(로컬) — "이번 주 완료" 집계 하한. 백엔드 weekStart(previousOrSame MONDAY)와 동일 규칙.
  const weekStartMs = useMemo(() => {
    const d = new Date();
    const mondayOffset = (d.getDay() + 6) % 7; // 일=6, 월=0 … 이번 주 월요일까지 뒤로.
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - mondayOffset);
    return d.getTime();
  }, []);

  // 미확인 refs → actor별 카운트(항목 distinct: 같은 항목 알림 2개면 1) + 항목별 점(●) 집합.
  const { unconfirmedByActor, dotSet } = useMemo(() => {
    const dots = new Set<string>();
    const perActor: Record<string, Set<string>> = {};
    for (const r of broadcastRefs) {
      const item = `${r.linkType}:${r.linkRef}`;
      if (r.linkRef != null) dots.add(item);
      (perActor[String(r.actorId)] ??= new Set()).add(item);
    }
    const counts: Record<string, number> = {};
    for (const [actor, set] of Object.entries(perActor)) counts[actor] = set.size;
    return { unconfirmedByActor: counts, dotSet: dots };
  }, [broadcastRefs]);
  const hasDot = useCallback((linkType: string, id: number) => dotSet.has(`${linkType}:${id}`), [dotSet]);

  const rows = useMemo<RosterRow[]>(() => {
    return engineers.map(u => {
      const asOwned = teamAs.filter(a => a.handledById === u.id);
      const issueOwned = teamIssues.filter(i => i.handledById === u.id);
      // 열은 항상 "미처리(진행중)" 기준 — A/S RECEIVED · 이슈 OPEN. 완료는 별도 '이번주 완료' 열.
      const asItems = asOwned.filter(a => a.status === 'RECEIVED');
      const issueItems = issueOwned.filter(i => i.status === 'OPEN');
      const deliveryItems = teamDelivery.filter(d => d.deliveredById === u.id);
      // 이번 주 마무리: 완료 A/S(resolvedAt) + 해결 이슈(resolvedAt) 를 주 시작 이후로 카운트.
      // 상태 필터와 무관하게 항상 "이번 주 완료"를 세므로 owned(전 상태) 목록에서 계산.
      const doneThisWeek =
        asOwned.filter(
          a => a.status === 'COMPLETED' && a.resolvedAt != null && new Date(a.resolvedAt).getTime() >= weekStartMs,
        ).length +
        issueOwned.filter(
          i => i.status === 'DONE' && i.resolvedAt != null && new Date(i.resolvedAt).getTime() >= weekStartMs,
        ).length;
      const times = [...asItems, ...issueItems]
        .map(x => x.createdAt)
        .filter((t): t is string => Boolean(t));
      const oldest = times.length ? times.reduce((m, t) => (t < m ? t : m)) : null;
      return {
        u,
        asItems,
        issueItems,
        deliveryItems,
        unconfirmed: unconfirmedByActor[String(u.id)] ?? 0,
        doneThisWeek,
        oldest,
      };
    });
  }, [engineers, teamAs, teamIssues, teamDelivery, unconfirmedByActor, weekStartMs]);

  // 빠른 필터 칩 카운트(항상 전체 기준) + 실제 표에 그릴 rows.
  const pendingCount = useMemo(
    () => rows.filter(r => r.asItems.length + r.issueItems.length + r.deliveryItems.length > 0).length,
    [rows],
  );
  const newCount = useMemo(() => rows.filter(r => r.unconfirmed > 0).length, [rows]);
  const data = useMemo<RosterRow[]>(() => {
    if (quickFilter === 'pending') {
      return rows.filter(r => r.asItems.length + r.issueItems.length + r.deliveryItems.length > 0);
    }
    if (quickFilter === 'new') return rows.filter(r => r.unconfirmed > 0);
    return rows;
  }, [rows, quickFilter]);

  const columns = useMemo<ColumnDef<RosterRow>[]>(
    () => [
      { id: 'name', accessorFn: r => r.u.userName ?? '', sortingFn: 'text' },
      { id: 'as', accessorFn: r => r.asItems.length },
      { id: 'issue', accessorFn: r => r.issueItems.length },
      { id: 'delivery', accessorFn: r => r.deliveryItems.length },
      { id: 'done', accessorFn: r => r.doneThisWeek },
      { id: 'unconfirmed', accessorFn: r => r.unconfirmed },
      {
        id: 'oldest',
        accessorFn: r => r.oldest ?? '',
        // 오래된 접수 먼저(오름차순), 미처리 없는(oldest=null) 직원은 항상 맨 뒤.
        sortingFn: (a, b) => {
          const av = a.original.oldest;
          const bv = b.original.oldest;
          if (av === bv) return 0;
          if (!av) return 1;
          if (!bv) return -1;
          return av < bv ? -1 : 1;
        },
      },
    ],
    [],
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, expanded },
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    getRowId: r => String(r.u.id),
    getRowCanExpand: () => true,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
  });

  // 정렬 셀렉트 ↔ TanStack sorting 상태 매핑.
  const sortValue: RosterSort =
    sorting[0]?.id === 'oldest'
      ? 'delay'
      : sorting[0]?.id === 'done'
        ? 'done'
        : sorting[0]?.id === 'name'
          ? 'name'
          : 'new';
  const applySort = (key: RosterSort) =>
    setSorting(
      key === 'delay'
        ? [{ id: 'oldest', desc: false }]
        : key === 'done'
          ? [{ id: 'done', desc: true }]
          : key === 'name'
            ? [{ id: 'name', desc: false }]
            : [{ id: 'unconfirmed', desc: true }],
    );

  // 항목 토글 — 열 때(닫힘→열림)만 해당 브로드캐스트를 읽음처리(StrictMode 중복 방지 위해 업데이터 밖에서 판단).
  const openAs = (id: number) => {
    if (openAsId !== id) onItemViewed('as_management', id);
    setOpenAsId(prev => (prev === id ? null : id));
  };
  const openIssue = (id: number) => {
    if (openIssueId !== id) onItemViewed('issue_management', id);
    setOpenIssueId(prev => (prev === id ? null : id));
  };

  return (
    <section className="panel team-roster">
      <div className="panel-heading">
        <div>
          <h3>팀 현황</h3>
          <p className="panel-copy">
            직원별 미처리 현황 · 미확인(●) = 내가 이번 주에 아직 확인 안 한 접수/변경. 행을 누르면 담당 건을 펼쳐 바로 처리할 수 있습니다.
          </p>
        </div>
      </div>
      <div className="team-roster-controls">
        {/* 빠른 필터 — 관리자가 실제로 좁히는 축: 밀린 사람 / 새 활동 있는 사람. */}
        <div className="roster-seg" role="tablist" aria-label="빠른 필터">
          <button
            type="button"
            className={`roster-seg-btn${quickFilter === 'all' ? ' is-active' : ''}`}
            onClick={() => setQuickFilter('all')}>
            전체 <span>{engineers.length}</span>
          </button>
          <button
            type="button"
            className={`roster-seg-btn${quickFilter === 'pending' ? ' is-active' : ''}`}
            onClick={() => setQuickFilter('pending')}>
            미처리 있음 <span>{pendingCount}</span>
          </button>
          <button
            type="button"
            className={`roster-seg-btn${quickFilter === 'new' ? ' is-active' : ''}`}
            onClick={() => setQuickFilter('new')}>
            신규 있음 <span>{newCount}</span>
          </button>
        </div>
        <select
          className="text-input roster-sort"
          value={sortValue}
          onChange={e => applySort(e.target.value as RosterSort)}>
          <option value="new">정렬: 신규순</option>
          <option value="delay">정렬: 지연순(오래된 접수)</option>
          <option value="done">정렬: 이번주 완료순</option>
          <option value="name">정렬: 이름순</option>
        </select>
      </div>
      <div className="team-roster-head">
        <span>직원</span>
        <span>미처리 기술지원</span>
        <span>진행 이슈</span>
        <span>납품중</span>
        <span>이번주 완료</span>
        <span>미확인</span>
      </div>
      <div className="team-roster-list">
        {table.getRowModel().rows.length === 0 ? (
          <p className="empty-state">표시할 직원이 없습니다.</p>
        ) : (
          table.getRowModel().rows.map(row => {
            const s = row.original;
            const open = row.getIsExpanded();
            const dim =
              s.asItems.length + s.issueItems.length + s.deliveryItems.length === 0 && s.unconfirmed === 0;
            const toggle = () => {
              row.toggleExpanded();
              setOpenAsId(null);
              setOpenIssueId(null);
            };
            return (
              <div className="team-roster-item" key={row.id}>
                <div
                  className={`team-roster-row is-clickable${open ? ' is-open' : ''}${dim ? ' is-dim' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={toggle}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggle();
                    }
                  }}>
                  <span className="team-roster-name">{s.u.userName}</span>
                  <RosterCell n={s.asItems.length} />
                  <RosterCell n={s.issueItems.length} />
                  <RosterCell n={s.deliveryItems.length} />
                  <span className="roster-cell">
                    {s.doneThisWeek > 0 ? (
                      <b className="roster-done-num">{s.doneThisWeek}</b>
                    ) : (
                      <span className="roster-zero">·</span>
                    )}
                  </span>
                  <span className="roster-cell">
                    {s.unconfirmed > 0 ? (
                      <span className="roster-new-badge">{s.unconfirmed}</span>
                    ) : (
                      <span className="roster-zero">·</span>
                    )}
                  </span>
                </div>
                {open ? (
                  <div className="team-roster-expand">
                    {s.asItems.length + s.issueItems.length + s.deliveryItems.length === 0 ? (
                      <p className="empty-state">담당 중인 항목이 없습니다.</p>
                    ) : null}
                    {s.asItems.length > 0 ? (
                      <div className="roster-detail-label">미처리 기술지원<span>{s.asItems.length}</span></div>
                    ) : null}
                    {s.asItems.map(as => (
                        <div className="my-task-as" key={`as-${as.id}`}>
                          <div
                            className={`roster-line is-clickable${openAsId === as.id ? ' is-open' : ''}`}
                            role="button"
                            tabIndex={0}
                            onClick={() => openAs(as.id)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openAs(as.id);
                              }
                            }}>
                            {hasDot('as_management', as.id) ? (
                              <span className="roster-new-tag" title="아직 확인 안 함 — 열어보면 사라집니다">신규</span>
                            ) : null}
                            <span className="roster-line-tag">기술지원</span>
                            <span className="roster-line-main">
                              <strong>{as.customerName ?? '고객사 미지정'}</strong>
                              <small>{as.productName ?? as.freeProductInfo ?? as.issueSummary}</small>
                            </span>
                            <AsStatusPill status={as.status} />
                          </div>
                          {openAsId === as.id ? (
                            <AsDetailPanel
                              apiBaseUrl={apiBaseUrl}
                              as={as}
                              users={users}
                              onStatusChange={onAsStatusChange}
                              onDelete={onAsDelete}
                              onPatched={onAsPatched}
                              onNotify={onNotify}
                            />
                          ) : null}
                        </div>
                      ))}
                    {s.issueItems.length > 0 ? (
                      <div className="roster-detail-label">진행 이슈<span>{s.issueItems.length}</span></div>
                    ) : null}
                    {s.issueItems.map(issue => (
                        <div className="my-task-as" key={`issue-${issue.id}`}>
                          <div
                            className={`roster-line is-clickable${openIssueId === issue.id ? ' is-open' : ''}`}
                            role="button"
                            tabIndex={0}
                            onClick={() => openIssue(issue.id)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openIssue(issue.id);
                              }
                            }}>
                            {hasDot('issue_management', issue.id) ? (
                              <span className="roster-new-tag" title="아직 확인 안 함 — 열어보면 사라집니다">신규</span>
                            ) : null}
                            <span className="roster-line-tag is-issue">이슈</span>
                            <span className="roster-line-main">
                              <strong>{issue.customerName ?? '고객사 미지정'}</strong>
                              <small>
                                {issue.productName ?? issue.freeProductInfo ?? issue.issueSummary}
                              </small>
                            </span>
                            <IssueStatusPill status={issue.status} />
                          </div>
                          {openIssueId === issue.id ? (
                            <IssueDetailPanel
                              apiBaseUrl={apiBaseUrl}
                              issue={issue}
                              users={users}
                              onStatusChange={onIssueStatusChange}
                              onDelete={onIssueDelete}
                              onPatched={onIssuePatched}
                              onNotify={onNotify}
                            />
                          ) : null}
                        </div>
                      ))}
                    {s.deliveryItems.length > 0 ? (
                      <div className="roster-detail-label">납품중<span>{s.deliveryItems.length}</span></div>
                    ) : null}
                    {s.deliveryItems.map(row2 => (
                        <div
                          className="roster-line is-clickable"
                          key={`d-${row2.groupId}`}
                          role="button"
                          tabIndex={0}
                          title="납품 상세 보기"
                          onClick={() => onOpenDelivery(row2)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpenDelivery(row2);
                            }
                          }}>
                          <span className="roster-line-tag is-delivery">납품</span>
                          <span className="roster-line-main">
                            <strong>{row2.customerName}</strong>
                            <small>
                              {row2.productName} · {row2.totalQty.toLocaleString()}대
                            </small>
                          </span>
                        </div>
                      ))}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

// 카운트 셀 — 0 은 흐린 `·`, 값 있으면 강조 숫자(tabular-nums).
function RosterCell({ n }: { n: number }) {
  return (
    <span className="roster-cell">
      {n > 0 ? <b>{n}</b> : <span className="roster-zero">·</span>}
    </span>
  );
}
