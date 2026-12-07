-- ============================================================
-- 캘린더 날짜 메모(calendar_memo) 신규 스키마.
-- 기술지원 대시보드/캘린더보기 주간 뷰에서 날짜별 자유 메모를 표시·추가·삭제한다.
--
-- 조회는 memo_date 범위(startDate~endDate) 기준 → memo_date 인덱스.
-- 작성자(fk_author_user_id)는 app_user(id)를 참조하되 nullable 이며, 사용자 삭제 시
-- 메모는 보존하되 작성자만 비우도록 ON DELETE SET NULL 로 둔다(app_user 는 소프트삭제
-- status=CANCELED 위주라 실제 DELETE 는 드물지만 안전하게 명시).
-- 전부 additive(신규 테이블 1개)라 기존 데이터/쿼리에 영향 없음.
-- prod 는 ddl-auto: validate 라 엔티티 매핑(@Column/@JoinColumn/@Index)과 아래 스키마가 정확히 일치해야 한다.
-- ============================================================

CREATE TABLE calendar_memo (
    id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
    -- 메모 대상 날짜(주간 뷰 조회 키).
    memo_date          DATE NOT NULL,
    -- 메모 본문(최대 2000자 검증은 애플리케이션 레이어).
    content            TEXT NOT NULL,
    -- 작성자(app_user.id). 탈퇴 대비 nullable.
    fk_author_user_id  BIGINT NULL,
    created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_calendar_memo_author FOREIGN KEY (fk_author_user_id)
        REFERENCES app_user(id) ON DELETE SET NULL,
    INDEX idx_calendar_memo_memo_date (memo_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
