-- 사양 템플릿. MODEL-1000 처럼 고정 BOM 을 가진 시스템을 매번 새로 입력하지 않고
-- "템플릿 불러오기" 한 번으로 채울 수 있게 한다. 템플릿 자체는 product 와 독립적이며,
-- 적용 시점에 product/product_part 가 새로 생성된다.

CREATE TABLE IF NOT EXISTS product_spec_template (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    template_name       VARCHAR(150) NOT NULL UNIQUE COMMENT '예: "MODEL-1000 표준 사양"',
    product_name        VARCHAR(150) NOT NULL COMMENT '시스템 등록 시 product.product_name 으로 채워짐',
    manufacturer_name   VARCHAR(150) NULL,
    notes               TEXT NULL,
    created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_pst_template_name (template_name),
    INDEX idx_pst_product_name  (product_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 템플릿 BOM. product_part 와 동일한 컬럼 패턴(스냅샷 포함)을 따른다.
-- 템플릿 삭제 시 행도 함께 정리.
CREATE TABLE IF NOT EXISTS product_spec_template_part (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_template_id      BIGINT       NOT NULL,
    fk_part_id          BIGINT       NOT NULL,
    required_qty        INT          NOT NULL DEFAULT 1,
    part_name_snapshot  VARCHAR(150) NOT NULL,
    category_snapshot   VARCHAR(50)  NOT NULL,
    created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pstp_template FOREIGN KEY (fk_template_id) REFERENCES product_spec_template(id) ON DELETE CASCADE,
    CONSTRAINT fk_pstp_part     FOREIGN KEY (fk_part_id)     REFERENCES part(id),
    INDEX idx_pstp_template (fk_template_id),
    INDEX idx_pstp_part     (fk_part_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
