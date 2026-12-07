-- ============================================================
-- 이슈관리(issue_request)에 사용자 지정 "등록일" 컬럼 추가.
--   * issue_date: 화면 "등록일"로 표시/사용하는 사용자 지정 날짜.
--   * 시스템 감사용 created_at(@CreationTimestamp)은 그대로 두고, 등록/수정 시
--     사용자가 직접 지정하는 별도 날짜다.
-- prod 는 ddl-auto: validate 라 엔티티(IssueRequest.issueDate, LocalDate, nullable)와
-- 정확히 일치해야 한다 → DATE NULL.
-- 기존 행은 NULL 로 남으며(backfill 없음), 신규/수정 시 서비스에서 미지정이면 오늘로 채운다.
-- ============================================================

ALTER TABLE issue_request
    ADD COLUMN issue_date DATE NULL AFTER category;
