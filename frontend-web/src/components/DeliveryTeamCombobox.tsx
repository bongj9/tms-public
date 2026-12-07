import { useEffect, useRef, useState } from 'react';

import { patchGroupAdditionalAssignees, patchGroupDeliveredBy, patchGroupShipDelivered } from '../api';
import type { AppUserDto, UserRef } from '../types/inventory';
import { canAssignDeliveryTeam } from '../utils/permissions';

/**
 * 납품 담당자(주 1명 + 추가 다수) 통합 지정 콤보박스 — 그룹(묶음) 단위.
 *
 * GroupDetailModal 의 납품 담당자 편집 UX(startEditDeliveryTeam/deliveryTeamDraftIds/
 * saveDeliveryTeam)를 공용 컴포넌트로 추출한 것. 납품이력 상세와 "내 업무" 배정대기가
 * 동일한 표시·편집·저장 동작을 공유한다.
 *
 * 표시:
 *  - 지정됨  → 주 담당자 + 추가 담당자 이름 전체를 쉼표로(예 "홍길동, 김철수"). 권한자만 [수정].
 *  - 미지정 → 권한자만 [지정] 버튼. 비권한자는 "-".
 *
 * 편집:
 *  - 한 콤보박스에서 여러 명 중복 선택(드래프트 배열). 맨 앞이 주 담당자.
 *  - 저장: 명단 첫 번째를 주 담당자로 patchGroupDeliveredBy(배정대기↔납품중 전이 트리거),
 *    나머지를 patchGroupAdditionalAssignees 로. 빈 명단이면 주 해제(null) + 추가 비움([]).
 *
 * 권한: canAssignDeliveryTeam(부장·상무·소장·실장 또는 ADMIN) 만 지정/변경. 비권한자 읽기전용.
 */
