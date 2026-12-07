-- 동일 증상의 여러 납품 서버를 하나의 A/S 건에 연결한다.
-- 기존 as_request.fk_product_id 는 대표 제품으로 유지하고, 이 테이블에는 기존 데이터도 백필한다.
CREATE TABLE IF NOT EXISTS as_request_products (
    fk_as_request_id BIGINT NOT NULL,
    fk_product_id    BIGINT NOT NULL,
    PRIMARY KEY (fk_as_request_id, fk_product_id),
    CONSTRAINT fk_as_products_request
        FOREIGN KEY (fk_as_request_id) REFERENCES as_request(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_as_products_product
        FOREIGN KEY (fk_product_id) REFERENCES product(id),
    INDEX idx_as_products_request (fk_as_request_id),
    INDEX idx_as_products_product (fk_product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO as_request_products (fk_as_request_id, fk_product_id)
SELECT id, fk_product_id
FROM as_request
WHERE fk_product_id IS NOT NULL;
