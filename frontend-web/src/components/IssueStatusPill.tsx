import type { IssueStatus } from '../types/inventory';

// 이슈 상태 2단계 한글 라벨. 진행중(OPEN) / 완료(DONE).
export const ISSUE_STATUS_LABEL: Record<IssueStatus, string> = {
  OPEN: '진행중',
  DONE: '완료',
};

// 상태 칩 — 원/체크 글리프 없이 텍스트 칩만(케이스 트래커 스타일). 리스트의 issue-status-chip 과 동일 톤.
export function IssueStatusPill({ status }: { status: IssueStatus }) {
  const isDone = status === 'DONE';
  return (
    <span className={`issue-status-chip ${isDone ? 'is-done' : 'is-open'}`}>
      {ISSUE_STATUS_LABEL[status]}
    </span>
  );
}
