-- 서버(시스템) 등록 5단계 상태 머신 확장.
-- 정상 흐름: PENDING(QC대기) → COMPLETED(QC완료) → DELIVERY_PENDING(납품대기)
--            → DELIVERED(납품완료) → DONE(완료). FAILED/CANCELED 는 그대로.
-- 전부 additive(컬럼/FK/인덱스 추가) 변경이라 기존 데이터/쿼리에 영향이 없다.
-- prod 는 ddl-auto: validate 라 엔티티 매핑(Product 의 @Column/@JoinColumn/@Index)과
-- 아래 스키마가 정확히 일치해야 한다.
--
-- status 컬럼은 이미 VARCHAR(30) 이라 신규 enum 값(DELIVERY_PENDING=16자 등)을 담는 데
-- 스키마 변경이 필요 없다(최장 DELIVERY_PENDING 16자 < 30). 컬럼 변경 없음.

-- 1) 납품 예정 담당자(엔지니어) FK — Product.deliveryAssignee. nullable.
--    기존 fk_delivered_by_user_id(실제 납품 나간 사람)와 구분되는 "납품 예정 담당자".
--    부모(app_user) 삭제 시 우발적 손실 방지를 위해 ON DELETE 미지정(RESTRICT 기본).
ALTER TABLE product
  ADD COLUMN fk_delivery_assignee_id BIGINT NULL,
  ADD COLUMN delivery_scheduled_date DATE NULL,
  ADD COLUMN delivery_assigned_at DATETIME(6) NULL,
  ADD COLUMN delivered_at DATETIME(6) NULL,
  ADD COLUMN done_at DATETIME(6) NULL,
  ADD CONSTRAINT fk_product_delivery_assignee
    FOREIGN KEY (fk_delivery_assignee_id) REFERENCES app_user(id),
  ADD INDEX idx_product_delivery_assignee (fk_delivery_assignee_id),
  ADD INDEX idx_product_delivery_scheduled (delivery_scheduled_date);
