-- TimeTree→AS접수 추적 컬럼
--   * AS접수 생성 시 출처 TimeTree 이벤트 uuid 를 함께 저장 → 내 일정(미처리) 목록에서 해당 uuid 를 제외해 "처리완료" 표시.
--   * additive, nullable. 기존 행은 모두 NULL(=수동 접수 건). prod validate 위해 엔티티 매핑과 일치 필수.
--   * 조회: findUsedTimetreeEventUuids() 가 NOT NULL 인 uuid 전체를 읽으므로 인덱스로 스캔 비용을 줄인다.
ALTER TABLE as_request
    ADD COLUMN timetree_event_uuid VARCHAR(64) NULL;

CREATE INDEX idx_as_request_timetree_uuid ON as_request (timetree_event_uuid);
