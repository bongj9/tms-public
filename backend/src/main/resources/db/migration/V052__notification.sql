-- 알림(Notification) — 종 아이콘 UI 백엔드 슬라이스.
-- 이벤트 시점에 행을 생성하는 영속 알림 2종만 저장한다(DELIVERY_ASSIGNED / AS_ASSIGNED).
--   * DELIVERY_DUE(납품일 임박) 는 조회 시 실시간 합성하므로 이 테이블에 저장하지 않는다.
-- 엔티티: Notification (@Entity, @Table name="notification")
--   recipient = fk_recipient_user_id -> app_user(id)  (수신자, NOT NULL)
--   type      = varchar(enum: DELIVERY_ASSIGNED / AS_ASSIGNED)
--   link_type / link_ref = 프론트가 클릭 시 어디로 이동할지 힌트(예: 'my_tasks' + productId/asId)
-- 기존 데이터/쿼리에 영향 없는 additive 변경(신규 테이블만 생성).
CREATE TABLE IF NOT EXISTS notification (
  id                    BIGINT NOT NULL AUTO_INCREMENT,
  fk_recipient_user_id  BIGINT NOT NULL,
  type                  VARCHAR(40)  NOT NULL,
  title                 VARCHAR(200) NOT NULL,
  message               VARCHAR(500) NOT NULL,
  link_type             VARCHAR(40)  NULL,
  link_ref              VARCHAR(100) NULL,
  is_read               BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at            DATETIME     NOT NULL,
  PRIMARY KEY (id),
  -- 수신자가 삭제되면 그 사용자에게 쌓인 알림도 무의미 → 함께 정리.
  CONSTRAINT fk_notification_recipient
    FOREIGN KEY (fk_recipient_user_id) REFERENCES app_user(id)
    ON DELETE CASCADE,
  -- "내 알림 목록"(수신자 + 안읽음) 조회를 빠르게: 수신자별·읽음상태별 인덱스.
  INDEX idx_notification_recipient (fk_recipient_user_id),
  INDEX idx_notification_recipient_unread (fk_recipient_user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
