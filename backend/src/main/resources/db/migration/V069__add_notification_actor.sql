-- 알림에 actor(그 일을 한 사람 = 등록자/상태변경자) 추적 컬럼 추가.
-- 상급자(부장/상무) 브로드캐스트 알림을 actor 별로 집계해 "직원 이름 옆 신규건수" 배지를 그리기 위함.
-- nullable — 기존 배정/납품 알림은 actor 없이 남고, 시스템/비로그인 발행도 null 허용.
-- actor 사용자가 삭제되면 알림 자체는 유지하되 이 참조만 끊는다(SET NULL).
ALTER TABLE notification
  ADD COLUMN fk_actor_user_id BIGINT NULL AFTER fk_recipient_user_id,
  ADD CONSTRAINT fk_notification_actor
    FOREIGN KEY (fk_actor_user_id) REFERENCES app_user(id)
    ON DELETE SET NULL,
  -- "이 상급자의 안읽음 브로드캐스트를 actor 별로 집계" 조회용.
  ADD INDEX idx_notification_recipient_actor_unread (fk_recipient_user_id, is_read, fk_actor_user_id);
