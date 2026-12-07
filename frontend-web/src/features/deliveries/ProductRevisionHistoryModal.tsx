import { useCallback, useEffect, useMemo, useState } from 'react';

import { createProductRevision, fetchProductRevisions } from '../../api';
import type {
  InventoryBundle,
  ProductDto,
  ProductStatus,
} from '../../types/inventory';
import type { NotifyHandler, RefreshOptions } from '../../types/uiTypes';
import { createProductNotes, extractUserMemo } from '../../utils/productNotes';

export function ProductRevisionHistoryModal({
  apiBaseUrl,
  bundle,
  documentNo,
  onClose,
  onNotify,
  onRefresh,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  documentNo: string;
  onClose: () => void;
  onNotify: NotifyHandler;
  onRefresh: (options?: RefreshOptions) => Promise<InventoryBundle>;
}) {
  const [revisions, setRevisions] = useState<ProductDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [isCreatingRevision, setIsCreatingRevision] = useState(false);
  const [isSubmittingRevision, setIsSubmittingRevision] = useState(false);
  const [revisionDraft, setRevisionDraft] = useState<{
    productName: string;
    productQty: string;
    shipDate: string;
    status: ProductStatus;
    notes: string;
    salesOwnerUserId: number | null;
    qcUserId: number | null;
    assembleUserId: number | null;
    isEndUserSameAsContract: boolean;
    endUserCustomerId: number | null;
    endUserCustomerName: string;
    changeReason: string;
  } | null>(null);

  const loadRevisions = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await fetchProductRevisions(apiBaseUrl, documentNo);
      setRevisions(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '이력 조회 실패';
      onNotify(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, documentNo, onNotify]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetchProductRevisions(apiBaseUrl, documentNo)
      .then(list => {
        if (cancelled) return;
        setRevisions(list);
      })
      .catch(err => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '이력 조회 실패';
        onNotify(msg, 'error');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, documentNo, onNotify]);

  const sortedRevisions = useMemo(
    () => [...revisions].sort((a, b) => (b.revisionId ?? 0) - (a.revisionId ?? 0)),
    [revisions],
  );
  const maxRevision = useMemo(
    () => sortedRevisions.reduce((max, r) => Math.max(max, r.revisionId ?? 0), 0),
    [sortedRevisions],
  );
  const latestRevision = sortedRevisions.find(r => r.isLatest === 'Y') ?? sortedRevisions[0] ?? null;

  const salesOwnerOptions = useMemo(
    () => bundle.users.filter(u => u.role === 'SALES' && u.status !== 'INACTIVE'),
    [bundle.users],
  );
  const qcUserOptions = useMemo(
    () => bundle.users.filter(u => u.role === 'PRODUCTION' && u.status !== 'INACTIVE'),
    [bundle.users],
  );
  const assembleUserOptions = useMemo(
    () =>
      bundle.users.filter(
        u => u.role === 'PRODUCTION' && u.status !== 'INACTIVE',
      ),
    [bundle.users],
  );

  const startNewRevision = () => {
    if (!latestRevision) {
      onNotify('기반이 될 최신 리비전이 없어 개정을 시작할 수 없습니다.', 'error');
      return;
    }
    const latestCustomerId = latestRevision.customerId ?? null;
    const latestEndUserId = latestRevision.endUserCustomerId ?? null;
    const hasSeparateEndUser =
      latestEndUserId != null && latestEndUserId !== latestCustomerId;
    setRevisionDraft({
      productName: latestRevision.productName ?? '',
      productQty: String(latestRevision.productQty ?? 1),
      shipDate: latestRevision.shipDate ?? '',
      status: (latestRevision.status ?? 'PENDING') as ProductStatus,
      notes: extractUserMemo(latestRevision.notes),
      salesOwnerUserId: latestRevision.salesOwnerUserId ?? null,
      qcUserId: latestRevision.qcUserId ?? null,
      assembleUserId: latestRevision.assembleUserId ?? null,
      isEndUserSameAsContract: !hasSeparateEndUser,
      endUserCustomerId: hasSeparateEndUser ? latestEndUserId : null,
      endUserCustomerName: hasSeparateEndUser ? (latestRevision.endUserCustomerName ?? '') : '',
      changeReason: '',
    });
    setIsCreatingRevision(true);
  };

  const cancelNewRevision = () => {
    setIsCreatingRevision(false);
    setRevisionDraft(null);
  };

  const handleSubmitRevision = async () => {
    if (!revisionDraft) return;
    const reason = revisionDraft.changeReason.trim();
    if (!reason) {
      onNotify('변경 사유는 필수입니다.', 'error');
      return;
    }
    if (reason.length > 500) {
      onNotify('변경 사유는 최대 500자까지 입력할 수 있습니다.', 'error');
      return;
    }
    const qty = Number(revisionDraft.productQty);
    if (!Number.isFinite(qty) || qty < 1) {
      onNotify('수량은 1 이상의 숫자여야 합니다.', 'error');
      return;
    }
    if (!revisionDraft.isEndUserSameAsContract && !revisionDraft.endUserCustomerId) {
      onNotify('최종 설치처를 등록된 고객사 중에서 선택하거나, 매출처와 동일 체크박스를 다시 선택하세요.', 'error');
      return;
    }

    setIsSubmittingRevision(true);
    try {
      await createProductRevision(apiBaseUrl, documentNo, {
        productName: revisionDraft.productName.trim() || null,
        shipDate: revisionDraft.shipDate || null,
        productQty: qty,
        notes: createProductNotes(revisionDraft.notes),
        status: revisionDraft.status,
        salesOwnerUserId: revisionDraft.salesOwnerUserId,
        qcUserId: revisionDraft.qcUserId,
        assembleUserId: revisionDraft.assembleUserId,
        endUserCustomerId: revisionDraft.isEndUserSameAsContract
          ? null
          : revisionDraft.endUserCustomerId,
        parts: null,
        changeReason: reason,
      });
      onNotify(`새 개정 생성 완료 · ${documentNo}`, 'success');
      setIsCreatingRevision(false);
      setRevisionDraft(null);
      setExpandedId(null);
      await loadRevisions();
      await onRefresh({ silent: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '개정 생성 실패';
      onNotify(msg, 'error');
    } finally {
      setIsSubmittingRevision(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card" style={{ width: 'min(720px, 100%)' }}>
        <header className="modal-header">
          <h3>개정 이력 — {documentNo}</h3>
          <div style={{ display: 'flex', gap: '6px' }}>
            {!isCreatingRevision && latestRevision && (
              <button
                type="button"
                className="primary-button"
                onClick={startNewRevision}
                style={{ padding: '4px 10px', fontSize: '0.82rem' }}>
                + 새 개정
              </button>
            )}
            <button type="button" className="ghost-button" onClick={onClose}>✕</button>
          </div>
        </header>
        <div className="modal-body">
          {isCreatingRevision && revisionDraft && (
            <div style={{
              border: '1px solid var(--v2-line-2)',
              borderRadius: '12px',
              background: 'var(--v2-canvas)',
              padding: '14px',
              marginBottom: '14px',
              display: 'grid',
              gap: '10px',
            }}>
              <div style={{ fontWeight: 700, color: 'var(--v2-ink)' }}>
                새 개정 (Rev {maxRevision + 1}){' '}
                <span style={{ color: 'var(--v2-ink-3)', fontWeight: 600, fontSize: '0.8rem' }}>
                  · 현재 최신(Rev {maxRevision}) 기준으로 prefill됨
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                <label className="reg-info-field">
                  <span>제품명</span>
                  <input
                    value={revisionDraft.productName}
                    onChange={e => setRevisionDraft(d => d ? { ...d, productName: e.target.value } : d)}
                  />
                </label>
                <label className="reg-info-field">
                  <span>수량</span>
                  <input
                    type="number"
                    min="1"
                    value={revisionDraft.productQty}
                    onChange={e => setRevisionDraft(d => d ? { ...d, productQty: e.target.value } : d)}
                  />
                </label>
                <label className="reg-info-field">
                  <span>생산일</span>
                  <input
                    type="date" max="9999-12-31"
                    value={revisionDraft.shipDate}
                    onChange={e => setRevisionDraft(d => d ? { ...d, shipDate: e.target.value } : d)}
                  />
                </label>
                <label className="reg-info-field">
                  <span>상태</span>
                  <select
                    value={revisionDraft.status}
                    onChange={e => setRevisionDraft(d => d ? { ...d, status: e.target.value as ProductStatus } : d)}>
                    <option value="PENDING">QC대기</option>
                    <option value="COMPLETED">QC완료</option>
                    <option value="DELIVERY_PENDING">배정 대기</option>
                    <option value="IN_DELIVERY">납품중</option>
                    <option value="DELIVERED">납품완료</option>
                    <option value="FAILED">불량</option>
                  </select>
                </label>
                <label className="reg-info-field">
                  <span>영업담당</span>
                  <select
                    value={revisionDraft.salesOwnerUserId ?? ''}
                    onChange={e => setRevisionDraft(d => d ? { ...d, salesOwnerUserId: e.target.value ? Number(e.target.value) : null } : d)}>
                    <option value="">미지정</option>
                    {salesOwnerOptions.map(u => (
                      <option key={u.id} value={u.id ?? ''}>{u.userName}</option>
                    ))}
                  </select>
                </label>
                <label className="reg-info-field">
                  <span>QC 담당</span>
                  <select
                    value={revisionDraft.qcUserId ?? ''}
                    onChange={e => setRevisionDraft(d => d ? { ...d, qcUserId: e.target.value ? Number(e.target.value) : null } : d)}>
                    <option value="">미지정</option>
                    {qcUserOptions.map(u => (
                      <option key={u.id} value={u.id ?? ''}>{u.userName}</option>
                    ))}
                  </select>
                </label>
                <label className="reg-info-field">
                  <span>조립자</span>
                  <select
                    value={revisionDraft.assembleUserId ?? ''}
                    onChange={e => setRevisionDraft(d => d ? { ...d, assembleUserId: e.target.value ? Number(e.target.value) : null } : d)}>
                    <option value="">미지정</option>
                    {assembleUserOptions.map(u => (
                      <option key={u.id} value={u.id ?? ''}>{u.userName}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="reg-info-field">
                <span>엔드 유저</span>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <input
                    list="end-user-customer-options-revision"
                    placeholder={revisionDraft.isEndUserSameAsContract ? '매출처와 동일' : '엔드 유저'}
                    value={revisionDraft.endUserCustomerName}
                    disabled={revisionDraft.isEndUserSameAsContract}
                    onChange={e => {
                      const nextName = e.target.value;
                      const matched = bundle.customers.find(
                        c => c.customerName.trim().toLowerCase() === nextName.trim().toLowerCase(),
                      );
                      setRevisionDraft(d => d ? {
                        ...d,
                        endUserCustomerId: matched?.id ?? null,
                        endUserCustomerName: nextName,
                      } : d);
                    }}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.8rem',
                    color: 'var(--v2-ink-2)',
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}>
                    <input
                      type="checkbox"
                      checked={revisionDraft.isEndUserSameAsContract}
                      onChange={e => {
                        const checked = e.target.checked;
                        setRevisionDraft(d => d ? {
                          ...d,
                          isEndUserSameAsContract: checked,
                          endUserCustomerId: checked ? null : d.endUserCustomerId,
                          endUserCustomerName: checked ? '' : d.endUserCustomerName,
                        } : d);
                      }}
                    />
                    <span>매출처와 동일</span>
                  </label>
                  <datalist id="end-user-customer-options-revision">
                    {bundle.customers.map(c => (
                      <option key={`revision-enduser-${c.id}`} value={c.customerName} />
                    ))}
                  </datalist>
                </div>
              </label>
              <label className="reg-info-field">
                <span>메모</span>
                <textarea
                  rows={2}
                  value={revisionDraft.notes}
                  onChange={e => setRevisionDraft(d => d ? { ...d, notes: e.target.value } : d)}
                />
              </label>
              <label className="reg-info-field">
                <span>변경 사유 <em style={{ color: 'var(--v2-red)' }}>*필수</em> <small>(감사 기록용, 최대 500자)</small></span>
                <textarea
                  rows={2}
                  placeholder="예: 고객 요청으로 RAM 증설 (64GB×8 → 64GB×16)"
                  value={revisionDraft.changeReason}
                  onChange={e => setRevisionDraft(d => d ? { ...d, changeReason: e.target.value } : d)}
                />
              </label>
              <div style={{ fontSize: '0.75rem', color: 'var(--v2-ink-3)' }}>
                ※ 이 버전에서는 BOM(부품 구성) / 고객사 / 납품지역은 원본에서 그대로 승계됩니다.
                BOM 변경이 필요하면 별도 작업이 필요합니다.
              </div>
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="ghost-button"
                  disabled={isSubmittingRevision}
                  onClick={cancelNewRevision}>
                  취소
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={isSubmittingRevision || !revisionDraft.changeReason.trim()}
                  onClick={handleSubmitRevision}>
                  {isSubmittingRevision ? '생성 중…' : `Rev ${maxRevision + 1} 생성`}
                </button>
              </div>
            </div>
          )}
          {isLoading ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--v2-ink-3)' }}>
              이력 불러오는 중…
            </div>
          ) : sortedRevisions.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--v2-ink-3)' }}>
              개정 이력이 없습니다.
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
              {sortedRevisions.map(rev => {
                const rid = rev.revisionId ?? 0;
                const isLatest = rid === maxRevision;
                const isEarliest = rid === 1;
                const isExpanded = expandedId === rev.id;
                const partsCount = (rev.parts ?? []).filter(p => p.partName && (p.requiredQty ?? 0) > 0).length;

                return (
                  <li
                    key={rev.id}
                    style={{
                      border: '1px solid var(--v2-line)',
                      borderLeft: `3px solid ${isLatest ? 'var(--v2-orange)' : 'var(--v2-line-2)'}`,
                      borderRadius: '12px',
                      background: isLatest ? 'var(--v2-orange-soft)' : '#fff',
                      overflow: 'hidden',
                    }}>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : (rev.id ?? null))}
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        background: 'transparent',
                        border: 'none',
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'grid',
                        gridTemplateColumns: 'auto 1fr auto',
                        gap: '10px',
                        alignItems: 'center',
                      }}>
                      <div style={{
                        minWidth: '64px',
                        padding: '4px 9px',
                        borderRadius: '999px',
                        background: isLatest ? 'var(--v2-orange)' : 'var(--v2-canvas)',
                        color: isLatest ? '#fff' : 'var(--v2-ink-2)',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        textAlign: 'center',
                      }}>
                        Rev {rid}
                        {isLatest && ' · 현재'}
                        {isEarliest && !isLatest && ' · 최초'}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: 'var(--v2-ink)', fontSize: '0.88rem' }}>
                          {rev.productCode}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--v2-ink-3)', marginTop: '2px' }}>
                          {(rev.createdAt ?? '').slice(0, 10) || '-'}
                          {rev.cancelReason && ` · ⚠️ 취소됨`}
                        </div>
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--v2-ink-3)' }}>
                        {isExpanded ? '▲' : '▼'}
                      </div>
                    </button>

                    {isExpanded && (
                      <div style={{
                        padding: '12px 14px',
                        borderTop: '1px solid var(--v2-line)',
                        background: '#fff',
                        display: 'grid',
                        gap: '8px',
                        fontSize: '0.82rem',
                      }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px' }}>
                          <div><strong>제품명</strong> · {rev.productName}</div>
                          <div><strong>수량</strong> · {rev.productQty ?? '-'}</div>
                          <div><strong>고객사</strong> · {rev.customerName ?? '-'}</div>
                          <div><strong>납품지</strong> · {rev.siteName ?? '-'}</div>
                          <div><strong>생산일</strong> · {rev.shipDate ?? '-'}</div>
                          <div><strong>상태</strong> · {rev.status ?? '-'}</div>
                          <div><strong>영업담당</strong> · {rev.salesOwnerName ?? '-'}</div>
                          <div><strong>QC 담당</strong> · {rev.qcUserName ?? '-'}</div>
                          <div><strong>조립자</strong> · {rev.assembleUserName ?? '-'}</div>
                          <div><strong>BOM 파트</strong> · {partsCount}종</div>
                        </div>
                        {rev.systemSerialNo && (
                          <div><strong>시스템 S/N</strong> · {rev.systemSerialNo}</div>
                        )}
                        {rev.mainboardSerialNo && (
                          <div><strong>메인보드 S/N</strong> · {rev.mainboardSerialNo}</div>
                        )}
                        {rev.notes && (
                          <div style={{
                            padding: '8px',
                            background: 'var(--v2-canvas)',
                            borderRadius: '8px',
                            whiteSpace: 'pre-wrap',
                          }}>
                            <strong>메모</strong>
                            <div style={{ marginTop: '4px', color: 'var(--v2-ink-2)' }}>{rev.notes}</div>
                          </div>
                        )}
                        {rev.cancelReason && (
                          <div style={{
                            padding: '8px',
                            background: 'var(--v2-red-soft)',
                            borderRadius: '8px',
                            color: 'var(--v2-red)',
                          }}>
                            <strong>취소 사유</strong> · {rev.cancelReason}
                          </div>
                        )}
                        {partsCount > 0 && (
                          <details>
                            <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--v2-orange-deep)' }}>
                              BOM 상세 ({partsCount}종)
                            </summary>
                            <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
                              {(rev.parts ?? [])
                                .filter(p => p.partName && (p.requiredQty ?? 0) > 0)
                                .map((p, i) => (
                                  <li key={i} style={{ padding: '4px 0', color: 'var(--v2-ink-2)' }}>
                                    <span style={{ color: 'var(--v2-ink-3)', marginRight: '6px' }}>
                                      [{p.category ?? '-'}]
                                    </span>
                                    {p.partName} × {p.requiredQty}
                                  </li>
                                ))}
                            </ul>
                          </details>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <footer className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="ghost-button" onClick={onClose}>닫기</button>
        </footer>
      </div>
    </div>
  );
}
