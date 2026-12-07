import type { AsStatus } from '../types/inventory';

export const AS_STATUS_LABEL: Record<AsStatus, string> = {
  RECEIVED: '진행중',
  COMPLETED: '완료',
};

export function AsStatusPill({ status }: { status: AsStatus }) {
  const cls = status === 'COMPLETED' ? 'status-pill completed' : 'status-pill';
  return <span className={cls}>{AS_STATUS_LABEL[status]}</span>;
}
