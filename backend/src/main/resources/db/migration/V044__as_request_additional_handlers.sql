-- A/S(as_request) 추가 담당자(여러 명) 조인 테이블.
-- 주 담당자(as_request.fk_handler_user_id)는 그대로 두고, 함께 처리에 참여한 등록 직원(app_user)을 다중으로 연결한다.
-- 엔티티: AsRequest.additionalHandlers (@ManyToMany, @JoinTable name="as_request_handlers")
--   joinColumn        = fk_as_request_id  -> as_request(id)
--   inverseJoinColumn = fk_app_user_id    -> app_user(id)
-- 복합 PK(두 컬럼)로 같은 (A/S, 직원) 쌍의 중복 연결을 방지한다(엔티티의 Set 의미와 일치).
-- 기존 데이터/쿼리에 영향 없는 additive 변경(신규 테이블만 생성).
CREATE TABLE IF NOT EXISTS as_request_handlers (
  fk_as_request_id BIGINT NOT NULL,
  fk_app_user_id   BIGINT NOT NULL,
  PRIMARY KEY (fk_as_request_id, fk_app_user_id),
  -- A/S 삭제 시 연결도 함께 정리(부모 as_request 가 사라지면 추가 담당자 연결은 무의미).
  CONSTRAINT fk_as_handlers_request
    FOREIGN KEY (fk_as_request_id) REFERENCES as_request(id)
    ON DELETE CASCADE,
  -- 직원 삭제는 운영상 제약. 연결이 남아있는 직원은 막아 데이터 정합성을 지킨다(RESTRICT 기본).
  CONSTRAINT fk_as_handlers_user
    FOREIGN KEY (fk_app_user_id) REFERENCES app_user(id),
  -- 엔티티 @JoinTable 의 인덱스 선언과 정합. PK 가 (request, user) 라 user 단독 조회용 보조 인덱스를 추가.
  INDEX idx_as_handlers_request (fk_as_request_id),
  INDEX idx_as_handlers_user (fk_app_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
