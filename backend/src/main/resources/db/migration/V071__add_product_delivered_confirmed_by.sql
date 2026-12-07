-- 납품완료 대리 승인 감사용 컬럼 — "납품완료를 실제로 누른 사람(actor)" 추적.
--   * 부장/상무/소장 등 상급자가 팀원의 납품 건을 대신 납품완료(승인)한 경우 누가 승인했는지 남긴다.
--   * deliveredByUser(실제 납품 나간 사람)와 별개. 같으면 본인 완료, 다르면 대리 승인.
--   * confirmDelivered 에서 항상 현재 actor 로 set. qcUser(조기완료 시 set)와는 무관한 별개 필드.
-- nullable — 기존 납품완료 행은 actor 기록이 없으므로 null 로 남는다(백필 없음).
-- actor 사용자가 삭제되면 참조만 끊는다(SET NULL) — V069 notification actor 컨벤션 미러.
ALTER TABLE product
    ADD COLUMN fk_delivered_confirmed_by_user_id BIGINT NULL AFTER fk_delivered_by_user_id,
    ADD CONSTRAINT fk_product_delivered_confirmed_by
        FOREIGN KEY (fk_delivered_confirmed_by_user_id) REFERENCES app_user(id)
        ON DELETE SET NULL;
