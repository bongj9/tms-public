-- 1 row = 1 unit 데이터 정합성 보장.
-- 과거 ProductService.updateGroup 버그로 productQty 가 N(>1) 으로 부풀려진 행이 있었음
-- → "제품 N건 · 납품 X대" 표시 불일치 원인.
-- ProductSplitMigrationService 가 이미 multi-qty 행을 N건으로 split 했으므로
-- 여기서는 잔존 productQty != 1 값을 1 로 정규화하는 안전한 처리만 수행.
UPDATE product
   SET product_qty = 1
 WHERE product_qty IS NULL
    OR product_qty <> 1;
