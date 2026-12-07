import { useEffect, useMemo, useRef, useState } from 'react';

import { patchGroupDeliveredBy, patchProductDeliveredBy } from '../api';
import type { AppUserDto } from '../types/inventory';
import { canAssignDeliveryTeam } from '../utils/permissions';

/**
 * 납품 담당자(건당 1명) 지정 콤보박스.
 *
 * 설계: 행/항목마다 현재 담당자를 표시하고, 클릭하면 ENGINEER(기술지원) 활성 사용자
 * 목록이 열린다. 로그인 사용자(currentUserId)가 목록 맨 위에 온다. 한 명 선택 시
 * PATCH /api/products/{productId}/delivered-by 를 호출하고, 성공하면 onChange 로
 * 갱신된 (deliveredById, deliveredByName) 을 부모에 알린다.
 *
 * 수정 권한: 부장·상무·소장·실장 또는 ADMIN(canAssignDeliveryTeam) 만 지정·변경·해제 가능.
 * (과거 "전면 개방" 상태였으나, 백엔드 가드 복원에 맞춰 직급 제한으로 되돌림.)
 * 권한 없으면 읽기전용 — 담당자 이름만 표시되고 드롭다운이 열리지 않는다.
 *
 * 표시:
 *  - 지정됨  → "이름 + ✓" (클릭하면 변경/해제 목록)
 *  - 미지정 → 희미한 "지정" affordance
 *
 * SiteCombobox 추출 패턴을 따른다(자체 fetch 없이 props 로 사용자 풀을 받음).
 */
