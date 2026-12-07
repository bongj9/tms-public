import { statusLabel } from '../utils/format';

// 상태는 "색 점 + 글자"로 그린다(.status-pill, styles-v2.css). 아래는 단계별 점 색을 고르는 클래스.
// QC 대기=빈 점, QC 완료=보라, 배정 대기=주황, 납품중=파랑, 납품완료/완료=초록, 불량=빨강.
const PILL_MODIFIER: Record<string, string> = {
  PENDING: 'pending', // QC 대기 — 빈 점
  COMPLETED: 'completed-qc', // QC완료 — 보라/남색
  DELIVERY_PENDING: 'delivery-pending', // 납품대기 — 주황
  IN_DELIVERY: 'in-delivery', // 납품중 — 파랑
  DELIVERED: 'delivered', // 납품완료 — 초록
  DONE: 'delivered', // 완료(흐름 밖) — 초록 톤 공유
  FAILED: 'failed', // 불량 — 빨강
};

export function StatusPill({ value }: { value: string }) {
  const upper = value?.toUpperCase();
  const modifier = PILL_MODIFIER[upper] ?? '';
  const className = modifier ? `status-pill ${modifier}` : 'status-pill';

  return <span className={className}>{statusLabel(value)}</span>;
}
