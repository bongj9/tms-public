import { useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';

import {
  cancelServerProduct,
  changeProductCode,
  confirmProductDelivered,
  createSite,
  deleteFinishedUnitPdf,
  deleteIssueRequest,
  fetchAsRequestsByProducts,
  fetchIssueRequestsByProducts,
  getServerLabelPreview,
  patchGroupShipDelivered,
  updateIssueRequest,
  updateServerProductGroup,
  uploadFinishedUnitPdf,
} from '../../api';
import { fetchGroupDetail, recoverBmtGroup } from '../../api/productQueryApi';
import { DeliveryTeamCombobox } from '../../components/DeliveryTeamCombobox';
import { SiteCombobox } from '../../components/SiteCombobox';
import type {
  AppUserDto,
  AsRequestDto,
  DeliveryType,
  InventoryBundle,
  IssueRequestDto,
  IssueStatus,
  LabelInfo,
  ProductCodeConflictError,
  ProductGroupDetail,
  ProductGroupRow,
} from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import { canAssignDeliveryTeam, canConfirmDelivered, canDeleteProduct } from '../../utils/permissions';
import { formatDateInput } from '../../utils/dateRange';
import { isDeliverableStatus, preDeliveryStageWarning } from '../../utils/format';
import { IssueCreateForm } from '../issue-management/IssueCreateForm';
import { IssueDetailPanel } from '../issue-management/IssueDetailPanel';
import {
  findCustomerByName,
  formatCategoryLabel,
  sortBom,
} from '../../utils/serverParts';
import { GroupBomEditor, type EditableBomItem } from './groupDetail/GroupBomEditor';
import { GroupFinishedUnitPdfManager } from './groupDetail/GroupFinishedUnitPdfManager';
import { GroupLabelList } from './groupDetail/GroupLabelList';
import { GroupStageBar } from './groupDetail/GroupStageBar';

type SpecGroup = NonNullable<ProductGroupDetail['specGroups']>[number];

function formatSpecLabelRange(group: SpecGroup) {
  if (!group.labelStart) {
    return '-';
  }
  if (!group.labelEnd || group.labelEnd === group.labelStart) {
    return group.labelStart;
  }
  return `${group.labelStart} ~ ${group.labelEnd}`;
}

export function GroupDetailModal({
  apiBaseUrl,
  bundle,
  currentUser,
  groupRow,
  onClose,
  onNotify,
  onRefresh,
  onRefreshList,
  index = 0,
  zIndex = 60,
  onFocus,
  scopeDeliveryScheduledDate = null,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  groupRow: ProductGroupRow | null;
  // 지정 시 이 예정일 SN 들만 조회·수정(캘린더 분할 이동 칩 스코프). 미지정=shipDate 그룹 전체(다른 진입점 영향 0).
  scopeDeliveryScheduledDate?: string | null;
  onClose: () => void;
  onNotify: NotifyHandler;
  // 여러 개를 동시에 띄울 때 겹치지 않게 계단식 오프셋(0,1,2…)과 쌓임 순서(zIndex), 맨 앞으로 가져오기(onFocus).
  index?: number;
  zIndex?: number;
  onFocus?: () => void;
  onRefresh?: (options?: RefreshOptions) => Promise<InventoryBundle>;
  // 납품 이력 카드(부모) 검색 결과를 다시 돌리는 콜백. 개별 SN 취소/그룹 취소/수정 저장
  // 직후에 호출해서 카드의 "제품 N건 · 납품 N대" 가 stale 되지 않도록 한다.
  onRefreshList?: () => void;
}) {
  const [detail, setDetail] = useState<ProductGroupDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [asList, setAsList] = useState<AsRequestDto[]>([]);
  const [asLoading, setAsLoading] = useState(false);
  const [asError, setAsError] = useState<string | null>(null);
  // 이슈사항 이력 — A/S 와 대칭으로 그룹 라벨 productId 기준 일괄 로드.
  const [issueList, setIssueList] = useState<IssueRequestDto[]>([]);
  const [issueLoading, setIssueLoading] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  // 이슈 목록 강제 재조회 토큰 — 플로팅 상세에서 수정/상태변경/삭제 후 증가시켜 effect 재실행.
  const [issueReloadToken, setIssueReloadToken] = useState(0);
  // 이슈 상세 — 플로팅 창(여러 개 동시). 이슈탭(IssueManagementView)과 동일 멀티 플로팅 방식.
  // 이 모달(zIndex=zIndex, 기본 80) 위에 떠야 가려지지 않으므로 zIndex+10 부터 쌓는다.
  const [openIssueList, setOpenIssueList] = useState<IssueRequestDto[]>([]);
  const openIssueDetail = (issue: IssueRequestDto) =>
    setOpenIssueList(prev => [...prev.filter(x => x.id !== issue.id), issue]);
  const closeIssueDetail = (id: number) =>
    setOpenIssueList(prev => prev.filter(x => x.id !== id));
  const focusIssueDetail = (id: number) =>
    setOpenIssueList(prev => {
      if (prev[prev.length - 1]?.id === id) return prev;
      const target = prev.find(x => x.id === id);
      if (!target) return prev;
      return [...prev.filter(x => x.id !== id), target];
    });
  const openIssueIds = new Set(openIssueList.map(x => x.id));
  // SN 행 이력 "+ 이슈 등록" — 이 productId 로 미리 채운 등록 폼. null 이면 닫힘.
  const [createIssueProductId, setCreateIssueProductId] = useState<number | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editMaker, setEditMaker] = useState('');
  const [editCustomerId, setEditCustomerId] = useState<number | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editSiteId, setEditSiteId] = useState<number | null>(null);
  const [editSiteName, setEditSiteName] = useState('');
  const [editShipDate, setEditShipDate] = useState('');
  const [editDeliveryDate, setEditDeliveryDate] = useState('');
  const [editQty, setEditQty] = useState('1');
  // 수량 증가로 생기는 새 유닛들의 product_code 입력값(순서대로). 그룹 생산일 기준 다음 번호로 프리필.
  const [newUnitCodes, setNewUnitCodes] = useState<string[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  // 저장 시 409(중복) — 어떤 입력칸이 충돌했는지(code)와 인라인에 띄울 한글 문구.
  const [unitConflict, setUnitConflict] = useState<{ code: string; message: string } | null>(null);
  const [editSalesOwnerUserId, setEditSalesOwnerUserId] = useState<number | null>(null);
  const [editQcUserId, setEditQcUserId] = useState<number | null>(null);
  const [editDeliveredByUserId, setEditDeliveredByUserId] = useState<number | null>(null);
  const [editMemo, setEditMemo] = useState('');
  const [editStatus, setEditStatus] = useState<string>('PENDING');
  const [editDeliveryType, setEditDeliveryType] = useState<DeliveryType>('SALE');
  // 직접납품 — 체크 시 백엔드가 그룹 각 행의 product_code·system_serial_no 를 NULL 처리.
  // 그룹 상세(ProductGroupDetail)에는 현재 값이 실려오지 않으므로 편집 진입 시 false 로 시작한다.
  const [editIsDirectDelivery, setEditIsDirectDelivery] = useState(false);
  const [editIsFinishedUnit, setEditIsFinishedUnit] = useState(false);
  // PDF 첨부/변경/삭제 — 편집모드 체크박스와 아래 PDF 섹션이 공유. 교체 시 pdfId 가 그대로라
  // previewVersion 을 올려 미리보기를 강제 리마운트(blob 재조회).
  const [pdfBusy, setPdfBusy] = useState<'upload' | 'delete' | null>(null);
  const [pdfPreviewVersion, setPdfPreviewVersion] = useState(0);
  const pdfFileInputRef = useRef<HTMLInputElement>(null);
  const [editBomList, setEditBomList] = useState<EditableBomItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  // startEdit 시점 초기값 스냅샷(dirty 체크용).
  const editInitial = useRef({ deliveryDate: '', memo: '' });
  const [activeSpecGroupNo, setActiveSpecGroupNo] = useState<number | null>(null);
  // 시스템 취소(soft delete) — 권한자만 사용
  //   - 그룹 전체 한 번에 취소: 헤더의 "시스템 전체 취소" 버튼
  //   - 개별 라벨(시리얼) 단위 취소: 라벨 리스트 행의 ✕ 버튼
  const [isCancelingGroup, setIsCancelingGroup] = useState(false);
  const [cancelingLabelIds, setCancelingLabelIds] = useState<Set<number>>(new Set());
  const userCanDelete = canDeleteProduct(currentUser);
  // BMT 회수 처리 진행 상태 — 버튼 중복 클릭 방지 + "처리 중..." 표시.
  const [isRecoveringBmt, setIsRecoveringBmt] = useState(false);
  // 회수 처리 직후 즉시 반영용 — groupRow(부모 prop)는 재오픈 전까지 stale 이고
  // ProductGroupDetail 에는 bmtStatus 가 없어, isShipDelivered 와 동일한 로컬 오버라이드로 보강한다.
  const [bmtRecoveredLocal, setBmtRecoveredLocal] = useState(false);
  const [bmtRecoveredDateLocal, setBmtRecoveredDateLocal] = useState<string | null>(null);
  // 배송 처리 직후 즉시 화면 반영용 — groupRow(부모 prop)는 재오픈 전까지 stale 이라,
  // ProductGroupDetail 에 status 가 없어 누른 즉시 상태를 알 수 없다. 로컬 플래그로 보강한다.
  const [shipDeliveredLocal, setShipDeliveredLocal] = useState(false);
  // 탁송(배송) 완료 판정 — 백엔드 ProductGroupDetail.deliveredByShipping(그룹 집계)로 정확히 판정.
  // (기존 'DELIVERED + 담당자 없음' 휴리스틱은 담당자 미기록 정상 납품건까지 오탐해 폐기.)
  // shipDeliveredLocal: 배송 처리 직후 재오픈 없이 즉시 반영용.
  const isShipDelivered = shipDeliveredLocal || detail?.deliveredByShipping === true;
  // BMT 회수완료 판정 — 회수 직후 로컬 오버라이드(재오픈 없이 즉시 반영) || 부모 prop.
  const isBmtRecovered = bmtRecoveredLocal || groupRow?.bmtStatus === 'RECOVERED';
  const bmtRecoveredDateShown = bmtRecoveredDateLocal ?? groupRow?.bmtRecoveredDate ?? '-';
  // 이 창에서 납품완료 처리 직후 즉시 반영용 — groupRow.status(부모 prop)는 재오픈 전까지 stale.
  // shipDeliveredLocal / bmtRecoveredLocal 과 같은 로컬 오버라이드.
  const [deliveredLocal, setDeliveredLocal] = useState(false);
  const [isConfirmingDelivered, setIsConfirmingDelivered] = useState(false);
  // 단계 줄 [담당 지정] 버튼이 스크롤해 갈 본문 납품 담당자 영역.
  const deliveryTeamCardRef = useRef<HTMLDivElement | null>(null);
  // 단계 줄의 현재 단계. 출처는 groupRow.status(목록 상태 칩과 같은 값). 이 창에서 방금 납품완료·배송 납품 처리했으면 DELIVERED 로 본다.
  // detail.deliveredByShipping(그룹 집계)은 쓰지 않는다 — 목록은 납품중인데 단계 줄만 납품완료로 보이는 건이 있었다.
  // 기술지원·이슈 상세에서 열면 status 가 null 로 온다 — 모르면 null(단계 줄을 그리지 않음).
  // ponytail: 담당 지정으로 백엔드가 배정 대기→납품중으로 바꿔도 groupRow 가 stale 이라 재오픈 전까지 이전 단계로 보인다.
  //           필요해지면 ProductGroupDetail 에 status 를 실어 detail 기준으로 바꾼다.
  const stageStatus = !groupRow?.status
    ? null
    : isDeliverableStatus(groupRow.status) && (deliveredLocal || shipDeliveredLocal)
      ? 'DELIVERED'
      : groupRow.status;

  const salesOwnerOptions = bundle.users.filter(
    u => u.status !== 'INACTIVE' && u.role === 'SALES',
  );
  const qcUserOptions = bundle.users.filter(
    u => u.status !== 'INACTIVE' && u.role === 'PRODUCTION',
  );
  // 납품자(기술지원팀) 후보 — ENGINEER 역할의 활성 사용자.
  const deliveredByOptions = bundle.users.filter(
    u => u.status !== 'INACTIVE' && u.role === 'ENGINEER' && u.id != null,
  );

  // 편집 중 수량(editQty)이 현재 라벨 수보다 크면, 그 차이만큼 새 유닛의 SN 을 직접 지정한다.
  const baseUnitCount = detail?.labels.length ?? 0;
  const requestedUnitQty = Math.max(1, Number(editQty) || 1);
  const extraUnitCount = isEditing ? Math.max(0, requestedUnitQty - baseUnitCount) : 0;

  // 추가 유닛 SN 프리필 — editQty/생산일이 바뀔 때 그룹 생산일 기준 "다음 번호"를 채운다.
  // 디바운스(300ms)로 연속 입력 시 중복 호출을 막고, 사용자가 직접 고친 값은 유지된다
  // (이 effect 는 수량/생산일 변화 때만 다시 프리필하며, 개별 입력 변경으로는 재실행되지 않음).
  useEffect(() => {
    if (!isEditing || extraUnitCount <= 0) {
      setPreviewLoading(false);
      return;
    }
    const shipDate = editShipDate || detail?.shipDate || '';
    if (!shipDate) return;
    let cancelled = false;
    setPreviewLoading(true);
    const timer = setTimeout(() => {
      getServerLabelPreview(apiBaseUrl, shipDate, extraUnitCount)
        .then(preview => {
          if (cancelled) return;
          setNewUnitCodes(preview.labels.slice(0, extraUnitCount));
          setUnitConflict(null);
        })
        .catch(() => {
          // 프리필 실패는 치명적이지 않다 — 사용자가 직접 번호를 입력하면 된다.
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // detail?.shipDate 는 편집 시작 시의 기준 생산일 fallback 용으로만 참조.
  }, [isEditing, extraUnitCount, editShipDate, detail?.shipDate, apiBaseUrl]);

  useEffect(() => {
    // 다른 묶음으로 전환 시 즉시반영 플래그 초기화 — 안 하면 직전에 배송 처리한 플래그가
    // 같은 모달 인스턴스에 남아 다음 묶음까지 "탁송 완료"로 잘못 보인다(새로고침하면 사라지던 증상).
    setShipDeliveredLocal(false);
    // 다른 묶음 전환 시 회수 오버라이드도 초기화 — 안 하면 직전 그룹의 회수 플래그가 남는다.
    setBmtRecoveredLocal(false);
    setBmtRecoveredDateLocal(null);
    setDeliveredLocal(false);
    if (!groupRow) {
      setDetail(null);
      setLoadError(null);
      setIsEditing(false);
      setAsList([]);
      setAsError(null);
      setIssueList([]);
      setIssueError(null);
      setOpenIssueList([]);
      setActiveSpecGroupNo(null);
      return;
    }
    if (groupRow.customerId == null) {
      setDetail(null);
      setLoading(false);
      setLoadError('고객사 정보가 없는 레거시 납품 데이터입니다. 목록 조회는 가능하지만 상세 수정은 고객사 보정 후 사용할 수 있습니다.');
      setIsEditing(false);
      setAsList([]);
      setAsError(null);
      setIssueList([]);
      setIssueError(null);
      setOpenIssueList([]);
      setActiveSpecGroupNo(null);
      return;
    }
    setLoading(true);
    setLoadError(null);
    fetchGroupDetail(
      apiBaseUrl,
      groupRow.customerId,
      groupRow.shipDate ?? '',
      groupRow.productName,
      groupRow.siteId ?? null,
      scopeDeliveryScheduledDate,
    )
      .then(d => {
        setDetail(d);
        setActiveSpecGroupNo(null);
        setLoading(false);
      })
      .catch(err => {
        setLoadError(err instanceof Error ? err.message : '상세 정보를 불러오지 못했습니다.');
        setLoading(false);
      });
  }, [groupRow, apiBaseUrl, scopeDeliveryScheduledDate]);

  useEffect(() => {
    if (!detail || detail.labels.length === 0) {
      setAsList([]);
      return;
    }
    let cancelled = false;
    setAsLoading(true);
    setAsError(null);
    const productIds = detail.labels.map(l => l.productId);
    fetchAsRequestsByProducts(apiBaseUrl, productIds)
      .then(list => {
        if (!cancelled) setAsList(list);
      })
      .catch(err => {
        if (!cancelled) setAsError(err instanceof Error ? err.message : '기술지원 이력을 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!cancelled) setAsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, detail]);

  // 이슈사항 일괄 로드 — A/S 와 동일 구조. reloadToken 증가 시 재조회(플로팅 상세 수정/삭제 반영).
  useEffect(() => {
    if (!detail || detail.labels.length === 0) {
      setIssueList([]);
      return;
    }
    let cancelled = false;
    setIssueLoading(true);
    setIssueError(null);
    const productIds = detail.labels.map(l => l.productId);
    fetchIssueRequestsByProducts(apiBaseUrl, productIds)
      .then(list => {
        if (!cancelled) setIssueList(list);
      })
      .catch(err => {
        if (!cancelled) setIssueError(err instanceof Error ? err.message : '이슈사항을 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!cancelled) setIssueLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, detail, issueReloadToken]);

  // 이슈 목록(issueList)이 갱신되면 열린 플로팅 상세도 새 데이터로 동기화(삭제된 건은 닫힘).
  useEffect(() => {
    setOpenIssueList(prev =>
      prev
        .map(x => issueList.find(r => r.id === x.id) ?? null)
        .filter((x): x is IssueRequestDto => x != null),
    );
  }, [issueList]);

  // 플로팅 상세 — 상태 토글(활성↔해결). 성공 후 목록 재조회.
  const handleIssueStatusChange = async (issue: IssueRequestDto, status: IssueStatus) => {
    try {
      const updated = await updateIssueRequest(apiBaseUrl, issue.id, { status });
      setOpenIssueList(prev => prev.map(x => (x.id === updated.id ? updated : x)));
      setIssueReloadToken(t => t + 1);
      onNotify('상태 변경 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '상태 변경 실패', 'error');
    }
  };

  // 플로팅 상세 — 삭제.
  const handleIssueDelete = async (id: number) => {
    if (!window.confirm('이 이슈 내역을 삭제하시겠습니까?')) return;
    try {
      await deleteIssueRequest(apiBaseUrl, id);
      setOpenIssueList(prev => prev.filter(x => x.id !== id));
      setIssueReloadToken(t => t + 1);
      onNotify('삭제 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  // 플로팅 상세 — 인라인 수정 저장 후 패치 반영 + 목록 재조회.
  const handleIssuePatched = (updated: IssueRequestDto) => {
    setOpenIssueList(prev => prev.map(x => (x.id === updated.id ? updated : x)));
    setIssueReloadToken(t => t + 1);
  };

  function startEdit() {
    if (!detail) return;
    setEditName(detail.productName);
    setEditMaker(detail.manufacturerName || '');
    setEditCustomerId(detail.customerId);
    setEditCustomerName(detail.customerName);
    setEditSiteId(detail.siteId ?? null);
    setEditSiteName(detail.siteName ?? '');
    setEditShipDate(detail.shipDate ?? '');
    setEditDeliveryDate(detail.deliveryScheduledDate ?? '');
    // 모달 열 때 초기값 스냅샷 — 저장 시 실제로 바뀐 필드만 전송(dirty 체크)해 캘린더 분할 이동 원복 방지.
    editInitial.current = { deliveryDate: detail.deliveryScheduledDate ?? '', memo: detail.memo ?? '' };
    // editQty 는 "행(=실물) 수" 기준. totalQty 는 SUM(productQty) 라 과거 버그 데이터에서
    // 부풀려질 수 있어 detail.labels.length(=productCount) 를 진실 소스로 사용한다.
    setEditQty(String(detail.labels.length || 1));
    // 추가 유닛 입력 초기화 — 진입 시엔 수량=현재 라벨 수라 추가 섹션이 없다.
    setNewUnitCodes([]);
    setUnitConflict(null);
    setPreviewLoading(false);
    setEditMemo(detail.memo ?? '');
    setEditStatus(groupRow?.status ?? 'PENDING');
    setEditDeliveryType(groupRow?.deliveryType ?? 'SALE');
    setEditIsDirectDelivery(false);
    setEditIsFinishedUnit(detail.isFinishedUnit ?? false);
    setEditSalesOwnerUserId(detail.salesOwnerUserId ?? null);
    setEditQcUserId(detail.qcUserId ?? null);
    setEditDeliveredByUserId(detail.deliveredById ?? null);
    setEditBomList(detail.representativeBom.map(b => ({
      partId: b.partId,
      category: (b.category ?? '').toLowerCase(),
      partName: b.partName,
      quantity: b.quantity,
    })));
    setIsEditing(true);
  }

  async function saveEdit() {
    if (!detail) return;

    // 수량 감소 가드: 백엔드는 행 자동 삭제를 하지 않는다 (어떤 행을 지울지 모호 +
    // 데이터 손실 위험). 그래서 줄여서 저장해도 화면 변화가 없어 사용자가 혼란할 수 있음
    // → 명시적으로 안내하고 진행을 차단한다. 개별 삭제는 "🗑 삭제" 버튼으로 처리.
    const requestedQty = Math.max(1, Number(editQty) || 1);
    if (requestedQty < detail.labels.length) {
      onNotify(
        `수량을 줄이려면 개별 SN의 "🗑 삭제" 버튼을 사용하세요. ` +
          `(현재 ${detail.labels.length}대, 요청 ${requestedQty}대 — 줄이기는 자동 적용되지 않습니다.)`,
        'error',
      );
      return;
    }

    // 추가 유닛 SN — (신규 수량 - 기존 행 수) 개수만큼 모두 채워져 있어야 백엔드로 보낸다.
    const trimmedNewCodes = newUnitCodes.slice(0, extraUnitCount).map(c => c.trim());
    if (extraUnitCount > 0 && trimmedNewCodes.some(c => !c)) {
      onNotify(`추가된 ${extraUnitCount}대의 번호를 모두 입력하세요.`, 'error');
      return;
    }

    setUnitConflict(null);
    setIsSaving(true);
    try {
      // 납품지역: 콤보박스에서 기존 사이트를 고르면 editSiteId 가 이미 채워져 있고,
      // 후보에 없는 값을 직접 입력했으면 editSiteId == null·editSiteName 만 있는 신규 후보다.
      // 신규 후보면 여기서 createSite 로 생성해 그 id 를 그룹 갱신 payload 에 물린다.
      // (대소문자/공백 중복은 백엔드 findByCustomerIdAndSiteNameIgnoreCase 가 기존 사이트로 재사용.)
      const effectiveCustomerId = editCustomerId ?? detail.customerId;
      let resolvedSiteId = editSiteId;
      const trimmedSiteName = editSiteName.trim();
      if (!resolvedSiteId && trimmedSiteName && effectiveCustomerId) {
        const savedSite = await createSite(apiBaseUrl, {
          customerId: effectiveCustomerId,
          siteName: trimmedSiteName,
        });
        resolvedSiteId = savedSite.id ?? null;
        setEditSiteId(resolvedSiteId);
        setEditSiteName(savedSite.siteName);
      }

      const productIds = detail.labels.map(l => l.productId);
      const shouldUpdateBom = !detail.hasMixedSpecs;

      // N대 시스템을 단일 트랜잭션으로 일괄 갱신. 중간 한 건이 실패하면 전체 롤백되어
      // "1·2번만 새 BOM, 3~N번은 옛 BOM" 같은 절반-적용 상태가 발생하지 않는다.
      // 스코프로 열렸으면 productIds 가 이미 그 예정일 SN 들로 좁혀져 있어 PUT 이 그대로 그 SN 들만 갱신한다(별도 스코프 필드 불필요).
      await updateServerProductGroup(apiBaseUrl, {
        productIds,
        productName: editName,
        manufacturerName: editMaker,
        customerId: effectiveCustomerId,
        siteId: resolvedSiteId,
        shipDate: editShipDate || detail.shipDate,
        // 납품일 — 초기값에서 실제로 바뀐 경우에만 반영(dirty). 안 바뀌면 flag=false 로 기존 값 유지
        // → 캘린더 분할 이동 후 다른 필드만 수정해 저장해도 예정일이 스테일 값으로 원복되지 않는다.
        updateDeliveryScheduledDate: editDeliveryDate.trim() !== editInitial.current.deliveryDate,
        deliveryScheduledDate: editDeliveryDate.trim() || null,
        productQty: Math.max(1, Number(editQty) || 1),
        updateNotes: editMemo !== editInitial.current.memo,
        notes: editMemo || null,
        status: editStatus as any,
        salesOwnerUserId: editSalesOwnerUserId,
        qcUserId: editQcUserId,
        deliveredByUserId: editDeliveredByUserId,
        deliveryType: editDeliveryType,
        isDirectDelivery: editIsDirectDelivery,
        isFinishedUnit: editIsFinishedUnit,
        replaceParts: shouldUpdateBom,
        parts: shouldUpdateBom
          ? editBomList.map(b => ({
              partId: b.partId,
              category: b.category,
              requiredQty: b.quantity,
            }))
          : null,
        // 수량 증가분의 SN — 없으면(수량 그대로/감소) 필드 자체를 생략.
        newUnitCodes: extraUnitCount > 0 ? trimmedNewCodes : undefined,
      });

      const refreshed = await fetchGroupDetail(
        apiBaseUrl,
        effectiveCustomerId,
        editShipDate || (detail.shipDate ?? ''),
        editName,
        resolvedSiteId,
        // 예정일을 바꿔 저장했으면 스코프도 새 예정일로 따라가야 그 SN 들이 다시 잡힌다(안 바꿨으면 기존 스코프 유지).
        scopeDeliveryScheduledDate
          ? editDeliveryDate.trim() !== editInitial.current.deliveryDate
            ? editDeliveryDate.trim() || null
            : scopeDeliveryScheduledDate
          : null,
      );
      setDetail(refreshed);
      setIsEditing(false);
      // 저장 성공 — 추가 유닛 입력 초기화.
      setNewUnitCodes([]);
      setUnitConflict(null);
      // 수량 증가로 새 행이 만들어졌으면 부모 카드의 productCount / totalQty 도 갱신 필요.
      if (onRefreshList) onRefreshList();
    } catch (err) {
      // 409 중복 — 백엔드가 ProductCodeConflictError 바디를 실어준다(전체 롤백, 아무것도 반영 안 됨).
      // requestedCode 로 어떤 입력칸이 충돌했는지 찾아 그 칸 아래 인라인 에러로 보여준다(모달 유지).
      const body = (err as { body?: ProductCodeConflictError }).body;
      const conflictCode = body && typeof body.requestedCode === 'string' ? body.requestedCode : null;
      const matchIdx = conflictCode
        ? trimmedNewCodes.findIndex(c => c === conflictCode)
        : -1;
      if (conflictCode && matchIdx >= 0) {
        const name = body?.conflictProductName;
        const cust = body?.conflictCustomerName;
        const message = name
          ? `이미 사용 중 — ${conflictCode}: ${name}${cust ? ` (${cust})` : ''}. 해당 납품건을 먼저 수정하세요.`
          : (err instanceof Error ? err.message : `이미 사용 중인 번호입니다 — ${conflictCode}`);
        setUnitConflict({ code: conflictCode, message });
      } else {
        setLoadError(err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.');
      }
    } finally {
      setIsSaving(false);
    }
  }

  /** 사유를 prompt 로 받아 정규화. null = 사용자가 esc 로 닫음, '' = 빈 사유 거부. */
  function askCancelReason(message: string): string | null {
    const raw = window.prompt(message, '');
    if (raw == null) return null;
    const reason = raw.trim();
    if (!reason) {
      onNotify('삭제 사유는 필수 항목입니다.', 'error');
      return null;
    }
    if (reason.length > 200) {
      onNotify('삭제 사유는 최대 200자까지 입력할 수 있습니다.', 'error');
      return null;
    }
    return reason;
  }

  /** 그룹 내 모든 라벨(시스템) 을 한 번에 취소. 사유는 1번만 입력 받아 공통 적용. */
  async function handleCancelGroup() {
    if (!detail || detail.labels.length === 0) return;
    const count = detail.labels.length;
    const reason = askCancelReason(
      `이 그룹의 시스템 ${count}대를 모두 삭제합니다.\n\n` +
        `감사 추적을 위해 삭제 사유를 입력해 주세요 (필수, 최대 200자).\n` +
        `※ 실제 데이터는 보존되며 삭제 이력만 기록됩니다.`,
    );
    if (reason == null) return;

    setIsCancelingGroup(true);
    let success = 0;
    const failed: string[] = [];
    for (const label of detail.labels) {
      try {
        await cancelServerProduct(apiBaseUrl, label.productId, reason);
        success += 1;
      } catch (error) {
        const code = label.productCode ?? `#${label.productId}`;
        failed.push(code);
        // eslint-disable-next-line no-console
        console.error(`'${code}' 취소 실패`, error);
      }
    }
    setIsCancelingGroup(false);

    if (failed.length === 0) {
      onNotify(`시스템 ${success}대 모두 삭제되었습니다.`, 'success');
    } else {
      onNotify(
        `삭제 완료 ${success}대 / 실패 ${failed.length}대 — ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ' 외' : ''}`,
        'error',
      );
    }
    if (onRefresh) await onRefresh({ silent: true });
    if (onRefreshList) onRefreshList();
    onClose();
  }

  /** 라벨(시스템) 한 건만 삭제. 라벨 리스트 행의 🗑 삭제 버튼이 호출. */
  async function handleCancelOneLabel(label: LabelInfo) {
    const code = label.productCode ?? label.systemSerialNo ?? `#${label.productId}`;
    const reason = askCancelReason(
      `'${code}' 시스템을 삭제합니다.\n\n` +
        `감사 추적을 위해 삭제 사유를 입력해 주세요 (필수, 최대 200자).\n` +
        `※ 실제 데이터는 보존되며 삭제 이력만 기록됩니다.`,
    );
    if (reason == null) return;

    setCancelingLabelIds(prev => {
      const next = new Set(prev);
      next.add(label.productId);
      return next;
    });
    try {
      await cancelServerProduct(apiBaseUrl, label.productId, reason);
      onNotify(`'${code}' 시스템이 삭제되었습니다.`, 'success');
      if (onRefresh) await onRefresh({ silent: true });
      // 부모 카드의 "제품 N건 · 납품 N대" 갱신 — onRefresh(번들) 만으로는 검색 결과가 안 도므로
      // 별도로 검색 결과 재실행을 트리거.
      if (onRefreshList) onRefreshList();
      // 그룹 내 라벨이 모두 사라지면 모달 닫고, 아니면 detail 에서 즉시 빼서 UI 갱신.
      if (detail && detail.labels.length <= 1) {
        onClose();
      } else if (detail) {
        setDetail({
          ...detail,
          labels: detail.labels.filter(l => l.productId !== label.productId),
          totalQty: Math.max(0, (detail.totalQty ?? 0) - 1),
        });
      }
    } catch (error) {
      onNotify(
        error instanceof Error
          ? `삭제 실패: ${error.message}`
          : '시스템 삭제 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setCancelingLabelIds(prev => {
        const next = new Set(prev);
        next.delete(label.productId);
        return next;
      });
    }
  }

  /**
   * 개별 라벨(시스템) 한 건의 SN(productCode) 변경. 라벨 리스트의 인라인 입력칸이 호출.
   *
   * 성공하면 detail.labels 의 해당 행 productCode 를 즉시 갱신하고 부모 카드도 다시 돌린다.
   * 실패(409 중복 등)면 백엔드 한글 message 를 그대로 onNotify 로 띄운다 — 입력값은 호출 측
   * (GroupLabelList) 이 편집 상태로 유지하므로 사용자가 다른 번호로 다시 시도할 수 있다.
   * 반환값으로 성공 여부를 알려줘 호출 측이 성공 시에만 편집 모드를 닫게 한다.
   */
  async function handleChangeLabelCode(label: LabelInfo, nextCode: string): Promise<boolean> {
    const trimmed = nextCode.trim();
    if (!trimmed) {
      onNotify('SN(번호)을 입력하세요.', 'error');
      return false;
    }
    if (trimmed === (label.productCode ?? '')) {
      // 변경 없음 — 호출 측이 편집 모드만 닫도록 성공 취급.
      return true;
    }
    try {
      const updated = await changeProductCode(apiBaseUrl, label.productId, trimmed);
      const newCode = updated.productCode ?? trimmed;
      onNotify(`SN이 '${newCode}' 로 변경되었습니다.`, 'success');
      if (detail) {
        setDetail({
          ...detail,
          labels: detail.labels.map(l =>
            l.productId === label.productId ? { ...l, productCode: newCode } : l,
          ),
        });
      }
      if (onRefreshList) onRefreshList();
      return true;
    } catch (error) {
      // 백엔드 409 한글 완성문("이미 사용 중인 번호입니다 — …")이 그대로 올라온다.
      onNotify(error instanceof Error ? error.message : 'SN 변경 중 오류가 발생했습니다.', 'error');
      return false;
    }
  }

  /** ISO datetime/date 문자열을 'YYYY-MM-DD' 로 정규화. 비면 null. */
  function formatDateOnly(value: string | null | undefined): string | null {
    if (!value) return null;
    return value.length >= 10 ? value.slice(0, 10) : value;
  }

  /**
   * 납품 담당자(공용 DeliveryTeamCombobox) 저장 성공 후 — 그룹 상세를 다시 불러와 화면 갱신하고
   * 부모 카드도 갱신(onRefreshList). 실제 patch 호출/토스트는 공용 컴포넌트가 담당한다.
   */
  async function reloadDeliveryTeam() {
    if (groupRow == null || groupRow.customerId == null) return;
    try {
      const refreshed = await fetchGroupDetail(
        apiBaseUrl,
        groupRow.customerId,
        groupRow.shipDate ?? '',
        groupRow.productName,
        groupRow.siteId ?? null,
      );
      setDetail(refreshed);
      if (onRefreshList) onRefreshList();
    } catch {
      /* 재조회 실패는 무시(다음 열람 시 정합). 저장 자체의 성공/실패 토스트는 공용 컴포넌트가 담당. */
    }
  }

  /** PDF 파일 선택창 열기 — 편집모드 'PDF 첨부' 체크박스와 PDF 섹션 [PDF 첨부/변경] 버튼이 공유. */
  function openPdfPicker() {
    pdfFileInputRef.current?.click();
  }

  async function handlePdfFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // 같은 파일 재선택 허용
    if (!file || groupRow == null) return;
    if (file.type !== 'application/pdf') {
      onNotify('PDF 파일만 첨부할 수 있습니다.', 'error');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      onNotify('PDF 용량은 20MB 이하여야 합니다.', 'error');
      return;
    }
    if (groupRow.customerId == null) {
      onNotify('그룹 정보가 없어 PDF 를 첨부할 수 없습니다.', 'error');
      return;
    }
    const wasAttached = detail?.finishedUnitPdfId != null;
    setPdfBusy('upload');
    try {
      await uploadFinishedUnitPdf(
        apiBaseUrl,
        {
          customerId: groupRow.customerId,
          shipDate: groupRow.shipDate ?? '',
          productName: groupRow.productName,
          siteId: groupRow.siteId,
        },
        file,
      );
      onNotify(wasAttached ? 'PDF 를 변경했습니다.' : 'PDF 를 첨부했습니다.', 'success');
      // 백엔드가 교체 시 ProductPdf row 를 재사용(pdfId 불변)해도 미리보기가 갱신되도록 버전 up.
      setPdfPreviewVersion(v => v + 1);
      await reloadDeliveryTeam();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF 업로드에 실패했습니다.', 'error');
    } finally {
      setPdfBusy(null);
    }
  }

  async function handlePdfDelete() {
    const pdfId = detail?.finishedUnitPdfId;
    if (pdfId == null) return;
    if (!window.confirm('첨부된 PDF 를 삭제하시겠습니까?')) return;
    setPdfBusy('delete');
    try {
      await deleteFinishedUnitPdf(apiBaseUrl, pdfId);
      onNotify('PDF 를 삭제했습니다.', 'success');
      setPdfPreviewVersion(v => v + 1);
      await reloadDeliveryTeam();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF 삭제에 실패했습니다.', 'error');
    } finally {
      setPdfBusy(null);
    }
  }



  /**
   * BMT 회수 처리 — 이 그룹의 모든 라벨(장비)을 회수완료(RECOVERED)로 전환.
   * 이미 로드된 detail.labels 에서 productId 를 뽑아 recoverBmtGroup 을 호출한다
   * (BmtManagementView.handleRecover 와 동일 흐름이나 재조회 없이 detail 을 재사용).
   * 성공 시 상세를 다시 불러와 모달 내부와 부모 목록 카드를 함께 갱신한다.
   */
  async function handleRecoverBmt() {
    if (!detail || detail.labels.length === 0) return;
    const productIds = detail.labels.map(l => l.productId);
    const input = window.prompt(
      `이 그룹의 BMT 장비 ${productIds.length}대를 회수 처리합니다.\n` +
        `회수일을 입력하세요 (YYYY-MM-DD).`,
      formatDateInput(new Date()),
    );
    if (input == null) return;
    const recoveredDate = input.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(recoveredDate)) {
      onNotify('회수일 형식은 YYYY-MM-DD 여야 합니다.', 'error');
      return;
    }

    setIsRecoveringBmt(true);
    try {
      await recoverBmtGroup(apiBaseUrl, productIds, recoveredDate);
      // 즉시 화면 반영(재오픈 없이 배지 "회수완료" + 회수 버튼 숨김) — groupRow prop 이 stale 이라 필요.
      setBmtRecoveredLocal(true);
      setBmtRecoveredDateLocal(recoveredDate);
      onNotify(`${productIds.length}대 회수 완료 (${recoveredDate})`, 'success');
      // 모달 내부(배지/버튼)와 부모 카드를 함께 갱신 — reloadDeliveryTeam 과 동일 패턴.
      if (groupRow != null && groupRow.customerId != null) {
        const refreshed = await fetchGroupDetail(
          apiBaseUrl,
          groupRow.customerId,
          groupRow.shipDate ?? '',
          groupRow.productName,
          groupRow.siteId ?? null,
        );
        setDetail(refreshed);
      }
      onRefreshList?.();
    } catch (err) {
      onNotify(
        err instanceof Error ? `회수 처리 실패: ${err.message}` : '회수 처리 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsRecoveringBmt(false);
    }
  }

  /**
   * 납품완료 처리 — DeliveriesView.handleConfirmDelivered 와 같은 흐름.
   * 이미 불러온 detail.labels 를 그대로 쓴다(스코프로 열렸으면 그 예정일 SN 만 담겨 있다).
   */
  async function handleConfirmDelivered() {
    // loading/loadError: 묶음이 바뀌는 중이면 detail 이 이전 묶음 것일 수 있다.
    if (!detail || detail.labels.length === 0 || !groupRow || loading || loadError) return;
    if (
      !window.confirm(
        `${preDeliveryStageWarning(stageStatus)}${groupRow.customerName} · ${detail.productName} ${detail.labels.length.toLocaleString()}대를 납품완료로 처리할까요?`,
      )
    )
      return;
    setIsConfirmingDelivered(true);
    try {
      const results = await Promise.allSettled(
        detail.labels.map(l => confirmProductDelivered(apiBaseUrl, l.productId)),
      );
      const failed = results.filter(r => r.status === 'rejected');
      if (failed.length > 0) {
        // ponytail: 일부만 성공해도 단계 줄은 그대로 둔다(그룹 단계가 섞임). 재오픈하면 실제 단계로 보인다.
        const reason = (failed[0] as PromiseRejectedResult).reason;
        onNotify(reason instanceof Error ? reason.message : `${failed.length}건 처리 실패`, 'error');
      } else {
        setDeliveredLocal(true);
        onNotify('납품완료로 처리되었습니다.', 'success');
      }
      await onRefresh?.({ silent: true });
      onRefreshList?.();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '납품완료 처리 실패', 'error');
    } finally {
      setIsConfirmingDelivered(false);
    }
  }

  // ── 드래그 이동 가능한 플로팅 창 ──────────────────────────────────────
  // 헤더를 잡고 끌어 옮긴다. 여러 개를 동시에 띄울 수 있게 모달 백드롭(차단막)을 두지 않고,
  // 처음엔 화면 가운데(+ index 만큼 계단식)로 띄운다.
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    if (!groupRow || pos) return;
    const w = cardRef.current?.offsetWidth ?? 820;
    const x = Math.max(16, Math.round((window.innerWidth - w) / 2) + index * 30);
    const y = 72 + index * 30;
    setPos({ x, y });
  }, [groupRow, index, pos]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const x = Math.max(8, e.clientX - dragRef.current.dx);
      const y = Math.max(8, e.clientY - dragRef.current.dy);
      setPos({ x, y });
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.classList.remove('is-dragging-window');
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const startDrag = (e: ReactMouseEvent) => {
    if (e.button !== 0) return;
    // 헤더의 버튼/입력 위에서 시작한 클릭은 드래그로 보지 않는다(수정/삭제/닫기 보호).
    if ((e.target as HTMLElement).closest('button, input, .group-detail-header-actions')) return;
    const rect = cardRef.current?.getBoundingClientRect();
    const baseX = pos?.x ?? rect?.left ?? 0;
    const baseY = pos?.y ?? rect?.top ?? 0;
    dragRef.current = { dx: e.clientX - baseX, dy: e.clientY - baseY };
    document.body.classList.add('is-dragging-window');
    onFocus?.();
    e.preventDefault();
  };

  if (!groupRow) return null;

  return (
    <>
    <div
      ref={cardRef}
      className="delivery-hover-card group-detail-card group-detail-floating"
      role="dialog"
      style={pos ? { left: pos.x, top: pos.y, zIndex } : { zIndex, visibility: 'hidden' }}
      onMouseDown={() => onFocus?.()}>
        <div
          className="delivery-hover-card-header group-detail-drag-handle"
          onMouseDown={startDrag}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {isEditing ? (
              <input
                className="group-edit-input group-edit-title"
                value={editName}
                onChange={e => setEditName(e.target.value)}
              />
            ) : (
              <div className="delivery-hover-title">{detail?.productName ?? groupRow.productName}</div>
            )}
            <div className="delivery-hover-subtitle">
              {groupRow.customerName}
              {groupRow.siteName ? ` · ${groupRow.siteName}` : ''}
              {' · '}
              {/* 기술지원·이슈 상세에서 열면 totalQty 를 모르고(0) 들어온다 — 그땐 불러온 SN 수로. */}
              {groupRow.shipDate ?? '-'} · {groupRow.totalQty || detail?.labels.length || 0}대
              {groupRow.status === 'DELIVERED' && isShipDelivered ? (
                <span className="finished-unit-badge" title="기술지원팀 방문 없이 배송 납품으로 완료된 건">
                  배송 납품
                </span>
              ) : null}
              {groupRow.deliveryType === 'BMT' ? (
                <span
                  className={`delivery-bmt-badge ${isBmtRecovered ? 'is-recovered' : ''}`}
                  title={
                    isBmtRecovered
                      ? `BMT · 회수완료 (${bmtRecoveredDateShown})`
                      : 'BMT · 회수 대상 (납품중)'
                  }>
                  {isBmtRecovered
                    ? `BMT 회수완료 (${bmtRecoveredDateShown})`
                    : 'BMT 진행중'}
                </span>
              ) : null}
            </div>
          </div>
          <div className="group-detail-header-actions">
            {detail && !isEditing && (
              <button className="group-edit-btn" onClick={startEdit} type="button">수정</button>
            )}
            {detail && !isEditing
              && groupRow.deliveryType === 'BMT'
              && !isBmtRecovered
              && detail.labels.length > 0 && (
              <button
                type="button"
                className="group-edit-btn"
                onClick={handleRecoverBmt}
                disabled={isRecoveringBmt}
                title="이 그룹의 BMT 장비를 모두 회수완료로 전환합니다.">
                {isRecoveringBmt ? '처리 중...' : '↩ 회수 처리'}
              </button>
            )}
            {detail && !isEditing && userCanDelete && detail.labels.length > 0 && (
              <button
                type="button"
                className="group-edit-btn group-edit-btn--danger"
                onClick={handleCancelGroup}
                disabled={isCancelingGroup}
                title="이 그룹의 모든 시스템을 한 번에 삭제합니다.">
                {isCancelingGroup ? '삭제 중...' : `🗑 전체 삭제 (${detail.labels.length})`}
              </button>
            )}
            {isEditing && (
              <>
                <button
                  className="group-edit-btn group-edit-btn--save"
                  onClick={saveEdit}
                  disabled={isSaving}
                  type="button">
                  {isSaving ? '저장 중...' : '저장'}
                </button>
                <button
                  className="group-edit-btn group-edit-btn--cancel"
                  onClick={() => {
                    setIsEditing(false);
                    setNewUnitCodes([]);
                    setUnitConflict(null);
                  }}
                  type="button">
                  취소
                </button>
              </>
            )}
            <button className="delivery-hover-close" onClick={onClose} type="button">✕</button>
          </div>
        </div>

        {/* 단계 줄 — 머리 아래·본문 스크롤 밖에 고정. 드래그 핸들 밖이라 이동과 무관. 편집 중엔 숨김. */}
        {/* 불러오는 중·실패 때는 그리지 않는다. 창 하나를 돌려쓰는 화면에서 다른 묶음을 누르면 groupRow 는 바로 바뀌지만
            detail 은 이전 묶음 것이 남는다. 그 사이 [납품완료 처리]를 누르면 이전 묶음 SN 이 처리된다. */}
        {detail && stageStatus && !isEditing && !loading && !loadError ? (
          <GroupStageBar
            status={stageStatus}
            // 납품중 전 단계는 주 담당자가 있어야 백엔드가 납품완료를 받는다(ProductService.confirmDelivered).
            hasAssignee={
              detail.deliveredById != null ||
              (stageStatus === 'IN_DELIVERY' && detail.additionalAssignees.length > 0)
            }
            assigneeNames={[detail.deliveredByName, ...detail.additionalAssignees.map(a => a.name)]
              .filter(Boolean)
              .join(', ')}
            canAssign={canAssignDeliveryTeam(currentUser)}
            canConfirm={
              detail.labels.length > 0 &&
              (stageStatus === 'IN_DELIVERY' || detail.deliveredById != null) &&
              canConfirmDelivered(currentUser, detail.deliveredById, detail.additionalAssignees)
            }
            confirming={isConfirmingDelivered}
            onConfirm={() => void handleConfirmDelivered()}
            onGoAssign={() => deliveryTeamCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          />
        ) : null}

        <div className="group-detail-body">
          {loading && <div className="group-detail-loading">불러오는 중...</div>}
          {loadError && <div className="group-detail-error">{loadError}</div>}

          {detail && (
            <>
            <div className="group-detail-meta">
              {isEditing ? (
                <div className="group-edit-form">
                  <label className="group-edit-row">
                    <span>제조사</span>
                    <input className="group-edit-input" value={editMaker} onChange={e => setEditMaker(e.target.value)} />
                  </label>
                  <label className="group-edit-row">
                    <span>고객사</span>
                    <input
                      className="group-edit-input"
                      list="group-edit-customer-list"
                      value={editCustomerName}
                      onChange={e => {
                        const name = e.target.value;
                        const matched = findCustomerByName(bundle.customers, name);
                        setEditCustomerName(name);
                        const nextCustomerId = matched?.id ?? null;
                        if (nextCustomerId !== editCustomerId) {
                          setEditSiteId(null);
                          setEditSiteName('');
                        }
                        setEditCustomerId(nextCustomerId);
                      }}
                    />
                    <datalist id="group-edit-customer-list">
                      {bundle.customers.map(c => <option key={c.id} value={c.customerName} />)}
                    </datalist>
                  </label>
                  <label className="group-edit-row">
                    <span>납품지역</span>
                    <SiteCombobox
                      apiBaseUrl={apiBaseUrl}
                      customerId={editCustomerId}
                      value={editSiteId}
                      valueName={editSiteName}
                      onChange={(siteId, siteName) => {
                        setEditSiteId(siteId);
                        setEditSiteName(siteName);
                      }}
                    />
                  </label>
                  <label className="group-edit-row">
                    <span>생산일</span>
                    <input className="group-edit-input" type="date" max="9999-12-31" value={editShipDate} onChange={e => setEditShipDate(e.target.value)} />
                  </label>
                  <label className="group-edit-row">
                    <span>납품일</span>
                    <input className="group-edit-input" type="date" max="9999-12-31" value={editDeliveryDate} onChange={e => setEditDeliveryDate(e.target.value)} />
                    <small className="group-edit-hint">비우면 생산일과 같게 자동 설정됩니다</small>
                  </label>
                  <label className="group-edit-row">
                    <span>수량</span>
                    <input className="group-edit-input" type="number" min="1" value={editQty} onChange={e => setEditQty(e.target.value)} />
                  </label>
                  <label className="group-edit-row">
                    <span>영업 담당</span>
                    <select className="group-edit-input" value={editSalesOwnerUserId ?? ''} onChange={e => setEditSalesOwnerUserId(e.target.value ? Number(e.target.value) : null)}>
                      <option value="">- 없음 -</option>
                      {salesOwnerOptions.map(u => <option key={u.id} value={u.id ?? ''}>{u.userName}</option>)}
                    </select>
                  </label>
                  <label className="group-edit-row">
                    <span>QC 확인 담당자</span>
                    <select className="group-edit-input" value={editQcUserId ?? ''} onChange={e => setEditQcUserId(e.target.value ? Number(e.target.value) : null)}>
                      <option value="">- 없음 -</option>
                      {qcUserOptions.map(u => (
                        <option key={u.id} value={u.id ?? ''}>{u.userName}{u.initialCode ? ` (${u.initialCode})` : ''}</option>
                      ))}
                    </select>
                  </label>
                  <label className="group-edit-row">
                    <span>납품 담당자</span>
                    <select className="group-edit-input" value={editDeliveredByUserId ?? ''} onChange={e => setEditDeliveredByUserId(e.target.value ? Number(e.target.value) : null)}>
                      <option value="">- 미지정 -</option>
                      {deliveredByOptions.map(u => <option key={u.id} value={u.id ?? ''}>{u.userName}</option>)}
                    </select>
                  </label>
                  <label className="group-edit-row">
                    <span>상태</span>
                    <select className="group-edit-input" value={editStatus} onChange={e => setEditStatus(e.target.value)}>
                      <option value="PENDING">QC대기</option>
                      <option value="COMPLETED">QC완료</option>
                      <option value="DELIVERY_PENDING">배정 대기</option>
                      <option value="IN_DELIVERY">납품중</option>
                      <option value="DELIVERED">납품완료</option>
                      <option value="FAILED">불량</option>
                    </select>
                  </label>
                  <label className="group-edit-row">
                    <span>납품 유형</span>
                    <select
                      className="group-edit-input"
                      value={editDeliveryType}
                      onChange={e => setEditDeliveryType(e.target.value as DeliveryType)}>
                      <option value="SALE">판매</option>
                      <option value="BMT">BMT</option>
                    </select>
                  </label>
                  {/* 완본체 여부는 체크박스 하나로 — 라디오(완본체/PDF 첨부 택1)로 두면 아무것도
                      안 고른 등록 건도 수정 진입 시 'PDF 첨부'가 선택된 것처럼 보인다.
                      PDF 파일 자체는 아래 PDF 섹션에서 관리. 직접납품은 PDF 와 무관한 별도 체크. */}
                  <div className="group-edit-row group-edit-options-row">
                    <span>옵션</span>
                    <div className="group-edit-options">
                      <label className="finished-unit-checkbox">
                        <input
                          checked={editIsFinishedUnit}
                          onChange={e => setEditIsFinishedUnit(e.target.checked)}
                          type="checkbox"
                        />
                        <span>완본체 사양서</span>
                      </label>
                      <span className="group-edit-options-divider" aria-hidden="true" />
                      <label className="finished-unit-checkbox">
                        <input
                          checked={editIsDirectDelivery}
                          onChange={e => setEditIsDirectDelivery(e.target.checked)}
                          type="checkbox"
                        />
                        <span>직접납품</span>
                      </label>
                    </div>
                  </div>
                  <label className="group-edit-row">
                    <span>메모</span>
                    <textarea className="group-edit-input" rows={2} value={editMemo} onChange={e => setEditMemo(e.target.value)} />
                  </label>
                  {/* 수량을 늘리면 늘어난 유닛 수만큼 SN(번호)을 직접 지정하는 섹션(폼 전체폭). */}
                  {extraUnitCount > 0 && (
                    <div className="group-edit-extra-units">
                      <div className="group-edit-extra-units-head">
                        <span className="group-edit-extra-units-title">
                          추가 유닛 번호 · {extraUnitCount}대
                        </span>
                        <span className="group-edit-extra-units-hint">
                          {previewLoading ? '다음 번호 불러오는 중…' : '생산일 기준 다음 번호로 채웠습니다. 필요하면 직접 수정하세요.'}
                        </span>
                      </div>
                      <div className="group-edit-extra-units-list">
                        {Array.from({ length: extraUnitCount }).map((_, i) => {
                          const value = newUnitCodes[i] ?? '';
                          const isConflict = unitConflict != null && value.trim() === unitConflict.code;
                          const inputId = `group-extra-unit-${i}`;
                          return (
                            <div className="group-edit-extra-unit" key={i}>
                              <label className="group-edit-extra-unit-label" htmlFor={inputId}>
                                추가 #{i + 1}
                              </label>
                              <input
                                id={inputId}
                                className={`group-edit-extra-unit-input${isConflict ? ' is-conflict' : ''}`}
                                value={value}
                                autoComplete="off"
                                spellCheck={false}
                                placeholder="예: 20260630-15"
                                aria-invalid={isConflict}
                                onChange={e => {
                                  const next = e.target.value;
                                  setNewUnitCodes(prev => {
                                    const arr = prev.slice(0, extraUnitCount);
                                    while (arr.length < extraUnitCount) arr.push('');
                                    arr[i] = next;
                                    return arr;
                                  });
                                  // 사용자가 값을 고치면 이전 충돌 표시는 해제.
                                  if (unitConflict) setUnitConflict(null);
                                }}
                              />
                              {isConflict && (
                                <p className="group-edit-extra-unit-error">{unitConflict.message}</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="group-info-grid">
                  <div className="group-info-card">
                    <span>제품명</span>
                    <strong>{detail.productName || '-'}</strong>
                  </div>
                  {/* PDF 첨부 유형 — 완본체 저장 반영을 조회 모드에서 확인할 수 있는 표시. */}
                  <div className="group-info-card">
                    <span>PDF 첨부 유형</span>
                    <strong>
                      {detail.isFinishedUnit
                        ? '완본체 사양서'
                        : detail.finishedUnitPdfId != null
                          ? 'PDF 첨부'
                          : '—'}
                    </strong>
                  </div>
                  <div className="group-info-card">
                    <span>납품지역</span>
                    <strong>
                      {detail.siteName ? (
                        <>
                          {detail.siteName}
                          {detail.siteRegion ? ` (${detail.siteRegion})` : ''}
                        </>
                      ) : '-'}
                    </strong>
                  </div>
                  <div className="group-info-card">
                    <span>영업 담당</span>
                    <strong>{detail.salesOwnerName || '-'}</strong>
                  </div>
                  {/* QC 확인 담당자 — 조립 담당자와 동일하게 이름 옆에 확인 시점(날짜)을 함께 표시.
                      이름이 없으면 '-', 시점이 없으면 날짜 생략. */}
                  <div className="group-info-card">
                    <span>QC 확인 담당자</span>
                    {detail.qcUserName ? (
                      <strong className="inline-assign-row inline-assign-row--names">
                        {detail.qcUserName}
                        {formatDateOnly(detail.qcConfirmedAt) && (
                          <span className="inline-assign-date">
                            {formatDateOnly(detail.qcConfirmedAt)}
                          </span>
                        )}
                      </strong>
                    ) : (
                      <strong>-</strong>
                    )}
                  </div>
                  {/* 조립 담당자 — 직접 입력하지 않는다. 주간 조립/QC 일정 보드에서 SN을 체크하면
                      체크한 사람 이름과 조립 시점이 여기에 자동으로 채워진다(가장 최근 조립된 SN 기준). */}
                  <div className="group-info-card">
                    <span>조립 담당자</span>
                    {detail.assembleUserName ? (
                      <strong className="inline-assign-row inline-assign-row--names">
                        {detail.assembleUserName}
                        {formatDateOnly(detail.assembledAt) && (
                          <span className="inline-assign-date">
                            {formatDateOnly(detail.assembledAt)}
                          </span>
                        )}
                      </strong>
                    ) : (
                      <strong className="inline-assign-muted">아직 조립 체크 전</strong>
                    )}
                  </div>
                  {/* 납품 담당자 — 주 담당자 + 추가 담당자를 하나의 다중 선택으로 통합.
                      지정돼 있으면 기본은 이름 전부(주=굵게)+납품일 읽기전용, 권한자만 [수정] 으로 편집.
                      미지정이면 권한자만 [지정] 버튼으로 편집 진입. 비권한자는 이름만. */}
                  <div
                    ref={deliveryTeamCardRef}
                    className="group-info-card inline-assign-card group-info-card-wide">
                    <span>납품 담당자</span>
                    {/* 납품 담당자(주 1명 + 추가 다수) 통합 지정 — "내 업무" 배정대기와 동일 공용 컴포넌트.
                        지정/변경 시 그룹 상세를 다시 불러와 화면 갱신(onChanged). */}
                    <DeliveryTeamCombobox
                      apiBaseUrl={apiBaseUrl}
                      groupKey={{
                        customerId: groupRow.customerId,
                        shipDate: groupRow.shipDate,
                        productName: groupRow.productName,
                        siteId: groupRow.siteId,
                        // 스코프로 열렸으면 담당자 지정·배송 납품도 그 예정일 SN 들만 대상.
                        deliveryScheduledDate: scopeDeliveryScheduledDate,
                      }}
                      deliveredById={detail.deliveredById ?? null}
                      deliveredByName={detail.deliveredByName ?? null}
                      deliveredByShipping={isShipDelivered}
                      additionalAssignees={detail.additionalAssignees}
                      engineerUsers={deliveredByOptions}
                      currentUser={currentUser}
                      scheduledDate={detail.deliveryScheduledDate}
                      onChanged={reloadDeliveryTeam}
                      onNotify={onNotify}
                    />
                  </div>
                  {/* 대리 승인 표시 — 납품완료를 담당자 본인이 아닌 사람(부장 등)이 눌렀을 때만.
                      납품자 본인이 나중에 "내가 안 눌렀는데?" 헷갈리지 않게 누가 승인했는지 남긴다. */}
                  {detail.deliveredConfirmedByName &&
                  detail.deliveredConfirmedById !== detail.deliveredById ? (
                    <div className="group-info-card group-info-card-wide">
                      <span>납품완료 승인</span>
                      <strong>{detail.deliveredConfirmedByName} 승인</strong>
                    </div>
                  ) : null}
                  {detail.memo && (
                    <div className="group-info-card group-info-card-wide">
                      <span>메모</span>
                      <strong>{detail.memo}</strong>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* PDF 는 완본체 여부와 무관하게 항상 관리 블록으로 노출 — 첨부/교체/삭제 지원.
                업로드는 그룹 재업로드 시 백엔드가 기존 파일을 자동 정리(=교체)하고, 성공 후 reloadDeliveryTeam 으로 상세 재조회. */}
            {/* 편집모드 체크박스와 공유하는 단일 파일 입력. */}
            <input
              ref={pdfFileInputRef}
              type="file"
              accept="application/pdf"
              style={{ display: 'none' }}
              onChange={handlePdfFileSelected}
            />
            <GroupFinishedUnitPdfManager
              apiBaseUrl={apiBaseUrl}
              pdfId={detail.finishedUnitPdfId}
              originalFileName={detail.finishedUnitPdfOriginalFileName}
              previewVersion={pdfPreviewVersion}
              busy={pdfBusy}
              isEditing={isEditing}
              onPick={openPdfPicker}
              onDelete={handlePdfDelete}
            />
            {detail.finishedUnitPdfId ? null : isEditing && detail.hasMixedSpecs ? (
              <div className="spec-mix-banner">
                서로 다른 부품 구성이 포함된 납품 건입니다. 이 화면에서는 공통 정보만 수정하고, 부품 구성은 아래 사양별 라벨 기준으로 확인합니다.
              </div>
            ) : isEditing && !detail.hasMixedSpecs ? (
              <GroupBomEditor
                bundle={bundle}
                isEditing={isEditing}
                representativeBom={detail.representativeBom}
                editBomList={editBomList}
                setEditBomList={setEditBomList}
              />
            ) : null}

            {!isEditing && !detail.isFinishedUnit && detail.specGroups && detail.specGroups.length > 0 ? (
              <div className="group-detail-section">
                <div className="group-detail-section-title">
                  사양 구성 ({detail.specVariantCount ?? detail.specGroups.length}종)
                </div>
                {detail.hasMixedSpecs ? (
                  <div className="spec-mix-banner">
                    사양 번호와 개별 라벨의 사양 번호가 서로 대응됩니다.
                  </div>
                ) : null}
                <div className="spec-group-list">
                  {detail.specGroups.map(group => (
                    <div
                      className={`spec-group-card ${activeSpecGroupNo === group.specGroupNo ? 'is-active' : ''}`}
                      key={group.specGroupNo}
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveSpecGroupNo(current => current === group.specGroupNo ? null : group.specGroupNo)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setActiveSpecGroupNo(current => current === group.specGroupNo ? null : group.specGroupNo);
                        }
                      }}>
                      <div className="spec-group-card-head">
                        <strong>사양 {group.specGroupNo}</strong>
                        <span>{group.quantity}대</span>
                      </div>
                      <em>
                        SN: {formatSpecLabelRange(group)}
                      </em>
                      <div className="spec-group-bom-list">
                        {sortBom(group.bom).map((part, index) => (
                          <div
                            className="spec-group-bom-row"
                            key={`${group.specGroupNo}-${part.category}-${part.partName}-${index}`}>
                            <span className={`bom-cat bom-cat--${part.category ?? 'other'}`}>
                              {formatCategoryLabel(part.category)}
                            </span>
                            <strong>{part.partName}</strong>
                            <em>{part.quantity ?? 1}개</em>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <GroupLabelList
              apiBaseUrl={apiBaseUrl}
              labels={detail.labels}
              activeSpecGroupNo={activeSpecGroupNo}
              onClearSpecGroup={() => setActiveSpecGroupNo(null)}
              asList={asList}
              asLoading={asLoading}
              asError={asError}
              issueList={issueList}
              issueLoading={issueLoading}
              issueError={issueError}
              onOpenIssue={openIssueDetail}
              openIssueIds={openIssueIds}
              onCreateIssue={setCreateIssueProductId}
              onCancelLabel={userCanDelete ? handleCancelOneLabel : undefined}
              cancelingLabelIds={cancelingLabelIds}
              onChangeLabelCode={userCanDelete ? handleChangeLabelCode : undefined}
              onNotify={onNotify}
              onRefreshList={onRefreshList}
            />
            </>
          )}
        </div>
      </div>

      {/* 이슈 상세 — 납품 상세 모달(zIndex) 위에 뜨는 플로팅 창(여러 개 동시). 수정/상태변경/삭제 가능. */}
      {openIssueList.map((issue, i) => (
        <IssueDetailPanel
          key={issue.id}
          floating
          apiBaseUrl={apiBaseUrl}
          issue={issue}
          index={i}
          zIndex={zIndex + 10 + i}
          onFocus={() => focusIssueDetail(issue.id)}
          onClose={() => closeIssueDetail(issue.id)}
          onStatusChange={handleIssueStatusChange}
          onDelete={handleIssueDelete}
          onPatched={handleIssuePatched}
          onNotify={onNotify}
          users={bundle.users ?? []}
        />
      ))}

      {/* 이슈 등록 — SN 행 이력에서 연다. 모달과 열린 이슈 상세 위에 뜬다. 등록 토스트는 폼이 띄운다. */}
      {createIssueProductId != null && detail && (
        <IssueCreateForm
          key={createIssueProductId}
          apiBaseUrl={apiBaseUrl}
          onNotify={onNotify}
          initialValues={{ productId: createIssueProductId }}
          initialProductLabel={`${detail.productName} · SN ${detail.labels.find(l => l.productId === createIssueProductId)?.productCode ?? createIssueProductId}`}
          zIndex={zIndex + 10 + openIssueList.length}
          onClose={() => setCreateIssueProductId(null)}
          onCreated={() => {
            setCreateIssueProductId(null);
            setIssueReloadToken(t => t + 1);
          }}
        />
      )}
    </>
  );
}
