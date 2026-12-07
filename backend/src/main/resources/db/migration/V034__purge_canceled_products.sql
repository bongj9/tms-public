-- 사용자 요청: 시스템 도입 전부터 누적된 status='CANCELED' 행을 모두 제거.
-- 앞으로는 정식 삭제 플로우로 들어오는 행만 "삭제된 항목 보기" 패널에 누적되도록 한다.
--
-- 의존 관계 순서대로 자식 → 부모 삭제:
--   product_part_serial   →  product_part   →  as_request  →  product
DELETE pps
  FROM product_part_serial pps
  INNER JOIN product_part pp ON pps.fk_product_part_id = pp.id
  INNER JOIN product p       ON pp.fk_product_id = p.id
 WHERE p.status = 'CANCELED';

DELETE pp
  FROM product_part pp
  INNER JOIN product p ON pp.fk_product_id = p.id
 WHERE p.status = 'CANCELED';

DELETE FROM as_request
 WHERE fk_product_id IN (SELECT id FROM product WHERE status = 'CANCELED');

DELETE FROM product
 WHERE status = 'CANCELED';
