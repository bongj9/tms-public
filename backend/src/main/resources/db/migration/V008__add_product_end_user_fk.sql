-- V008: product.endUser 엔티티 매핑 보정
-- V007 이 이미 적용된 DB에는 fk_end_user_id 가 없을 수 있으므로
-- nullable 컬럼 + 인덱스 + FK 를 idempotent 하게 추가한다.

ALTER TABLE `product`
  ADD COLUMN IF NOT EXISTS `fk_end_user_id` BIGINT NULL AFTER `fk_customer_id`;

CREATE INDEX IF NOT EXISTS `idx_product_end_user` ON `product` (`fk_end_user_id`);

SET @fk_exists := (
  SELECT COUNT(*)
  FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'product'
    AND CONSTRAINT_NAME = 'fk_product_end_user'
);

SET @fk_sql := IF(
  @fk_exists = 0,
  'ALTER TABLE `product` ADD CONSTRAINT `fk_product_end_user` FOREIGN KEY (`fk_end_user_id`) REFERENCES `customer`(`id`)',
  'SELECT 1'
);

PREPARE fk_stmt FROM @fk_sql;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;
