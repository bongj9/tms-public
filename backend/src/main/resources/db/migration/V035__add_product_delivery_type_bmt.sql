-- 납품 유형 & BMT 회수 상태 컬럼
--   * delivery_type     : 판매(SALE) / BMT(회수 대상). 기존 행은 모두 SALE 로 백필.
--   * bmt_status        : BMT 장비의 진행 상태. 납품중(DEPLOYED)/회수(RECOVERED). SALE 이면 NULL.
--   * bmt_recovered_date: 회수일. 회수(RECOVERED) 처리 시 기록.
--   * 회수는 보통 같은 납품 그룹 전체를 한 번에 처리하지만, 값은 행(=장비) 단위로 저장한다.
ALTER TABLE product
    ADD COLUMN delivery_type      VARCHAR(20) NOT NULL DEFAULT 'SALE',
    ADD COLUMN bmt_status         VARCHAR(20) NULL,
    ADD COLUMN bmt_recovered_date DATE        NULL;

-- BMT 관리 탭의 "미회수 BMT" 조회(delivery_type='BMT' AND bmt_status='DEPLOYED') 가속.
CREATE INDEX idx_product_delivery_type ON product (delivery_type, bmt_status);
