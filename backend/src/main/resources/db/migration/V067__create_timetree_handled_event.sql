-- TimeTree 처리 기록 테이블
--   * "출장 보고" 목록에서 일정을 처리(이슈접수/특이사항없음)하면 여기에 event_uuid 를 기록 → 목록·알림에서 제외.
--   * AS접수는 기존대로 as_request.timetree_event_uuid 에 기록(변경 없음). 제외 집합 = as_request ∪ 이 테이블.
--   * additive. event_uuid UNIQUE 로 멱등 보장(같은 일정 중복 처리 방지). fk_user_id 는 참조 추적용(FK 제약 생략).
--   * prod validate 위해 TimetreeHandledEvent 엔티티 매핑과 일치 필수.
CREATE TABLE timetree_handled_event (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    event_uuid   VARCHAR(64) NOT NULL,
    fk_user_id   BIGINT NULL,
    handled_type VARCHAR(20) NOT NULL,           -- 'ISSUE' | 'NONE'(특이사항없음)
    handled_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_timetree_handled_event_uuid UNIQUE (event_uuid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
