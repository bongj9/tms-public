import type { AppUserDto, UserRef } from '../types/inventory';

/**
 * 백엔드 UserPermissionPolicy 와 동일한 직급 레벨 테이블 (문자열 화이트리스트 → 레벨 비교로 전환).
 * 같은 값이 두 군데(backend UserPermissionPolicy + 여기)에 존재하므로 변경 시 양쪽 동시 수정.
 *
 * 직급 레벨표 (백엔드와 정확히 일치):
 *   사원=10, 대리=20, 과장=30, 차장=40, 부장=50, 소장=55, 실장=55, 상무=60, 미매칭/null=0
 */
const JOB_TITLE_RANK: Record<string, number> = {
  사원: 10,
  대리: 20,
  과장: 30,
  차장: 40,
  부장: 50,
  소장: 55,
  실장: 55,
  상무: 60,
};

/**
 * 직급 드롭다운 선택지. 자유 입력 시 오타("부 장" 등)로 rank 가 0(권한 없음)이 되던 문제를
 * 없애기 위해 사용자 등록/수정 폼에서 이 목록으로만 고르게 한다. JOB_TITLE_RANK 키와 일치해야 함.
 * 표시 순서는 상위 직급 우선(레벨과 무관한 UI 순서).
 */
export const JOB_TITLES = ['상무', '부장', '실장', '소장', '차장', '과장', '대리', '사원'] as const;

function rankOf(user: AppUserDto | null | undefined): number {
  return JOB_TITLE_RANK[(user?.jobTitle ?? '').trim()] ?? 0;
}

/**
 * 제품/자산 취소(삭제) 권한 — 백엔드 UserPermissionPolicy 거울.
 * 정책: role ∈ {ADMIN, PRODUCTION}  OR  rank ≥ 40(차장 이상).
 */
export function canDeleteProduct(user: AppUserDto | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PRODUCTION') return true;
  return rankOf(user) >= 40;
}

/**
 * 납품 담당자(주/추가) 지정·변경 권한 — 백엔드 UserPermissionPolicy.canAssignDeliveryTeam 거울.
 * 정책: role == ADMIN  OR  rank ≥ 50(부장 이상). 이 권한자만 주 담당자(deliveredBy) 지정/변경 + 추가 담당자 set 가능.
 */
export function canAssignDeliveryTeam(user: AppUserDto | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  return rankOf(user) >= 50;
}

/**
 * 납품완료 처리(체크) 권한 — 납품 목록과 납품 상세가 같이 쓴다.
 * 정책: role == ADMIN  OR  주 담당자 본인  OR  추가 담당자 본인.
 * 백엔드(ProductService.confirmDelivered)보다 좁다. 백엔드는 부장 이상 상급자와 예정 담당자 본인도 받는다.
 * ponytail: 목록이 원래 쓰던 조건을 그대로 옮겼다. 상급자 대리 처리를 화면에서도 열려면 여기에 rankOf(user) >= 50 을 더한다.
 * 단계 조건은 utils/format.ts 의 isDeliverableStatus 로 따로 확인한다.
 */
export function canConfirmDelivered(
  user: AppUserDto | null | undefined,
  deliveredById: number | null | undefined,
  additionalAssignees: UserRef[],
): boolean {
  return (
    user?.role === 'ADMIN' ||
    (deliveredById != null && user?.id === deliveredById) ||
    additionalAssignees.some(a => a.id === user?.id)
  );
}

/**
 * 활동 기록(감사 로그) 열람 권한 — 백엔드 UserPermissionPolicy.canViewActivityLog 거울.
 * 정책: role == ADMIN  OR  rank ≥ 50(부장 이상 = 부장/소장/실장/상무)  OR  loginId 지명 예외.
 * 지명 예외 목록은 백엔드 VIEW_ACTIVITY_LOG_LOGIN_IDS 와 동시 수정.
 */
const VIEW_ACTIVITY_LOG_LOGIN_IDS = new Set(['auditor']);

export function canViewActivityLog(user: AppUserDto | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (VIEW_ACTIVITY_LOG_LOGIN_IDS.has(user.loginId)) return true;
  return rankOf(user) >= 50;
}

/**
 * A/S·이슈 작성자(등록한 사람) 변경 권한 — 백엔드 UserPermissionPolicy.canEditCreatedBy 거울.
 * 정책: 작성자 본인  OR  role == ADMIN  OR  rank ≥ 50(부장 이상 = 부장/소장/실장/상무).
 *
 * 작성자는 "이 사람이 올렸다"는 귀속 정보라 아무나 바꾸면 기록의 의미가 없어진다.
 * 활동 기록 도입(2026-07-20) 이전 건은 작성자가 비어 있어(createdByUserId=null) 본인 판정이
 * 성립하지 않으므로, 그 건들을 채우는 일은 관리자/부장급의 몫이 된다.
 */
export function canEditCreatedBy(
  user: AppUserDto | null | undefined,
  currentCreatedByUserId: number | null | undefined,
): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (currentCreatedByUserId != null && currentCreatedByUserId === user.id) return true;
  return rankOf(user) >= 50;
}
