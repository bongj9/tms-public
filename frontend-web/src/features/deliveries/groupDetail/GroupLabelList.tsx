import { useEffect, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, ChangeEvent } from 'react';

import {
  applyHardwareSerials,
  fetchAsRequestAttachmentBlob,
  fetchAsRequestAttachments,
} from '../../../api';
import { fetchSystemDetail } from '../../../api/productQueryApi';
import type {
  AsRequestAttachmentDto,
  AsRequestDto,
  HardwareSerialsRequest,
  IssueRequestDto,
  LabelInfo,
  SystemDetail,
} from '../../../types/inventory';
import type { NotifyHandler } from '../../../types/uiTypes';
import { StatusPill } from '../../../components/StatusPill';
import { formatDate } from '../../../utils/format';
import { parseInventorySpec } from '../../../utils/parseInventorySpec';
import { IssueListRow } from '../../issue-management/issueListShared';
import { AS_SERVICE_TYPE_LABEL } from '../../as-management/asListShared';
import { CollectedSpecView } from './CollectedSpecView';

export function GroupLabelList({
  apiBaseUrl,
  labels,
  activeSpecGroupNo,
  onClearSpecGroup,
  asList,
  asLoading,
  asError,
  issueList,
  issueLoading,
  issueError,
  onOpenIssue,
  openIssueIds,
  onCreateIssue,
  onCancelLabel,
  cancelingLabelIds,
  onChangeLabelCode,
  onNotify,
  onRefreshList,
}: {
  apiBaseUrl: string;
  labels: LabelInfo[];
  activeSpecGroupNo: number | null;
  onClearSpecGroup: () => void;
  asList: AsRequestDto[];
  asLoading: boolean;
  asError: string | null;
  // 이슈사항 이력 — A/S 와 대칭. 행(productId)별로 필터해 조회. 목록은 가볍게, 자세한 건 플로팅 창(부모).
  issueList: IssueRequestDto[];
  issueLoading: boolean;
  issueError: string | null;
  /** 이슈 행 클릭 시 부모(GroupDetailModal)가 플로팅 상세 창을 띄우도록 위임. 수정/상태변경 모두 거기서. */
  onOpenIssue: (issue: IssueRequestDto) => void;
  /** 현재 플로팅으로 열려 있는 이슈 id 셋 — 행 선택 하이라이트(.is-selected)용. */
  openIssueIds: Set<number>;
  /** 이력 섹션 "+ 이슈 등록" — 부모가 이 SN(productId)을 미리 채운 등록 폼을 띄운다. */
  onCreateIssue: (productId: number) => void;
  /** 권한자에 한해 부모가 주입. 라벨 행 우측 ✕ 버튼이 호출. */
  onCancelLabel?: (label: LabelInfo) => void;
  /** 현재 취소 중인 라벨 ID 셋 — 버튼 비활성/로딩 표시용. */
  cancelingLabelIds?: Set<number>;
  /**
   * 권한자에 한해 부모가 주입. 개별 SN(productCode) 변경 저장.
   * 성공하면 true 를 반환 — 그때만 인라인 편집 모드를 닫는다.
   * 실패(409 중복 등)면 false 를 반환하고, 부모가 onNotify 로 안내한다(입력값 유지).
   */
  onChangeLabelCode?: (label: LabelInfo, nextCode: string) => Promise<boolean>;
  /** 토스트 알림 — QC문서 txt 드롭 결과 안내용. 부모(GroupDetailModal)가 주입. */
  onNotify?: NotifyHandler;
  /** 부모 검색 카드 갱신 콜백 — 부품 상세 반영 후 stale 방지용으로 호출(선택). */
  onRefreshList?: () => void;
}) {
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  // 개별 SN 인라인 편집: 편집 중인 라벨의 productId → 입력값.
  const [editingCodeId, setEditingCodeId] = useState<number | null>(null);
  const [editingCodeValue, setEditingCodeValue] = useState('');
  const [savingCodeId, setSavingCodeId] = useState<number | null>(null);

  // QC문서 txt 드롭/선택 — 행(productId)별 상태.
  //   applyingSpecId : 현재 반영 중인 행(스피너/잠금 표시).
  //   dragOverId     : 드래그가 올라와 있는 행(점선 강조).
  const [applyingSpecId, setApplyingSpecId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  // 이번 세션에서 방금 QC문서를 성공적으로 드롭/업로드한 행(productId) 추적.
  // label.hasQcDocument 가 아직 false 인 직후에도 즉시 "업로드 완료"로 보이게 한다.
  const [uploadedSpecIds, setUploadedSpecIds] = useState<Set<number>>(new Set());
  // 각 행의 숨겨진 file input 참조 — "QC문서" 버튼 클릭 → input.click().
  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  /**
   * 한 행(서버 1대)에 QC문서 txt 파일을 적용한다.
   * 1) 텍스트 읽기 → parseInventorySpec
   * 2) txt의 internal_serial_no 가 행 productCode 와 다르면 confirm 경고
   * 3) applyHardwareSerials 호출 → 성공 시 해당 행 systemDetail 재조회 + onRefreshList
   */
  const applySpecFile = async (label: LabelInfo, file: File) => {
    if (applyingSpecId != null) return;
    // 확장자/타입 가드 — .txt 또는 text/plain 만 허용.
    const isTxt =
      file.name.toLowerCase().endsWith('.txt') ||
      file.type === 'text/plain' ||
      file.type === '';
    if (!isTxt) {
      onNotify?.('QC문서는 .txt 파일만 업로드할 수 있습니다.', 'error');
      return;
    }

    let parsed;
    let rawText = '';
    try {
      rawText = await file.text();
      parsed = parseInventorySpec(rawText, file.name);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? `QC문서 파싱 실패: ${err.message}` : 'QC문서 txt를 읽지 못했습니다.',
        'error',
      );
      return;
    }

    // SN(productCode) 없는 레거시 행은 적용 대상이 될 수 없다(빈 URL 요청 방지).
    const rowCode = label.productCode?.trim() ?? '';
    if (!rowCode) {
      onNotify?.('이 행은 SN(productCode)이 없어 QC문서를 반영할 수 없습니다.', 'error');
      return;
    }

    // 파싱 프리뷰 — 사용자가 "보고 결정"할 수 있도록 식별값 + 사양 요약을 confirm 으로 노출.
    const spec = parsed.spec;
    const previewLines: string[] = [
      `[식별]`,
      `  시스템 S/N: ${parsed.systemSerialNo ?? '미포함'}`,
      `  메인보드 S/N: ${parsed.mainboardSerialNo ?? '미포함'}`,
      `  UUID: ${parsed.systemUuid ?? '미포함'}`,
      ``,
      `[부품 상세]`,
    ];
    if (spec.manufacturer || spec.productName) {
      previewLines.push(`  제품: ${[spec.manufacturer, spec.productName].filter(Boolean).join(' / ')}`);
    }
    if (spec.cpu) previewLines.push(`  CPU: ${spec.cpu.model} ×${spec.cpu.count}`);
    if (spec.memory) {
      const mods = spec.memory.modules.map(m => `${m.sizeGb}G×${m.count}`).join(', ');
      previewLines.push(`  RAM: ${spec.memory.totalGb}GB${mods ? ` (${mods})` : ''}`);
    }
    if (spec.disks.length > 0) {
      previewLines.push(
        `  디스크: ${spec.disks.map(d => (d.size ? `${d.model} (${d.size})` : d.model)).join(', ')}`,
      );
    }
    if (spec.nics.length > 0) {
      previewLines.push(`  NIC: ${spec.nics.map(n => `${n.model} ×${n.count}`).join(', ')}`);
    }
    if (spec.gpus.length > 0) previewLines.push(`  GPU: ${spec.gpus.map(g => g.model).join(', ')}`);
    if (spec.raids.length > 0) previewLines.push(`  RAID: ${spec.raids.map(r => r.model).join(', ')}`);

    // 시리얼 대조 — 다르면 경고를 프리뷰 맨 위에 덧붙인다.
    const txtSerial = parsed.internalSerialNo;
    const header =
      txtSerial && txtSerial !== rowCode
        ? `⚠ 파일 시리얼(${txtSerial})이 이 서버(${rowCode})와 다릅니다.\n\n`
        : '';
    const proceed = window.confirm(
      `${header}아래 내용을 서버 ${rowCode} 에 반영할까요?\n\n${previewLines.join('\n')}`,
    );
    if (!proceed) return;

    const collectedSpecJson = JSON.stringify(parsed.spec);
    // 원문(verbatim txt) 도 함께 전송 → product.collectedSpecRaw 저장 → "부품 상세 원본 txt 보기" 뷰어 소스.
    const collectedSpecRaw = rawText;
    const payload: HardwareSerialsRequest = {
      systemSerialNo: parsed.systemSerialNo,
      mainboardSerialNo: parsed.mainboardSerialNo,
      systemUuid: parsed.systemUuid,
      sourceFileName: file.name,
      collectedSpec: collectedSpecJson,
      collectedSpecRaw,
      serials: [],
    };

    setApplyingSpecId(label.productId);
    try {
      const updated = await applyHardwareSerials(apiBaseUrl, rowCode, payload);
      // 성공 즉시 로컬 업로드 Set 에 추가 → 드롭존이 곧장 "업로드 완료"로 전환.
      setUploadedSpecIds(prev => {
        const next = new Set(prev);
        next.add(label.productId);
        return next;
      });
      onNotify?.(
        `QC문서 반영 완료: 시스템 S/N ${parsed.systemSerialNo ?? '미포함'}`,
        'success',
      );
      // 펼쳐져 있거나 이미 조회된 행이면 systemDetail 을 다시 받아 즉시 갱신.
      try {
        const sd = await fetchSystemDetail(apiBaseUrl, label.productId);
        // system-detail 응답에 collectedSpec 이 아직 없을 수 있으므로(백엔드 반영 전 대비)
        // 방금 PATCH 가 돌려준 ProductDto 값으로 보강한다.
        setSystemDetails(prev => ({
          ...prev,
          [label.productId]: {
            ...sd,
            collectedSpec: sd.collectedSpec ?? updated.collectedSpec ?? collectedSpecJson,
            collectedSpecAt: sd.collectedSpecAt ?? updated.collectedSpecAt ?? null,
            // 원문/파일명도 드롭 직후 즉시 반영(백엔드 system-detail 미반영 대비 PATCH 응답·로컬값으로 보강).
            collectedSpecRaw: sd.collectedSpecRaw ?? updated.collectedSpecRaw ?? collectedSpecRaw,
            sourceFileName: sd.sourceFileName ?? updated.sourceFileName ?? file.name,
          },
        }));
        setSystemDetailErrors(prev => {
          const next = { ...prev };
          delete next[label.productId];
          return next;
        });
      } catch {
        // 상세 재조회 실패는 치명적이지 않다 — 반영 자체는 성공.
      }
      if (onRefreshList) onRefreshList();
    } catch (err) {
      onNotify?.(
        err instanceof Error ? `반영 실패: ${err.message}` : '하드웨어 시리얼 반영 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setApplyingSpecId(null);
    }
  };

  const onSpecDrop = (label: LabelInfo) => (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(null);
    const file = e.dataTransfer.files?.[0];
    if (file) void applySpecFile(label, file);
  };

  const onSpecFileChange = (label: LabelInfo) => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void applySpecFile(label, file);
    // 같은 파일 재선택 가능하도록 값 초기화.
    e.target.value = '';
  };

  const startEditCode = (label: LabelInfo) => {
    setEditingCodeId(label.productId);
    setEditingCodeValue(label.productCode ?? '');
  };
  const cancelEditCode = () => {
    setEditingCodeId(null);
    setEditingCodeValue('');
  };
  const saveEditCode = async (label: LabelInfo) => {
    if (!onChangeLabelCode) return;
    setSavingCodeId(label.productId);
    const ok = await onChangeLabelCode(label, editingCodeValue);
    setSavingCodeId(null);
    if (ok) cancelEditCode();
    // 실패 시엔 편집 상태/입력값을 그대로 두어 사용자가 다른 번호로 재시도할 수 있게 한다.
  };
  const [expandedAsIds, setExpandedAsIds] = useState<Set<number>>(new Set());
  const [systemDetails, setSystemDetails] = useState<Record<number, SystemDetail | null>>({});
  const [systemDetailErrors, setSystemDetailErrors] = useState<Record<number, string>>({});
  const [attachmentsByAsId, setAttachmentsByAsId] = useState<Record<number, AsRequestAttachmentDto[]>>({});
  const [attachmentUrls, setAttachmentUrls] = useState<Record<number, string>>({});
  const [attachmentLoadingIds, setAttachmentLoadingIds] = useState<Set<number>>(new Set());
  const [attachmentErrors, setAttachmentErrors] = useState<Record<number, string>>({});
  const attachmentUrlsRef = useRef<Record<number, string>>({});

  useEffect(() => () => {
    Object.values(attachmentUrlsRef.current).forEach(url => URL.revokeObjectURL(url));
  }, []);

  const toggleLabel = (label: LabelInfo) => {
    const id = label.productId;
    const isOpen = expandedIds.has(id);

    setExpandedIds(prev => {
      const next = new Set(prev);
      if (isOpen) {
        next.delete(id);
        return next;
      }
      next.add(id);
      return next;
    });

    if (!isOpen && !(id in systemDetails)) {
      fetchSystemDetail(apiBaseUrl, id)
        .then(sd => setSystemDetails(prev => ({ ...prev, [id]: sd })))
        .catch(err => {
          const msg = err instanceof Error ? err.message : '상세 정보를 불러오지 못했습니다.';
          setSystemDetailErrors(prev => ({ ...prev, [id]: msg }));
          setSystemDetails(prev => ({ ...prev, [id]: null }));
        });
    }
  };

  const toggleAs = (id: number) => {
    setExpandedAsIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });

    if (!(id in attachmentsByAsId) && !attachmentLoadingIds.has(id)) {
      setAttachmentLoadingIds(prev => new Set(prev).add(id));
      setAttachmentErrors(prev => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      fetchAsRequestAttachments(apiBaseUrl, id)
        .then(async attachments => {
          const imageAttachments = attachments.filter(attachment =>
            (attachment.contentType ?? '').toLowerCase().startsWith('image/'),
          );
          const urlEntries = await Promise.all(
            imageAttachments.map(async attachment => {
              const blob = await fetchAsRequestAttachmentBlob(apiBaseUrl, attachment.id);
              return [attachment.id, URL.createObjectURL(blob)] as const;
            }),
          );

          setAttachmentsByAsId(prev => ({ ...prev, [id]: attachments }));
          setAttachmentUrls(prev => {
            const next = { ...prev, ...Object.fromEntries(urlEntries) };
            attachmentUrlsRef.current = next;
            return next;
          });
        })
        .catch(err => {
          setAttachmentErrors(prev => ({
            ...prev,
            [id]: err instanceof Error ? err.message : '사진을 불러오지 못했습니다.',
          }));
          setAttachmentsByAsId(prev => ({ ...prev, [id]: [] }));
        })
        .finally(() => {
          setAttachmentLoadingIds(prev => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        });
    }
  };

  // 행(productId) 단위 기술지원 이력·이슈 섹션. 처음엔 펼쳐져 있고, 사용자가 접은 행만 기억한다.
  const [collapsedHistoryIds, setCollapsedHistoryIds] = useState<Set<number>>(new Set());

  /** 행(productId) 단위 기술지원 이력·이슈 섹션 펼침/접기. */
  const toggleHistoryRow = (productId: number) =>
    setCollapsedHistoryIds(prev => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });

  // 사양 카드 클릭으로 라벨 리스트가 필터링됐을 때, 사용자가 지금 어떤 필터 상태인지
  // 한눈에 알 수 있도록 리스트 위에 인디케이터를 표시한다. ✕ 해제 클릭이나 같은 사양
  // 카드를 다시 누르면 풀린다.
  const visibleLabels = labels.filter(
    label => activeSpecGroupNo === null || label.specGroupNo === activeSpecGroupNo,
  );

  return (
    <div className="group-detail-section">
      <div className="group-detail-section-title">
        개별 시리얼 ({activeSpecGroupNo === null ? labels.length : `${visibleLabels.length}/${labels.length}`}건)
      </div>
      {activeSpecGroupNo !== null ? (
        <div className="group-label-filter-bar">
          <span className="group-label-filter-text">
            <strong>사양 {activeSpecGroupNo}</strong> 시리얼 {visibleLabels.length}건만 보는 중
          </span>
          <button
            className="group-label-filter-clear"
            onClick={onClearSpecGroup}
            type="button">
            ✕ 필터 해제
          </button>
        </div>
      ) : null}
      <div className="group-label-list">
        {visibleLabels.map(label => {
          const isOpen = expandedIds.has(label.productId);
          const sd = systemDetails[label.productId];
          const labelAsList = asList.filter(as => as.productId === label.productId);
          const labelIssueList = issueList.filter(issue => issue.productId === label.productId);
          // 기술지원 이력·이슈 — 각각 날짜 내림차순.
          const asDate = (as: AsRequestDto) => as.visitDate ?? as.inboundAt ?? as.createdAt ?? '';
          const labelAsSorted = [...labelAsList].sort((a, b) => asDate(b).localeCompare(asDate(a)));
          const labelIssueSorted = [...labelIssueList].sort((a, b) =>
            (b.issueDate ?? b.createdAt ?? '').localeCompare(a.issueDate ?? a.createdAt ?? ''),
          );
          const labelIssueOpenCount = labelIssueList.filter(issue => issue.status === 'OPEN').length;
          const isHistoryOpen = !collapsedHistoryIds.has(label.productId);
          const isCanceling = cancelingLabelIds?.has(label.productId) ?? false;
          const isEditingCode = editingCodeId === label.productId;
          const isSavingCode = savingCodeId === label.productId;
          const isApplyingSpec = applyingSpecId === label.productId;
          const isDragOver = dragOverId === label.productId;
          // QC문서 업로드 완료 판정: 백엔드 플래그 / 이번 세션 드롭 / 이미 조회된 원문 존재.
          const hasQcDoc =
            label.hasQcDocument === true ||
            uploadedSpecIds.has(label.productId) ||
            (typeof systemDetails[label.productId]?.collectedSpecRaw === 'string' &&
              (systemDetails[label.productId]?.collectedSpecRaw ?? '').trim().length > 0);
          return (
            <div key={label.productId} className="group-label-item">
              <div className="group-label-row">
                {isEditingCode ? (
                  // SN 인라인 편집 모드 — 헤더 버튼 대신 입력칸 + 저장/취소.
                  <div className="group-label-code-edit">
                    <span className="group-label-code-edit-label">SN</span>
                    <input
                      className="group-label-code-input"
                      value={editingCodeValue}
                      autoFocus
                      disabled={isSavingCode}
                      onChange={e => setEditingCodeValue(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void saveEditCode(label);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelEditCode();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="group-label-code-save"
                      disabled={isSavingCode}
                      onClick={() => void saveEditCode(label)}>
                      {isSavingCode ? '저장 중...' : '저장'}
                    </button>
                    <button
                      type="button"
                      className="group-label-code-cancel"
                      disabled={isSavingCode}
                      onClick={cancelEditCode}>
                      취소
                    </button>
                  </div>
                ) : (
                  <button
                    className={`group-label-header ${isOpen ? 'is-open' : ''}`}
                    onClick={() => toggleLabel(label)}
                    type="button">
                    <span className="group-label-header-main">
                      {/* 왼쪽 정보군 — SN코드 + 추가마크 + 사양. 고정·nowrap. */}
                      <span className="group-label-info">
                        <strong className="group-label-code">
                          {label.isDirectDelivery ? (
                            <span
                              className="group-label-direct-mark"
                              title="부품만 직접 납품된 행 (시스템 SN 없음)">
                              부품 직접 납품
                            </span>
                          ) : (
                            <>SN: {label.productCode ?? `(없음 #${label.productId})`}</>
                          )}
                          {label.isAdditional && (
                            <span
                              className="group-label-additional-mark"
                              title="후속으로 추가 납품된 SN">
                              추가
                            </span>
                          )}
                        </strong>
                        {label.specGroupNo ? <em>사양 {label.specGroupNo}</em> : null}
                      </span>
                      {/* 오른쪽 상태뱃지 — QC. 이력 토글은 행 우측 sibling. */}
                      <span className="group-label-badges">
                        <span
                          className={`group-label-qc-badge${hasQcDoc ? ' is-done' : ''}`}
                          title={hasQcDoc ? 'QC문서 업로드 완료' : 'QC문서 미업로드'}>
                          {hasQcDoc ? '✅ QC' : '⬜ QC'}
                        </span>
                      </span>
                    </span>
                    <span className="group-label-action">{isOpen ? '접기' : '스펙 보기'}</span>
                  </button>
                )}
                {onChangeLabelCode && !isEditingCode && !label.isDirectDelivery && (
                  <button
                    type="button"
                    className="group-label-edit-code"
                    disabled={isCanceling}
                    onClick={() => startEditCode(label)}
                    title="이 시스템의 SN(번호) 수정">
                    ✎ SN
                  </button>
                )}
                {onCancelLabel && !isEditingCode && (
                  <button
                    type="button"
                    className="group-label-cancel"
                    disabled={isCanceling}
                    onClick={() => onCancelLabel(label)}
                    title="이 시스템(SN) 1건만 삭제">
                    {isCanceling ? '삭제 중...' : '🗑 삭제'}
                  </button>
                )}
                {/* 기술지원 이력·이슈 토글 — 처음엔 펼쳐져 있다. 0건이어도 보인다(여기서 이슈 등록). */}
                {!isEditingCode ? (
                  <button
                    type="button"
                    className={`group-label-issue-toggle${isHistoryOpen ? ' is-open' : ''}${labelIssueOpenCount > 0 ? ' has-open' : ''}`}
                    onClick={() => toggleHistoryRow(label.productId)}
                    title="이 SN 의 기술지원 이력과 이슈">
                    기술지원 {labelAsList.length} · 이슈 {labelIssueList.length} {isHistoryOpen ? '▲' : '▼'}
                  </button>
                ) : null}
              </div>
              {/* 기술지원 이력 / 이슈 — 이름을 그대로 쓴 두 묶음. 기술지원 행은 그 자리에서 펼치고, 이슈 행은 플로팅 상세(onOpenIssue). */}
              {isHistoryOpen && !isEditingCode && !asLoading && !issueLoading && !asError && !issueError
                && labelAsList.length === 0 && labelIssueList.length === 0 ? (
                /* 둘 다 0건이면 빈 칸 두 개 대신 한 줄. SN 이 많은 그룹에서 길어지지 않게. */
                <div className="group-label-issue-section is-empty">
                  <span className="no-serial-hint">이 장비에 기록된 기술지원 이력·이슈가 없습니다.</span>
                  <button
                    type="button"
                    className="group-label-spec-pick"
                    onClick={() => onCreateIssue(label.productId)}>
                    + 이슈 등록
                  </button>
                </div>
              ) : isHistoryOpen && !isEditingCode ? (
                <div className="group-label-issue-section">
                  <div className="sn-history-block">
                    <div className="group-label-issue-head">
                      <span className="part-serials-section-title">
                        기술지원 이력 <b>{labelAsList.length}</b>건
                      </span>
                    </div>
                    {asLoading ? (
                      <div className="group-detail-loading">기술지원 이력 불러오는 중...</div>
                    ) : asError ? (
                      <div className="group-detail-error" style={{ margin: '0.4rem 0' }}>
                        오류: {asError}
                      </div>
                    ) : labelAsSorted.length > 0 ? (
                      <div className="label-as-list">
                        {labelAsSorted.map(as => {
                          const isAsOpen = expandedAsIds.has(as.id);
                          const attachments = attachmentsByAsId[as.id] ?? [];
                          const imageAttachments = attachments.filter(attachment =>
                            (attachment.contentType ?? '').toLowerCase().startsWith('image/'),
                          );
                          return (
                            <div className="label-as-item" key={`as-${as.id}`}>
                              <button
                                className={`label-as-header ${isAsOpen ? 'is-open' : ''}`}
                                onClick={() => toggleAs(as.id)}
                                type="button">
                                <span className={`label-as-status label-as-status--${as.status.toLowerCase()}`}>
                                  {as.status === 'RECEIVED' ? '진행중' : '완료'}
                                </span>
                                <strong>{as.issueSummary || '(내용 없음)'}</strong>
                                <span className="label-as-date">{asDate(as).slice(0, 10) || '-'}</span>
                                <em>{isAsOpen ? '접기' : '자세히'}</em>
                              </button>
                              {isAsOpen ? (
                                <div className="label-as-detail">
                                  <div className="label-as-meta-grid">
                                    <div>
                                      <span>접수일</span>
                                      <strong>{formatDate(as.inboundAt ?? as.createdAt ?? '') || '-'}</strong>
                                    </div>
                                    <div>
                                      <span>처리상태</span>
                                      <strong>{as.status === 'RECEIVED' ? '진행중' : '완료'}</strong>
                                    </div>
                                    <div>
                                      <span>담당자</span>
                                      <strong>{as.handledByName || '-'}</strong>
                                    </div>
                                    <div>
                                      <span>완료일</span>
                                      <strong>{as.resolvedAt ? formatDate(as.resolvedAt) : '-'}</strong>
                                    </div>
                                    <div>
                                      <span>서비스 유형</span>
                                      <strong>
                                        {as.serviceType ? AS_SERVICE_TYPE_LABEL[as.serviceType] : '-'}
                                      </strong>
                                    </div>
                                    <div>
                                      <span>방문일</span>
                                      <strong>{as.visitDate ? formatDate(as.visitDate) : '-'}</strong>
                                    </div>
                                  </div>
                                  <div className="label-as-text-block">
                                    <span>증상</span>
                                    <p>{as.issueSummary || '-'}</p>
                                  </div>
                                  <div className="label-as-text-block">
                                    <span>작업보고</span>
                                    <p>{as.workReport || '-'}</p>
                                  </div>
                                  <div className="label-as-text-block">
                                    <span>사진</span>
                                    {attachmentLoadingIds.has(as.id) ? (
                                      <p>사진을 불러오는 중입니다.</p>
                                    ) : attachmentErrors[as.id] ? (
                                      <p>오류: {attachmentErrors[as.id]}</p>
                                    ) : imageAttachments.length > 0 ? (
                                      <div className="label-as-photo-grid">
                                        {imageAttachments.map(attachment => (
                                          <a
                                            href={attachmentUrls[attachment.id]}
                                            key={attachment.id}
                                            rel="noreferrer"
                                            target="_blank"
                                            title={attachment.originalFileName}>
                                            {attachmentUrls[attachment.id] ? (
                                              <img
                                                alt={attachment.originalFileName}
                                                src={attachmentUrls[attachment.id]}
                                              />
                                            ) : (
                                              <span>{attachment.originalFileName}</span>
                                            )}
                                          </a>
                                        ))}
                                      </div>
                                    ) : (
                                      <p>등록된 사진이 없습니다.</p>
                                    )}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="no-serial-hint">이 장비에 기술지원 이력이 없습니다.</div>
                    )}
                  </div>
                  <div className="sn-history-block">
                    <div className="group-label-issue-head">
                      <span className="part-serials-section-title">
                        이슈 <b>{labelIssueList.length}</b>건
                      </span>
                      <button
                        type="button"
                        className="group-label-spec-pick"
                        onClick={() => onCreateIssue(label.productId)}>
                        + 이슈 등록
                      </button>
                    </div>
                    {issueLoading ? (
                      <div className="group-detail-loading">이슈 불러오는 중...</div>
                    ) : issueError ? (
                      <div className="group-detail-error" style={{ margin: '0.4rem 0' }}>
                        오류: {issueError}
                      </div>
                    ) : labelIssueSorted.length > 0 ? (
                      <div className="label-issue-list">
                        {labelIssueSorted.map(issue => (
                          <IssueListRow
                            key={`issue-${issue.id}`}
                            issue={issue}
                            isSelected={openIssueIds.has(issue.id)}
                            onClick={() => onOpenIssue(issue)}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="no-serial-hint">이 장비에 등록된 이슈가 없습니다.</div>
                    )}
                  </div>
                </div>
              ) : null}
              {/* QC문서 txt 드롭존 — QC 스크립트 출력 txt 를 이 서버 1대에 반영. */}
              {onNotify && !isEditingCode && (
                <div
                  className={`group-label-spec-drop${isDragOver ? ' is-dragover' : ''}${isApplyingSpec ? ' is-applying' : ''}${hasQcDoc && !isApplyingSpec ? ' is-uploaded' : ''}`}
                  onDragOver={e => {
                    e.preventDefault();
                    if (!isApplyingSpec) setDragOverId(label.productId);
                  }}
                  onDragLeave={e => {
                    e.preventDefault();
                    setDragOverId(prev => (prev === label.productId ? null : prev));
                  }}
                  onDrop={isApplyingSpec ? undefined : onSpecDrop(label)}>
                  <span className="group-label-spec-drop-text">
                    {isApplyingSpec
                      ? '반영 중…'
                      : isDragOver
                        ? '여기에 QC문서 놓기'
                        : hasQcDoc
                          ? '✅ QC문서 업로드 완료 (다시 끌어다 놓으면 교체)'
                          : 'QC문서 끌어다 놓기'}
                  </span>
                  <button
                    type="button"
                    className="group-label-spec-pick"
                    disabled={isApplyingSpec}
                    onClick={() => fileInputRefs.current[label.productId]?.click()}
                    title={hasQcDoc ? 'QC문서 교체' : 'QC문서 파일 선택'}>
                    {hasQcDoc ? '📄 교체' : '📄 QC문서'}
                  </button>
                  <input
                    ref={el => {
                      fileInputRefs.current[label.productId] = el;
                    }}
                    type="file"
                    accept=".txt,text/plain"
                    style={{ display: 'none' }}
                    onChange={onSpecFileChange(label)}
                  />
                </div>
              )}
              {isOpen && (
                <div className="group-label-body">
                  {!(label.productId in systemDetails) && !systemDetailErrors[label.productId] && (
                    <div className="group-detail-loading">불러오는 중...</div>
                  )}
                  {systemDetailErrors[label.productId] && (
                    <div className="group-detail-error" style={{ margin: '0.4rem 0' }}>
                      오류: {systemDetailErrors[label.productId]}
                    </div>
                  )}
                  {sd && (
                    <div className="system-spec-detail">
                      <div className="system-spec-summary">
                        <div>
                          <span>SN</span>
                          <strong>{sd.productCode || label.productCode || '-'}</strong>
                        </div>
                        <div>
                          <span>시스템 시리얼</span>
                          <strong>{sd.systemSerialNo || '미등록'}</strong>
                        </div>
                        {sd.status ? (
                          <div>
                            <span>단계</span>
                            <strong>
                              <StatusPill value={sd.status} />
                            </strong>
                          </div>
                        ) : null}
                      </div>
                      <CollectedSpecView
                        collectedSpec={sd.collectedSpec}
                        collectedSpecAt={sd.collectedSpecAt}
                        collectedSpecRaw={sd.collectedSpecRaw}
                        sourceFileName={sd.sourceFileName}
                        onNotify={onNotify}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