export function DeliveredByCombobox({
  apiBaseUrl,
  productId,
  value,
  valueName,
  engineerUsers,
  currentUserId,
  groupKey,
  currentUser,
  onChange,
  onNotify,
  disabled,
  className,
}: {
  apiBaseUrl: string;
  productId: number;
  /** 현재 지정된 담당자 userId. 미지정이면 null. */
  value: number | null;
  /** 현재 지정된 담당자 이름. 미지정이면 null. */
  valueName: string | null;
  /** 선택 후보: ENGINEER 활성 사용자 목록. */
  engineerUsers: AppUserDto[];
  /** 로그인 사용자 id — 목록 맨 위로 끌어올린다. */
  currentUserId: number | null;
  /**
   * 묶음(그룹) 전체 지정 모드.
   * 전달되면 단일 productId 대신 그룹 키 전체를 PATCH /api/products/group/delivered-by 로 보내
   * 묶음에 속한 모든 SN 의 deliveredBy 를 일괄 지정/해제(배정대기↔납품중 전이)한다.
   * 미전달이면 기존 단일 패치(하위호환).
   */
  groupKey?: {
    customerId: number | null;
    shipDate: string | null;
    productName: string;
    siteId: number | null;
  };
  /** 로그인 사용자 — canAssignDeliveryTeam 게이팅용. 권한 없으면 읽기전용. */
  currentUser?: AppUserDto | null;
  /** PATCH 성공 후 호출. 부모가 행의 deliveredById/Name 을 갱신한다. */
  onChange: (deliveredById: number | null, deliveredByName: string | null) => void;
  onNotify?: (message: string, tone: 'success' | 'error') => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // 바깥 클릭 시 닫기.
  useEffect(() => {
    if (!open) return;
    function handleClickOutside(event: globalThis.MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  // currentUser 를 맨 위로 끌어올린 후보 목록(이미 같은 id 가 있으면 중복 제거).
  const orderedUsers = useMemo(() => {
    const list = [...engineerUsers];
    if (currentUserId != null) {
      const idx = list.findIndex(u => u.id === currentUserId);
      if (idx > 0) {
        const [me] = list.splice(idx, 1);
        list.unshift(me);
      }
    }
    return list;
  }, [engineerUsers, currentUserId]);

  async function applySelection(userId: number | null, userName: string | null) {
    if (saving) return;
    setSaving(true);
    try {
      let nextId: number | null;
      let nextName: string | null;
      if (groupKey) {
        // 묶음 전체 일괄 지정/해제. 응답은 갱신된 ProductDto 목록.
        const updatedList = await patchGroupDeliveredBy(apiBaseUrl, {
          customerId: groupKey.customerId,
          shipDate: groupKey.shipDate,
          productName: groupKey.productName,
          siteId: groupKey.siteId,
          deliveredByUserId: userId,
        });
        // 대표 행에서 deliveredBy 를 추출하되, 없으면 선택한 값을 그대로 사용.
        const rep = updatedList.find(p => p.deliveredById != null) ?? updatedList[0];
        nextId = rep?.deliveredById ?? userId;
        nextName = rep?.deliveredByName ?? userName;
      } else {
        const updated = await patchProductDeliveredBy(apiBaseUrl, productId, userId);
        nextId = updated.deliveredById ?? null;
        nextName = updated.deliveredByName ?? null;
      }
      onChange(nextId, nextName);
      setOpen(false);
      onNotify?.(
        userId == null ? '기술지원팀 지정을 해제했습니다.' : `기술지원팀을 ${userName} 으로 지정했습니다.`,
        'success',
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? `기술지원팀 지정 실패: ${err.message}` : '기술지원팀 지정 중 오류가 발생했습니다.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  const isAssigned = value != null;
  // 직급 게이팅 — 권한 없으면 읽기전용(드롭다운/지정 불가, 이름만 표시).
  const canAssign = canAssignDeliveryTeam(currentUser);
  const triggerDisabled = disabled || saving || !canAssign;

  // 권한 없는 사용자: 클릭 불가 읽기전용 표시(담당자 이름 또는 미지정 텍스트).
  if (!canAssign) {
    return (
      <div
        ref={wrapRef}
        className={`delivered-by-combobox is-readonly${className ? ` ${className}` : ''}`}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => event.stopPropagation()}>
        <span
          className={`delivered-by-trigger is-readonly${isAssigned ? ' is-assigned' : ''}`}
          title={isAssigned ? `기술지원팀: ${valueName}` : '기술지원팀 미지정'}>
          {isAssigned ? (
            <span className="delivered-by-name">{valueName}</span>
          ) : (
            <span className="delivered-by-placeholder">미지정</span>
          )}
        </span>
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      className={`delivered-by-combobox${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
      onClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}>
      <button
        type="button"
        className={`delivered-by-trigger${isAssigned ? ' is-assigned' : ''}`}
        disabled={triggerDisabled}
        onClick={() => setOpen(prev => !prev)}
        title={isAssigned ? `기술지원팀: ${valueName} (변경/해제)` : '기술지원팀 지정'}
        aria-label={isAssigned ? `기술지원팀 ${valueName}` : '기술지원팀 지정'}>
        {saving ? (
          <span className="delivered-by-name muted">저장 중…</span>
        ) : isAssigned ? (
          <>
            <span className="delivered-by-name">{valueName}</span>
            <span className="delivered-by-check" aria-hidden="true">✓</span>
          </>
        ) : (
          <span className="delivered-by-placeholder">기술지원팀 지정</span>
        )}
      </button>
      {open && !triggerDisabled ? (
        <div className="delivered-by-list" role="listbox">
          {orderedUsers.length === 0 ? (
            <span className="delivered-by-empty">기술지원팀 사용자가 없습니다.</span>
          ) : (
            orderedUsers.map(user => (
              <button
                key={user.id}
                type="button"
                className={`delivered-by-option${user.id === value ? ' is-current' : ''}`}
                onClick={() => {
                  if (user.id != null) applySelection(user.id, user.userName);
                }}>
                {user.userName}
                {user.id === currentUserId ? <span className="delivered-by-me"> (나)</span> : null}
                {user.id === value ? <span className="delivered-by-check" aria-hidden="true"> ✓</span> : null}
              </button>
            ))
          )}
          {isAssigned ? (
            <button
              type="button"
              className="delivered-by-option delivered-by-unassign"
              onClick={() => applySelection(null, null)}>
              ✕ 지정 해제
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
