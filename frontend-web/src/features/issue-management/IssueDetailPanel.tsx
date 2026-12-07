import { canEditCreatedBy } from '../../utils/permissions';
import { useEffect, useRef, useState } from 'react';

import {
  deleteIssueRequestAttachment,
  fetchIssueRequestAttachmentBlob,
  fetchIssueRequestAttachments,
  fetchIssueRequestModifications,
  updateIssueRequest,
  uploadIssueRequestAttachment,
} from '../../api';
import { ISSUE_STATUS_LABEL, IssueStatusPill } from '../../components/IssueStatusPill';
import { PhotoViewer } from '../../components/PhotoViewer';
import { ProductSearchBox, type SearchSelection } from '../../components/ProductSearchBox';
import { useFloatingDrag } from '../../hooks/useFloatingDrag';
import type {
  AppUserDto,
  IssueCategory,
  IssueRequestAttachmentDto,
  IssueRequestDto,
  IssueRequestModificationLogDto,
  IssueStatus,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';
import { ISSUE_CATEGORY_LABEL } from './issueListShared';
import DisabledHint from '../../components/DisabledHint';
import { ATTACHMENT_ACCEPT, ATTACHMENT_HINT, downloadBlobUrl, fileKind, isImageAttachment } from '../as-management/attachmentKind';
import { attachmentViewUrl } from '../as-management/AttachmentViewer';

function toDatetimeLocalInput(value?: string | null) {
  return value ? value.slice(0, 16) : '';
}

// 등록일 date 입력값 — issueDate(YYYY-MM-DD) 우선, 없으면 createdAt 의 날짜 부분.
function toIssueDateInput(issueDate?: string | null, createdAt?: string | null) {
  return (issueDate ?? createdAt)?.slice(0, 10) ?? '';
}

function currentDatetimeLocalInput() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export function IssueDetailPanel({
  apiBaseUrl,
  issue,
  onStatusChange,
  onDelete,
  onPatched,
  onNotify,
  users,
  currentUser = null,
  index = 0,
  zIndex = 70,
  onFocus,
  onClose,
  onOpenDelivery,
  floating = false,
}: {
  apiBaseUrl: string;
  issue: IssueRequestDto;
  onStatusChange: (issue: IssueRequestDto, status: IssueStatus) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onPatched: (updated: IssueRequestDto) => void;
  onNotify: NotifyHandler;
  users: AppUserDto[];
  // 작성자 편집 권한 판정용. 안 넘기면 편집 UI 를 감춘다(안전한 기본값).
  currentUser?: AppUserDto | null;
  index?: number;
  zIndex?: number;
  onFocus?: () => void;
  onClose?: () => void;
  // 이 이슈의 제품에 해당하는 납품 상세(GroupDetailModal)를 부모가 띄우도록 위임. 그룹키가 충분할 때만 버튼 노출.
  onOpenDelivery?: (issue: IssueRequestDto) => void;
  floating?: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  // 작성자 교체 — 귀속 정보라 본인 / ADMIN / 부장급 이상만(백엔드가 최종 판정). null 이면 변경 안 함.
  const canEditAuthor = canEditCreatedBy(currentUser, issue.createdByUserId);
  const [createdByUserId, setCreatedByUserId] = useState<number | null>(issue.createdByUserId ?? null);
  const [issueSummary, setIssueSummary] = useState(issue.issueSummary ?? '');
  const [status, setStatus] = useState<IssueStatus>(issue.status);
  const [category, setCategory] = useState<IssueCategory | ''>(issue.category ?? '');
  const [issueDate, setIssueDate] = useState(toIssueDateInput(issue.issueDate, issue.createdAt));
  const [resolvedAt, setResolvedAt] = useState(toDatetimeLocalInput(issue.resolvedAt));
  const [workReport, setWorkReport] = useState(issue.workReport ?? '');
  // 대상 제품 변경(수정 모드). null=변경 안 함.
  const [newProductId, setNewProductId] = useState<number | null>(null);
  const [newProductLabel, setNewProductLabel] = useState<string>('');
  const [freeProductInfo, setFreeProductInfo] = useState(issue.freeProductInfo ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [attachments, setAttachments] = useState<IssueRequestAttachmentDto[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<number, string>>({});
  const [isAttachmentLoading, setIsAttachmentLoading] = useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [selectedAttachment, setSelectedAttachment] = useState<IssueRequestAttachmentDto | null>(null);
  const previewUrlsRef = useRef<Record<number, string>>({});
  const [isModLogOpen, setIsModLogOpen] = useState(false);
  const [modLogs, setModLogs] = useState<IssueRequestModificationLogDto[]>([]);
  const [isModLogLoading, setIsModLogLoading] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setIssueSummary(issue.issueSummary ?? '');
    setStatus(issue.status);
    setCategory(issue.category ?? '');
    setIssueDate(toIssueDateInput(issue.issueDate, issue.createdAt));
    setResolvedAt(toDatetimeLocalInput(issue.resolvedAt));
    setWorkReport(issue.workReport ?? '');
    setNewProductId(null);
    setNewProductLabel('');
    setFreeProductInfo(issue.freeProductInfo ?? '');
  }, [
    issue.id,
    issue.issueSummary,
    issue.status,
    issue.category,
    issue.issueDate,
    issue.createdAt,
    issue.resolvedAt,
    issue.workReport,
    issue.freeProductInfo,
  ]);

  useEffect(() => {
    let isMounted = true;
    const objectUrls: string[] = [];

    const loadAttachments = async () => {
      setIsAttachmentLoading(true);
      try {
        const items = await fetchIssueRequestAttachments(apiBaseUrl, issue.id);
        if (!isMounted) return;
        setAttachments(items);

        const urlEntries = await Promise.all(
          items.map(async item => {
            const blob = await fetchIssueRequestAttachmentBlob(apiBaseUrl, item.id);
            const objectUrl = URL.createObjectURL(blob);
            objectUrls.push(objectUrl);
            return [item.id, objectUrl] as const;
          }),
        );

        if (isMounted) {
          const nextUrls = Object.fromEntries(urlEntries);
          previewUrlsRef.current = nextUrls;
          setPreviewUrls(nextUrls);
        } else {
          objectUrls.forEach(url => URL.revokeObjectURL(url));
        }
      } catch (e) {
        if (isMounted) onNotify(e instanceof Error ? e.message : '이슈 첨부 조회 실패', 'error');
      } finally {
        if (isMounted) setIsAttachmentLoading(false);
      }
    };

    setSelectedAttachment(null);
    setPreviewUrls(previous => {
      Object.values(previous).forEach(url => URL.revokeObjectURL(url));
      previewUrlsRef.current = {};
      return {};
    });
    void loadAttachments();

    return () => {
      isMounted = false;
      Object.values(previewUrlsRef.current).forEach(url => URL.revokeObjectURL(url));
      previewUrlsRef.current = {};
    };
  }, [apiBaseUrl, issue.id, onNotify]);

  const handleSave = async () => {
    if (!issueSummary.trim()) {
      onNotify('이슈사항을 입력해주세요.', 'info');
      return;
    }

    setIsSaving(true);
    try {
      // freeProductInfo 는 값이 바뀌었을 때만 전송(백엔드: null=변경 안 함).
      const trimmedFreeInfo = freeProductInfo.trim();
      const freeInfoChanged = trimmedFreeInfo !== (issue.freeProductInfo ?? '');
      // 단순화 폼: 제목(issueSummary)/상태/분류/이슈 내용(workReport)/대상 제품만 수정.
      // 담당자(처리/추가/영업/현장/고객사)는 편집 UI 제거 → 페이로드에서도 보내지 않음(유지).
      // 등록일 — 입력이 비었으면 변경 보내지 않음. 현재 effective 값과 다를 때만 전송.
      const currentIssueDate = toIssueDateInput(issue.issueDate, issue.createdAt);
      const issueDateChanged = issueDate !== '' && issueDate !== currentIssueDate;
      const updated = await updateIssueRequest(apiBaseUrl, issue.id, {
        issueSummary: issueSummary.trim(),
        status,
        // category: 백엔드는 null=변경 안 함이므로 값이 있을 때만 키 포함. '' = 미지정 유지(키 생략).
        ...(category ? { category } : {}),
        // 등록일 — 바뀐 경우만 전송(YYYY-MM-DD).
        ...(issueDateChanged ? { issueDate } : {}),
        // 새 제품을 골랐을 때만 productId 전송(생략=변경 안 함).
        ...(newProductId != null ? { productId: newProductId } : {}),
        ...(freeInfoChanged ? { freeProductInfo: trimmedFreeInfo } : {}),
        // DONE 으로 바꿀 때 명시 resolvedAt 전송, 아니면 백엔드가 자동 처리(null 화).
        ...(status === 'DONE' && resolvedAt ? { resolvedAt } : {}),
        // 작성자 — 실제로 바뀐 경우에만 전송(생략=변경 안 함).
        ...(createdByUserId != null && createdByUserId !== (issue.createdByUserId ?? null)
          ? { createdByUserId }
          : {}),
        // 이슈 내용 — workReport.
        workReport,
      });
      onPatched(updated);
      setIsEditing(false);
      onNotify('이슈 정보 저장 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '저장 실패', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const resetDraft = () => {
    setIssueSummary(issue.issueSummary ?? '');
    setStatus(issue.status);
    setCategory(issue.category ?? '');
    setIssueDate(toIssueDateInput(issue.issueDate, issue.createdAt));
    setResolvedAt(toDatetimeLocalInput(issue.resolvedAt));
    setWorkReport(issue.workReport ?? '');
    setNewProductId(null);
    setNewProductLabel('');
    setFreeProductInfo(issue.freeProductInfo ?? '');
  };

  const handleProductSelect = (selection: SearchSelection) => {
    if (selection.type === 'FREE' || selection.id == null) {
      setNewProductId(null);
      setNewProductLabel('');
      setFreeProductInfo(selection.label);
      return;
    }
    setNewProductId(selection.id);
    setNewProductLabel(selection.label);
  };

  const handleStatusDraftChange = (nextStatus: IssueStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'DONE' && !resolvedAt) {
      setResolvedAt(currentDatetimeLocalInput());
    }
    if (nextStatus !== 'DONE') {
      setResolvedAt('');
    }
  };

  // 납품 상세를 띄울 수 있는 조건 — customerId/shipDate/productName 충분(siteId 는 null 허용).
  const canOpenDelivery =
    issue.productId != null &&
    issue.customerId != null &&
    !!issue.shipDate &&
    !!issue.productName;

  const refreshAttachments = async () => {
    const items = await fetchIssueRequestAttachments(apiBaseUrl, issue.id);
    const urlEntries = await Promise.all(
      items.map(async item => {
        const blob = await fetchIssueRequestAttachmentBlob(apiBaseUrl, item.id);
        return [item.id, URL.createObjectURL(blob)] as const;
      }),
    );
    setPreviewUrls(previous => {
      Object.values(previous).forEach(url => URL.revokeObjectURL(url));
      const next = Object.fromEntries(urlEntries);
      previewUrlsRef.current = next;
      return next;
    });
    setAttachments(items);
  };

  const handleUploadAttachment = async (files: FileList | null) => {
    const fileList = Array.from(files ?? []);
    if (fileList.length === 0) return;

    setIsUploadingAttachment(true);
    try {
      for (const file of fileList) {
        await uploadIssueRequestAttachment(apiBaseUrl, issue.id, file);
      }
      await refreshAttachments();
      onNotify('이슈 첨부 업로드 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '이슈 첨부 업로드 실패', 'error');
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    try {
      await deleteIssueRequestAttachment(apiBaseUrl, attachmentId);
      await refreshAttachments();
      setSelectedAttachment(current => (current?.id === attachmentId ? null : current));
      onNotify('이슈 첨부 삭제 완료', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '이슈 첨부 삭제 실패', 'error');
    }
  };

  const handleOpenModLog = async () => {
    setIsModLogOpen(true);
    setIsModLogLoading(true);
    try {
      const items = await fetchIssueRequestModifications(apiBaseUrl, issue.id);
      setModLogs(items);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : '이슈 수정 이력 조회 실패', 'error');
    } finally {
      setIsModLogLoading(false);
    }
  };

  // 보기 모드 — TeraEnt 기술지원 상세(renderDetailView)와 같은 틀. 증상 크게, 핵심 정보 표, 작업 보고서 본문.
  const renderView = () => {
    const product = issue.productName
      ? `${issue.productName}${issue.systemSerialNo ? ` (${issue.systemSerialNo})` : ''}`
      : issue.freeProductInfo || '제품 미지정';
    const customer = issue.customerName
      ? `${issue.customerName}${issue.siteName ? ` · ${issue.siteName}${issue.siteRegion ? ` (${issue.siteRegion})` : ''}` : ''}`
      : null;
    const siteContact = issue.siteContactName
      ? `${issue.siteContactName}${issue.siteContactPosition ? ` (${issue.siteContactPosition})` : ''}${issue.siteContactPhone ? ` · ${issue.siteContactPhone}` : ''}`
      : null;
    const handlers = [issue.handledByName, ...issue.additionalHandlers.map(h => h.userName)].filter(Boolean).join(', ');
    const facts: [string, string | null | undefined][] = [
      ['대상 제품', product],
      ['고객', customer],
      ['현장 담당자', siteContact],
      ['담당자', handlers],
      ['영업담당', issue.salesUserName],
      ['작성자', issue.createdByName],
      ['해결일', issue.resolvedAt?.slice(0, 10)],
    ];
    return (
      <div className="eav">
        <div className="eav-meta">
          {issue.category ? (
            <span className="as-row-type-tag">{ISSUE_CATEGORY_LABEL[issue.category]}</span>
          ) : null}
          <span>등록일 <strong>{(issue.issueDate ?? issue.createdAt)?.slice(0, 10) || '-'}</strong></span>
        </div>
        <p className="eav-issue">{issue.issueSummary}</p>
        <dl className="eav-facts">
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <section className="eav-report">
          <h4>작업 보고서</h4>
          {issue.workReport ? <div className="eav-report-body">{issue.workReport}</div> : <p className="eav-empty">아직 적힌 작업 보고서가 없습니다.</p>}
        </section>
      </div>
    );
  };

  // 드래그 이동 가능한 플로팅 창 — 다른 패널과 동일하게 useFloatingDrag 훅 사용.
  const { cardRef, pos, startDrag } = useFloatingDrag({ index, defaultWidth: 1040, onFocus });

  const inner = (
    <div className="as-detail-panel">
      <div className="as-detail-header" onMouseDown={floating ? startDrag : undefined}>
        <div className="as-detail-header-main eav-head">
          <strong className="eav-head-no">이슈 #{issue.id}</strong>
          <span className="eav-head-title">{issue.issueSummary}</span>
        </div>
        <div className="as-detail-header-actions">
          <IssueStatusPill status={issue.status} />
          {floating && (
            <button className="as-detail-close" onClick={onClose} type="button" aria-label="닫기">✕</button>
          )}
        </div>
      </div>

      <div className="as-detail-body">
        {!isEditing ? renderView() : (
        <>
        <section className="as-report-block as-report-block--issue">
          <h4>이슈사항</h4>
          {/* 토스 톤: 분류를 먼저(저채도 작은 라벨) → 그다음 증상(제목, 진하게). */}
          {issue.category ? (
            <span className="issue-detail-category">{ISSUE_CATEGORY_LABEL[issue.category]}</span>
          ) : null}
          <input
            className="text-input as-detail-issue-input"
            value={issueSummary}
            onChange={e => setIssueSummary(e.target.value)}
            maxLength={500}
            placeholder="예: RAM 불량, 부팅 불가, NIC 인식 안 됨"
          />
        </section>

        <section className="as-report-block">
          <h4>대상 제품</h4>
          <div className="as-detail-product-edit">
            <div className="as-detail-product-current">
              <span>현재</span>
              <strong>
                {newProductId != null
                  ? newProductLabel
                  : (issue.productName ?? issue.freeProductInfo ?? '(제품 미지정)')}
              </strong>
              {newProductId != null && (
                <button
                  type="button"
                  className="ghost-button is-small"
                  onClick={() => {
                    setNewProductId(null);
                    setNewProductLabel('');
                  }}
                >
                  선택 취소
                </button>
              )}
            </div>
            <ProductSearchBox
              apiBaseUrl={apiBaseUrl}
              onSelect={handleProductSelect}
              placeholder="다른 제품으로 변경하려면 서버명/시리얼 검색 후 선택"
            />
            <label className="as-detail-inline-field as-detail-free-info-field">
              <span>제품 정보(자유 입력)</span>
              <input
                className="text-input as-detail-compact-control as-detail-compact-control--wide"
                value={freeProductInfo}
                onChange={e => setFreeProductInfo(e.target.value)}
                maxLength={255}
                placeholder="제품을 특정하지 못할 때의 자유 메모"
              />
            </label>
          </div>
        </section>
        <section className="as-report-block">
          <h4>이슈 정보</h4>
          <div className="as-report-info-table is-editing">
            <div>
              <span>등록일</span>
              <input
                className="text-input as-date-input as-detail-compact-control"
                type="date" max="9999-12-31"
                value={issueDate}
                onChange={e => setIssueDate(e.target.value)}
              />
            </div>
            <div className="as-people-cell">
              <span>작성자</span>
              {canEditAuthor ? (
                <select
                  className="text-input as-date-input as-detail-compact-control"
                  value={createdByUserId ?? ''}
                  onChange={e => setCreatedByUserId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">{issue.createdByName ? '기존 작성자 유지' : '작성자 지정 안 함'}</option>
                  {users
                    .filter(u => u.id != null && u.status === 'ACTIVE')
                    .map(u => (
                      <option key={u.id ?? u.loginId} value={u.id ?? ''}>
                        {u.userName}
                        {u.initialCode ? ` · ${u.initialCode}` : ''}
                      </option>
                    ))}
                </select>
              ) : (
                <DisabledHint reason={!canEditAuthor ? '작성자는 본인·부장급 이상·관리자만 변경할 수 있습니다.' : null}>
                  <strong>{issue.createdByName || '-'}</strong>
                </DisabledHint>
              )}
            </div>
            <div className="as-people-cell">
              <span>담당자</span>
              <strong>{issue.handledByName || '-'}</strong>
            </div>
            <div>
              <span>상태</span>
              <select
                className="text-input as-date-input as-detail-compact-control"
                value={status}
                onChange={e => handleStatusDraftChange(e.target.value as IssueStatus)}
              >
                <option value="OPEN">{ISSUE_STATUS_LABEL.OPEN}</option>
                <option value="DONE">{ISSUE_STATUS_LABEL.DONE}</option>
              </select>
            </div>
            <div>
              <span>분류</span>
              <select
                className="text-input as-date-input as-detail-compact-control"
                value={category}
                onChange={e => setCategory((e.target.value || '') as IssueCategory | '')}
              >
                <option value="">미지정</option>
                {(Object.keys(ISSUE_CATEGORY_LABEL) as IssueCategory[]).map(key => (
                  <option key={key} value={key}>{ISSUE_CATEGORY_LABEL[key]}</option>
                ))}
              </select>
            </div>
            <div>
              <span>조치완료일</span>
              <DisabledHint reason={status !== 'DONE' ? "조치완료일은 상태가 '완료'일 때만 입력할 수 있습니다 — 위의 상태를 먼저 완료로 바꾸세요." : null}>
                <input
                  className="text-input as-date-input as-detail-compact-control as-detail-compact-control--wide"
                  type="datetime-local" max="9999-12-31T23:59"
                  value={resolvedAt}
                  onChange={e => setResolvedAt(e.target.value)}
                  disabled={status !== 'DONE'}
                />
              </DisabledHint>
            </div>
          </div>
        </section>
        <section className="as-report-block as-report-block--report as-report-main">
          <h4>작업 보고서</h4>
          <div className="as-detail-memo-wrap">
            <textarea
              className="text-input as-memo-input"
              value={workReport}
              onChange={e => setWorkReport(e.target.value)}
              rows={10}
              placeholder="원인 분석, 교체 부품, 조치 결과 등"
            />
          </div>
        </section>
        </>
        )}
        <section className="as-report-block as-attachment-row">
          <h4>첨부 파일</h4>
          <div className="as-attachment-panel">
            <div className="as-attachment-toolbar">
              {isEditing && (
                <label className={`ghost-button is-small as-upload-button ${isUploadingAttachment ? 'is-disabled' : ''}`}>
                  {isUploadingAttachment ? '업로드중…' : '파일 추가'}
                  <input
                    type="file"
                    accept={ATTACHMENT_ACCEPT}
                    multiple
                    disabled={isUploadingAttachment}
                    onChange={e => {
                      void handleUploadAttachment(e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              )}
              {isEditing && <span className="as-attachment-hint">{ATTACHMENT_HINT}</span>}
            </div>
            {isAttachmentLoading ? (
              <p className="as-attachment-empty">첨부 파일을 불러오는 중입니다.</p>
            ) : attachments.length === 0 ? (
              <p className="as-attachment-empty">등록된 첨부 파일이 없습니다.</p>
            ) : (
              <div className="as-attachment-grid">
                {attachments.map(attachment => {
                  const kind = fileKind(attachment.originalFileName, attachment.contentType);
                  const url = previewUrls[attachment.id];
                  const openView = () => window.open(attachmentViewUrl('issue', attachment.id, attachment.originalFileName), '_blank');
                  return (
                  <div className="as-attachment-card" key={attachment.id}>
                    {kind.key === 'image' ? (
                      <button
                        className="as-attachment-thumb"
                        type="button"
                        onClick={() => setSelectedAttachment(attachment)}
                        title="사진 크게 보기"
                      >
                        {url ? (
                          <img src={url} alt={attachment.originalFileName} />
                        ) : (
                          <span>미리보기 없음</span>
                        )}
                      </button>
                    ) : (
                      <button
                        className="as-attachment-thumb as-attachment-file"
                        type="button"
                        title="새 탭에서 보기"
                        onClick={openView}
                      >
                        <span className={`eaf-icon is-${kind.key}`}>{kind.label}</span>
                        <span className="as-attachment-filename">{attachment.originalFileName}</span>
                      </button>
                    )}
                    <div className="as-attachment-meta">
                      {kind.key === 'image' ? <span className="as-attachment-name" title={attachment.originalFileName}>{attachment.originalFileName}</span> : <span className="as-attachment-spacer" />}
                      <button className="ghost-button is-small as-attachment-dl" type="button" title="새 탭에서 보기" onClick={openView}>
                        보기
                      </button>
                      {url && (
                        <button
                          className="ghost-button is-small as-attachment-dl"
                          type="button"
                          title="다운로드"
                          onClick={() => downloadBlobUrl(url, attachment.originalFileName)}
                        >
                          받기
                        </button>
                      )}
                      {isEditing && (
                        <button
                          className="ghost-button is-small as-attachment-delete"
                          type="button"
                          onClick={() => void handleDeleteAttachment(attachment.id)}
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="as-detail-actions">
        {isEditing ? (
          <>
            <button
              className="primary-button is-small"
              onClick={() => void handleSave()}
              disabled={isSaving}
            >
              {isSaving ? '저장중…' : '수정 저장'}
            </button>
            <button
              className="ghost-button is-small"
              onClick={() => {
                resetDraft();
                setIsEditing(false);
              }}
              disabled={isSaving}
            >
              취소
            </button>
          </>
        ) : (
          <button className="ghost-button is-small" onClick={() => setIsEditing(true)}>
            수정
          </button>
        )}
        {/* 상태 2단계 토글 — 활성(OPEN)↔해결(DONE) 한 버튼. */}
        {!isEditing && (
          issue.status === 'DONE' ? (
            <button className="ghost-button is-small" onClick={() => void onStatusChange(issue, 'OPEN')}>
              활성으로 되돌리기
            </button>
          ) : (
            <button className="primary-button is-small" onClick={() => void onStatusChange(issue, 'DONE')}>
              해결로 표시
            </button>
          )
        )}
        <button className="danger-button is-small" onClick={() => void onDelete(issue.id)}>
          삭제
        </button>
        {!isEditing && (
          <button className="ghost-button is-small" onClick={() => void handleOpenModLog()}>
            수정내역
          </button>
        )}
        {!isEditing && canOpenDelivery && onOpenDelivery && (
          <button
            type="button"
            className="ghost-button is-small as-open-delivery-button"
            onClick={() => {
              onOpenDelivery(issue);
              onClose?.();
            }}
            title="이 제품의 납품 상세로 갑니다"
          >
            납품 상세로 가기 →
          </button>
        )}
      </div>

      {selectedAttachment && previewUrls[selectedAttachment.id] ? (
        <PhotoViewer
          photos={attachments.filter(a => previewUrls[a.id] && isImageAttachment(a)).map(a => ({ id: a.id, name: a.originalFileName, url: previewUrls[a.id] }))}
          currentId={selectedAttachment.id}
          onChange={id => setSelectedAttachment(attachments.find(a => a.id === id) ?? null)}
          onClose={() => setSelectedAttachment(null)}
        />
      ) : null}

      {isModLogOpen && (
        <div className="as-image-modal-backdrop" onClick={() => setIsModLogOpen(false)}>
          <div className="as-image-modal-card as-modlog-modal-card" onClick={e => e.stopPropagation()}>
            <div className="as-image-modal-header">
              <strong>수정 이력</strong>
              <button className="ghost-button is-small" onClick={() => setIsModLogOpen(false)}>
                닫기
              </button>
            </div>
            <div className="as-modlog-body">
              {isModLogLoading ? (
                <p className="as-modlog-empty">불러오는 중입니다.</p>
              ) : modLogs.length === 0 ? (
                <p className="as-modlog-empty">수정 이력이 없습니다.</p>
              ) : (
                <ul className="as-modlog-list">
                  {modLogs.map(log => (
                    <li className="as-modlog-item" key={log.id}>
                      <div className="as-modlog-item-head">
                        <strong>{log.modifiedByUserName ?? '시스템/알수없음'}</strong>
                        <span>{log.createdAt.replace('T', ' ').slice(0, 16)}</span>
                      </div>
                      <ul className="as-modlog-changes">
                        {log.changeSummary.split('\n').map((line, idx) => (
                          <li key={idx}>{line}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (!floating) return inner;

  return (
    <div
      ref={cardRef}
      className="as-detail-floating eav-floating"
      role="dialog"
      style={pos ? { left: pos.x, top: pos.y, zIndex } : { zIndex, visibility: 'hidden' }}
      onMouseDown={() => onFocus?.()}>
      {inner}
    </div>
  );
}
