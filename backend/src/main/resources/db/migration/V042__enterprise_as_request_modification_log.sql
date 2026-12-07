-- 엔터프라이즈 A/S(enterprise_as_request) 수정 이력(감사 로그) 테이블.
-- "누가·언제·무엇을·어떻게 수정했는지" 를 사람이 읽는 요약(change_summary)으로 1건의 update 당 1행 기록한다.
-- 접수(create)는 이력 대상이 아니며, update() 에서 실제로 바뀐 필드가 1개 이상일 때만 INSERT 된다.
-- 일반 A/S 의 as_request_modification_log(V041) 와 동일 구조이며, FK 만 enterprise_as_request 를 가리킨다.
CREATE TABLE IF NOT EXISTS enterprise_as_request_modification_log (
  id BIGINT NOT NULL AUTO_INCREMENT,
  fk_enterprise_as_request_id BIGINT NOT NULL,
  fk_modified_by_user_id BIGINT NULL,
  change_summary VARCHAR(1000) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_enterprise_as_modlog_request
    FOREIGN KEY (fk_enterprise_as_request_id) REFERENCES enterprise_as_request(id)
    ON DELETE CASCADE,
  -- 수정자는 비로그인/시스템 동작 대비 NULL 허용. 사용자 삭제 시에도 로그는 보존하고 수정자만 NULL 로.
  CONSTRAINT fk_enterprise_as_modlog_user
    FOREIGN KEY (fk_modified_by_user_id) REFERENCES app_user(id)
    ON DELETE SET NULL,
  INDEX idx_enterprise_as_modlog_request (fk_enterprise_as_request_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
