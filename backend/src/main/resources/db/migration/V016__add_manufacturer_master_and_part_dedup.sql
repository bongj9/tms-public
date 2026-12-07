-- V016 — 부품 제조사 마스터 테이블 + 중복방지(normalized_name/UNIQUE)

CREATE TABLE manufacturer (
    id              BIGINT NOT NULL AUTO_INCREMENT,
    name            VARCHAR(100) NOT NULL,
    normalized_name VARCHAR(100) NOT NULL,
    created_at      DATETIME(6) NOT NULL DEFAULT NOW(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT NOW(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_manufacturer_norm (normalized_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

INSERT INTO manufacturer (name, normalized_name) VALUES
    ('ADATA','ADATA'),
    ('AMD','AMD'),
    ('ASUS','ASUS'),
    ('Acuta','ACUTA'),
    ('Adaptec','ADAPTEC'),
    ('Advantech','ADVANTECH'),
    ('Broadcom','BROADCOM'),
    ('Dell','DELL'),
    ('Fujitsu','FUJITSU'),
    ('Gigabyte','GIGABYTE'),
    ('HP','HP'),
    ('Hitachi','HITACHI'),
    ('IBM','IBM'),
    ('Intel','INTEL'),
    ('Kioxia','KIOXIA'),
    ('NVIDIA','NVIDIA'),
    ('Oracle','ORACLE'),
    ('SK hynix','SK HYNIX'),
    ('Samsung','SAMSUNG'),
    ('SanDisk','SANDISK'),
    ('Seagate','SEAGATE'),
    ('Supermicro','SUPERMICRO'),
    ('Toshiba','TOSHIBA'),
    ('Transcend','TRANSCEND'),
    ('Unknown','UNKNOWN'),
    ('Western Digital','WESTERN DIGITAL'),
    ('XFusion','XFUSION');

-- part 테이블: 제조사 FK + 정규화명 컬럼 (기존 6036행 대비 NULL 허용으로 추가)
ALTER TABLE part
    ADD COLUMN fk_manufacturer_id BIGINT NULL AFTER category,
    ADD COLUMN normalized_name VARCHAR(150) NULL AFTER part_name;

-- 기존 행 normalized_name 백필
UPDATE part SET normalized_name = UPPER(TRIM(part_name)) WHERE normalized_name IS NULL;

-- FK + 중복방지 UNIQUE (제조사+정규화명+카테고리)
ALTER TABLE part
    ADD CONSTRAINT fk_part_manufacturer FOREIGN KEY (fk_manufacturer_id) REFERENCES manufacturer(id),
    ADD KEY idx_part_manufacturer (fk_manufacturer_id),
    ADD UNIQUE KEY uk_part_identity (fk_manufacturer_id, normalized_name, category);