export function DeliveryTeamCombobox({
  apiBaseUrl,
  groupKey,
  deliveredById,
  deliveredByName,
  deliveredByShipping,
  additionalAssignees,
  engineerUsers,
  currentUser,
  onChanged,
  onNotify,
  scheduledDate,
  className,
}: {
  apiBaseUrl: string;
  /** 그룹 키 — 묶음 전체 지정용. customerId 가 없으면(레거시) 편집 불가. */
  groupKey: {
    customerId: number | null;
    shipDate: string | null;
    productName: string;
    siteId: number | null;
    // 지정 시 이 예정일 SN 들만 대상(캘린더 분할분 스코프). 미지정=그룹 전체(기존 동작).
    deliveryScheduledDate?: string | null;
  };
  /** 현재 주 담당자 userId / 이름. 미지정이면 null. */
  deliveredById: number | null;
  deliveredByName: string | null;
  /** 배송 처리(업체 직접 발송)된 건 — true 면 담당자 자리에 "탁송 완료" 표기(담당자 없음). */
  deliveredByShipping?: boolean;
  /** 현재 추가 담당자 명단. 없으면 빈 배열. */
  additionalAssignees: UserRef[];
  /** 선택 후보: ENGINEER 활성 사용자 목록(id 보유). */
  engineerUsers: AppUserDto[];
  /** 로그인 사용자 — canAssignDeliveryTeam 게이팅용. */
  currentUser: AppUserDto | null;
  /** 저장 성공 후 호출. 부모가 목록/상세를 갱신한다. */
  onChanged: () => void;
  onNotify: (message: string, tone: 'success' | 'error') => void;
  /**
   * 읽기전용 표시에서 이름 옆에 함께 보여줄 납품 예정일(ISO date/datetime). 선택. 비면 미표시.
   * (납품이력 상세는 표시, "내 업무" 배정대기는 미전달.)
   */
  scheduledDate?: string | null;
  className?: string;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftIds, setDraftIds] = useState<number[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [comboOpen, setComboOpen] = useState(false);
  const comboRef = useRef<HTMLDivElement | null>(null);

  const userCanAssign = canAssignDeliveryTeam(currentUser);
  const deliveredByOptions = engineerUsers.filter(u => u.id != null);

  /** ISO datetime/date 문자열을 'YYYY-MM-DD' 로 정규화. 비면 null. */
  const dateOnly = scheduledDate
    ? scheduledDate.length >= 10
      ? scheduledDate.slice(0, 10)
      : scheduledDate
    : null;

  // 바깥 클릭 시 콤보 닫기(DeliveredByCombobox 와 동일 패턴).
  useEffect(() => {
    if (!comboOpen) return;
    function onDown(event: globalThis.MouseEvent) {
      if (comboRef.current && !comboRef.current.contains(event.target as Node)) {
        setComboOpen(false);
      }
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [comboOpen]);

  /** 편집 진입 — 주 담당자 + 추가 담당자를 한 명단으로 합쳐 드래프트에 복사(주가 맨 앞). */
  function startEdit() {
    const ids: number[] = [];
    if (deliveredById != null) ids.push(deliveredById);
    for (const a of additionalAssignees) {
      if (!ids.includes(a.id)) ids.push(a.id);
    }
    setDraftIds(ids);
    setComboOpen(false);
    setIsEditing(true);
  }

  /**
   * 저장 — 선택 명단을 주 담당자 1명(첫 번째) + 추가 담당자(나머지)로 분리해 저장.
   * 호출 순서: patchGroupDeliveredBy(주, 납품중 전환 트리거) → patchGroupAdditionalAssignees(나머지).
   */
  async function save() {
    if (groupKey.customerId == null) return;
    const draft = draftIds;
    const primaryId = draft.length > 0 ? draft[0] : null;
    const additionalIds = draft.filter(id => id !== primaryId);

    setIsSaving(true);
    try {
      // 1) 주 담당자 먼저 지정/해제 — 배정대기↔납품중 전이를 그룹 전체에 일괄 적용.
      await patchGroupDeliveredBy(apiBaseUrl, {
        customerId: groupKey.customerId,
        shipDate: groupKey.shipDate ?? '',
        productName: groupKey.productName,
        siteId: groupKey.siteId ?? null,
        deliveredByUserId: primaryId,
        deliveryScheduledDate: groupKey.deliveryScheduledDate ?? undefined,
      });
      // 2) 추가 담당자 명단 교체(주 제외 나머지). 빈 배열이면 추가 담당자 전체 해제.
      await patchGroupAdditionalAssignees(apiBaseUrl, {
        customerId: groupKey.customerId,
        shipDate: groupKey.shipDate ?? '',
        productName: groupKey.productName,
        siteId: groupKey.siteId ?? null,
        assigneeUserIds: additionalIds,
      });
      setIsEditing(false);
      onChanged();
      onNotify(
        primaryId == null
          ? '납품 담당자를 모두 해제했습니다.'
          : `납품 담당자를 저장했습니다. (${draft.length}명)`,
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `납품 담당자 저장 실패: ${err.message}`
          : '납품 담당자 저장 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  }

  /**
   * 위탁 배송(탁송) — 기술지원 방문 없이 업체 직접 발송으로 그룹 전체를 바로 납품완료 전이.
   * patchGroupShipDelivered(deliveredByShipping=true). 배정 대기에서 담당자 지정 대신 선택.
   */
  async function handleShip() {
    if (groupKey.customerId == null) return;
    if (!window.confirm('이 건을 배송 납품으로 바로 납품완료 처리할까요? 기술지원 담당자 지정 없이 발송 처리됩니다.')) {
      return;
    }
    setIsSaving(true);
    try {
      await patchGroupShipDelivered(apiBaseUrl, {
        customerId: groupKey.customerId,
        shipDate: groupKey.shipDate ?? '',
        productName: groupKey.productName,
        siteId: groupKey.siteId ?? null,
        deliveryScheduledDate: groupKey.deliveryScheduledDate ?? undefined,
      });
      onChanged();
      onNotify('배송 납품으로 납품완료 처리했습니다.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? `배송 납품 처리 실패: ${err.message}` : '배송 납품 처리 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  }

  const isUnassigned = deliveredById == null && additionalAssignees.length === 0;
  const wrapClassName = `assignee-inline${className ? ` ${className}` : ''}`;

  if (isEditing) {
    return (
      <div className={wrapClassName}>
        <div className="assignee-editor">
          {/* 다중 선택 콤보박스 — 한 콤보에서 여러 명을 중복 선택(체크). */}
          <div className="assignee-combo" ref={comboRef}>
            <button
              type="button"
              className={`assignee-combo-trigger${comboOpen ? ' is-open' : ''}`}
              disabled={isSaving}
              onClick={() => setComboOpen(o => !o)}>
              <span className="assignee-combo-value">
                {draftIds.length === 0
                  ? '담당자 선택 (여러 명 가능)'
                  : `${draftIds.length}명 선택됨`}
              </span>
              <span className="assignee-combo-caret" aria-hidden="true">▾</span>
            </button>
            {comboOpen ? (
              <div className="assignee-combo-list" role="listbox">
                {deliveredByOptions.length === 0 ? (
                  <span className="assignee-combo-empty">기술지원팀 사용자가 없습니다.</span>
                ) : (
                  deliveredByOptions.map(u => {
                    const id = u.id as number;
                    const checked = draftIds.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`assignee-combo-option${checked ? ' is-checked' : ''}`}
                        onClick={() =>
                          setDraftIds(prev =>
                            prev.includes(id)
                              ? prev.filter(x => x !== id)
                              : [...prev, id],
                          )
                        }>
                        <span className="assignee-combo-check" aria-hidden="true">
                          {checked ? '✓' : ''}
                        </span>
                        <span className="assignee-combo-optname">
                          {u.userName}
                          {u.initialCode ? <em> · {u.initialCode}</em> : null}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>

          {/* 선택된 담당자 — 맨 앞(주)부터. ‘주로’ 로 주 담당 변경, × 로 제거. */}
          {draftIds.length > 0 ? (
            <div className="assignee-selected">
              {draftIds.map((id, idx) => {
                const user = engineerUsers.find(u => u.id === id);
                const fallback =
                  additionalAssignees.find(a => a.id === id)?.name ??
                  (deliveredById === id ? deliveredByName : null);
                const name = user?.userName ?? fallback ?? `#${id}`;
                const isPrimary = idx === 0;
                return (
                  <span className={`assignee-tag${isPrimary ? ' is-primary' : ''}`} key={id}>
                    {isPrimary ? (
                      <b className="assignee-tag-primary-mark">주</b>
                    ) : (
                      <button
                        type="button"
                        className="assignee-tag-primary-set"
                        title="주 담당으로 지정"
                        disabled={isSaving}
                        onClick={() =>
                          setDraftIds(prev => [id, ...prev.filter(x => x !== id)])
                        }>
                        주로
                      </button>
                    )}
                    <span className="assignee-tag-name">{name}</span>
                    <button
                      type="button"
                      className="assignee-tag-remove"
                      aria-label={`${name} 제거`}
                      disabled={isSaving}
                      onClick={() => setDraftIds(prev => prev.filter(x => x !== id))}>
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          ) : null}

          <div className="assignee-editor-actions">
            <button
              type="button"
              className="primary-button is-small"
              onClick={save}
              disabled={isSaving}>
              {isSaving ? '저장 중…' : '저장'}
            </button>
            <button
              type="button"
              className="ghost-button is-small"
              onClick={() => setIsEditing(false)}
              disabled={isSaving}>
              취소
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isUnassigned) {
    return (
      <div className={wrapClassName}>
        <div className="inline-assign-row">
          {deliveredByShipping ? (
            <strong className="inline-assign-ship">배송 납품</strong>
          ) : userCanAssign ? (
            <>
              <button type="button" className="ghost-button is-small" onClick={startEdit} disabled={isSaving}>
                기술지원 지정
              </button>
              <button type="button" className="ghost-button is-small inline-assign-ship-btn" onClick={handleShip} disabled={isSaving}>
                {isSaving ? '처리 중…' : '배송 납품'}
              </button>
            </>
          ) : (
            <strong>-</strong>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={wrapClassName}>
      <div className="inline-assign-row inline-assign-row--names">
        <strong>
          {/* 배송 처리 건은 담당자 없이 "배송 납품". 아니면 주+추가 담당자 이름을 쉼표로. */}
          {deliveredByShipping
            ? '배송 납품'
            : [deliveredByName ?? null, ...additionalAssignees.map(a => a.name)]
                .filter((n): n is string => !!n)
                .join(', ') || '-'}
        </strong>
        {dateOnly && <span className="inline-assign-date">{dateOnly}</span>}
        {userCanAssign && (
          <button type="button" className="ghost-button is-small" onClick={startEdit}>
            수정
          </button>
        )}
      </div>
    </div>
  );
}
