-- 납품 담당자 컬럼 — "이 장비를 실제로 납품 나간 사람" 1명 (건/행 단위).
--   * 기존 다른 담당자 FK(fk_sales_user_id 등)와 동일하게 fk_ 접두어 + app_user(id) 참조 제약을 건다.
--   * NULL 허용 — 미지정/해제 가능. 기존 행은 모두 NULL 로 시작(데이터 보존).
--   * ON DELETE 절은 기존 user FK 들과 동일하게 두지 않는다(기본 RESTRICT).
ALTER TABLE product
    ADD COLUMN fk_delivered_by_user_id BIGINT NULL,
    ADD CONSTRAINT fk_product_delivered_by
        FOREIGN KEY (fk_delivered_by_user_id) REFERENCES app_user(id);

-- 납품 담당자 기준 조회/조인 가속 (다른 담당자 FK 인덱스와 동일 정책).
CREATE INDEX idx_product_delivered_by ON product (fk_delivered_by_user_id);
