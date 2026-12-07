import type { ProductStatus } from '../types/inventory';

// 납품완료 처리 가능 단계 — QC 전 조기 배정(PENDING/COMPLETED)과 배정대기·납품중을 모두 포함.
// 백엔드 confirmDelivered 계약(PENDING/COMPLETED/DELIVERY_PENDING/IN_DELIVERY & 담당자 지정 시 허용)과 거울.
export const DELIVERABLE_STATUSES: ProductStatus[] = [
  'PENDING',
  'COMPLETED',
  'DELIVERY_PENDING',
  'IN_DELIVERY',
];

// 해당 단계가 납품완료 처리 가능 단계인지. 게이팅 상태부(담당자 조건은 각 화면이 별도 확인).
export function isDeliverableStatus(status?: string | null): boolean {
  return status != null && (DELIVERABLE_STATUSES as string[]).includes(status);
}

// QC 전(대기/완료) 조기 배정 건을 납품완료 처리할 때 앞에 붙일 단계 경고 문구. 정상 흐름이면 빈 문자열.
export function preDeliveryStageWarning(status?: string | null): string {
  // QC 미완료(PENDING) 상태에서 조기 완료 시 백엔드가 QC 확인자를 완료 처리자 이름으로 자동 기록한다 — 그 사실을 경고.
  if (status === 'PENDING')
    return '아직 QC대기 단계입니다. 납품완료 시 QC 확인자가 내 이름으로 기록됩니다. ';
  if (status === 'COMPLETED') return '아직 QC완료(배정 전) 단계입니다. ';
  return '';
}

export function formatDate(value?: string | null) {
  if (!value) {
    return '-';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatDateTime(value?: string | null) {
  if (!value) {
    return '-';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

// 상대시간(하이브리드) — 최근은 "방금 전/N분 전/N시간 전/어제/N일 전",
// 7일이 지나면 절대 날짜시각으로 전환. 정확한 시각은 호출부에서 title 툴팁으로 함께 노출한다.
export function formatRelativeDateTime(value?: string | null) {
  if (!value) {
    return '-';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  // 미래(시계 오차 등)는 그냥 절대 시각으로.
  if (diffSec < 0) {
    return formatDateTime(value);
  }
  if (diffSec < 60) {
    return '방금 전';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}분 전`;
  }
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) {
    return `${diffHour}시간 전`;
  }
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) {
    return '어제';
  }
  if (diffDay < 7) {
    return `${diffDay}일 전`;
  }
  // 7일 이상 — 감사용 정밀도를 위해 절대 날짜시각.
  return formatDateTime(value);
}

export function statusLabel(status: string): string {
  // 서버 등록 단계: PENDING → COMPLETED → DELIVERY_PENDING → IN_DELIVERY → DELIVERED.
  switch (status?.toUpperCase()) {
    case 'PENDING':
      return 'QC 대기';
    case 'COMPLETED':
      return 'QC 완료';
    case 'DELIVERY_PENDING':
      return '배정 대기';
    case 'IN_DELIVERY':
      return '납품중';
    case 'DELIVERED':
      return '납품완료';
    case 'DONE':
      return '완료';
    case 'FAILED':
      return '불량';
    case 'CANCELED':
      return '취소';
    default:
      return status ?? '-';
  }
}
