import type { IssueCategory, IssueRequestDto } from '../../types/inventory';

// 이슈 분류 한글 라벨 — 등록 폼 / 목록 / 상세 / 후속 노출 지점 공통 사용.
export const ISSUE_CATEGORY_LABEL: Record<IssueCategory, string> = {
  HARDWARE: '하드웨어',
  SOFTWARE: '소프트웨어',
  BIOS: 'BIOS',
  NETWORK: '네트워크',
  ETC: '기타',
};

type IssueListRowProps = {
  issue: IssueRequestDto;
  // 선택 하이라이트(`.is-selected`). 열린 상세 목록 기준으로 외부에서 주입.
  isSelected?: boolean;
  onClick: () => void;
};

/**
 * 이슈 목록 한 행(.as-row-grid 재사용). IssueManagementView 그룹 카드와 후속 노출 지점
 * (납품 상세 / 대시보드 등)이 동일한 모양으로 보이도록 추출한 공유 컴포넌트.
 * asListShared.tsx 의 AsListRow 와 대칭 구조.
 *
 * 토스 스타일: 분류(category)를 앞 라벨로 끌어올리고, 그 아래 증상(issueSummary)이 주역 — 크고 진하게.
 * 상태는 점/체크 하나로, 분류는 회색 저채도 작은 라벨, 날짜는 메타로 강등.
 *   - 좌측: 상태 마크(활성=● 액센트 / 해결=✓ 무채색)
 *   - 가운데: ① 분류 라벨(저채도) → ② 증상 본문(issueSummary, 말줄임)
 *   - 우측: 작성자, 등록일(issueDate ?? createdAt)
 */
export function IssueListRow({ issue, isSelected = false, onClick }: IssueListRowProps) {
  const isDone = issue.status === 'DONE';
  // 등록일 = 사용자 설정 issueDate 우선, 없으면 createdAt 의 날짜 부분.
  const dateText = (issue.issueDate ?? issue.createdAt)?.slice(0, 10) ?? '-';

  return (
    <div
      className={`as-row as-row-grid issue-row ${isDone ? 'is-done' : 'is-open'} ${isSelected ? 'is-selected' : ''}`}
      onClick={onClick}
    >
      {/* 좌측: 상태 칩 — 원/체크 글리프 대신 "진행중/완료" 텍스트로 직관적이게(케이스 트래커 스타일). */}
      <span className={`issue-status-chip ${isDone ? 'is-done' : 'is-open'}`}>
        {isDone ? '완료' : '진행중'}
      </span>
      {/* 가운데: 분류 라벨(저채도) 먼저 → 증상 본문(주역). */}
      <span className="issue-row-main">
        {issue.category ? (
          <span className="issue-row-category">{ISSUE_CATEGORY_LABEL[issue.category]}</span>
        ) : null}
        <span className="issue-row-summary" title={issue.issueSummary}>
          {issue.issueSummary}
        </span>
      </span>
      {/* 우측: 작성자 — 이 이슈를 등록한 사람. 지금까지 이 자리에 handledByName 을 "작성자"로 띄웠는데,
          handledBy 는 등록 시 담당자를 고르면 그 사람이라 작성자와 달랐다. 이제 둘을 나눠 표시한다.
          활동 기록으로 백필했으나 그 도입(2026-07-20) 이전 건은 비어 있어 '-' 로 뜬다(상세에서 채울 수 있다). */}
      <span className="as-row-author issue-row-author" title={issue.createdByName ? `작성자 ${issue.createdByName}` : '작성자 기록 없음'}>
        <span className="as-meta-label" aria-hidden>작성</span>
        {issue.createdByName ?? '-'}
      </span>
      {/* 우측: 담당자 */}
      <span className="as-row-handler issue-row-handler" title={issue.handledByName ? `담당 ${issue.handledByName}` : ''}>
        <span className="as-meta-label" aria-hidden>담당</span>
        {issue.handledByName ?? '-'}
      </span>
      {/* 우측: 등록일 */}
      <span className="as-row-date issue-row-date" title={`등록일 ${dateText}`}>
        {dateText}
      </span>
    </div>
  );
}
