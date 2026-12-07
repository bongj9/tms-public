-- 추가 납품 표시용 컬럼
--   * 기본 false. 같은 그룹에 후속으로 시리얼이 추가됐을 때 true 로 마킹.
--   * UI: 납품 이력 카드에 "추가 납품 +N대" 뱃지, 상세 모달 SN 행에 [추가] 표시.
--   * NOT NULL DEFAULT FALSE — 기존 행은 모두 false 로 백필.
ALTER TABLE product
    ADD COLUMN is_additional BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX idx_product_is_additional ON product (is_additional);
