-- V023 — 완본체(라벨 그룹 단위) 시스템 등록 시 PDF 첨부 기능.
--
-- 운영에서 "완본체" 라고 하는 케이스는 같은 라벨 그룹(=동일 customer/shipDate/productName)
-- 의 N대 시스템이 사양·BOM 입력 없이 한 장의 사양서 PDF 로 갈음되는 흐름이다. 그래서:
--   * 완본체 여부는 product row 단위 boolean (`is_finished_unit`) 로 둔다.
--   * PDF 자체는 단일 row 로 저장하고(`product_pdf`), 같은 그룹 N개 product 가 모두
--     같은 `finished_unit_pdf_id` 를 가리키도록 한다 — 그룹당 PDF 1장 공유.
--   * PDF 교체 시엔 같은 row 의 storage_path 만 갈아치우거나 새 row 로 갈아끼우고
--     그룹의 모든 product 가 같은 새 id 를 가리키도록 갱신한다(application 레이어에서 처리).
--
-- ddl-auto: validate (prod) 와 호환되도록 entity 가 기대하는 컬럼·테이블을 명시.

CREATE TABLE IF NOT EXISTS product_pdf (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    original_file_name VARCHAR(255) NOT NULL,
    stored_file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL,
    storage_path VARCHAR(500) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

ALTER TABLE product
    ADD COLUMN IF NOT EXISTS is_finished_unit TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS finished_unit_pdf_id BIGINT NULL;

-- FK 는 MariaDB 에서 ADD CONSTRAINT IF NOT EXISTS 문법이 안정적으로 동작하지 않아
-- information_schema 로 존재 여부를 확인한 뒤 동적 SQL 로 한 번만 추가한다.
SET @fk_exists := (
    SELECT COUNT(*)
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'product'
      AND CONSTRAINT_NAME = 'fk_product_finished_unit_pdf'
);

SET @fk_sql := IF(
    @fk_exists = 0,
    'ALTER TABLE product ADD CONSTRAINT fk_product_finished_unit_pdf FOREIGN KEY (finished_unit_pdf_id) REFERENCES product_pdf(id) ON DELETE SET NULL',
    'SELECT 1'
);

PREPARE fk_stmt FROM @fk_sql;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

-- 조회 가속: 완본체만 골라낼 때
CREATE INDEX IF NOT EXISTS idx_product_is_finished_unit ON product(is_finished_unit);
