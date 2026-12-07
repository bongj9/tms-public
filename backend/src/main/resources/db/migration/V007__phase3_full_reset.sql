-- V007: Phase 3 — 전체 스키마 재설계 (destructive reset, 목업 데이터 전제)
-- 정책:
--   * 기존 9개 테이블 DROP 후 재생성 (외래키 재배치 + 신규 컬럼 도입)
--   * PK/FK 는 모두 BIGINT (Java Long 매핑 일관성)
--   * ENUM 값은 대문자 (Hibernate @Enumerated(EnumType.STRING) 규약)
--   * fk_ 접두어는 DB 컬럼에만, Java 필드명은 깔끔하게 유지 (@JoinColumn(name=...))
--   * document_no 는 수동 입력 텍스트. 개정(revision)은 명시적 액션에서만 증가.
--   * product.status 에 CANCELED 추가 → soft delete 용도.

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS as_request;
DROP TABLE IF EXISTS product_part_serial;
DROP TABLE IF EXISTS product_part;
DROP TABLE IF EXISTS product;
DROP TABLE IF EXISTS part;
DROP TABLE IF EXISTS site_contact;
DROP TABLE IF EXISTS site;
DROP TABLE IF EXISTS customer;
DROP TABLE IF EXISTS app_user;
SET FOREIGN_KEY_CHECKS = 1;

-- ── 1. app_user ──────────────────────────────────────────────
CREATE TABLE app_user (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    login_id        VARCHAR(100) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    user_name       VARCHAR(100) NOT NULL,
    initial_code    VARCHAR(50)  UNIQUE COMMENT '라벨/소유자 식별용 이니셜',
    job_title       VARCHAR(100),
    role            ENUM('ADMIN','ENGINEER','SALES') NOT NULL,
    status          ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_app_user_role   (role),
    INDEX idx_app_user_status (status),
    INDEX idx_app_user_name   (user_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 2. customer (스마트 코드 + 업종/시설 분류만 유지) ──────────
CREATE TABLE customer (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    customer_code       VARCHAR(20)  UNIQUE COMMENT '8자리 스마트 코드 (PUDC-0001)',
    industry_category   VARCHAR(50)  COMMENT '업종 분류',
    facility_category   VARCHAR(50)  COMMENT '시설 분류',
    customer_name       VARCHAR(150) NOT NULL,
    created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_customer_name (customer_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 3. site ──────────────────────────────────────────────────
CREATE TABLE site (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_customer_id   BIGINT       NOT NULL,
    site_name        VARCHAR(150) NOT NULL,
    region           VARCHAR(100),
    address          VARCHAR(300),
    memo             TEXT,
    active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_site_customer FOREIGN KEY (fk_customer_id) REFERENCES customer(id) ON DELETE CASCADE,
    UNIQUE KEY uk_site_customer_name (fk_customer_id, site_name),
    INDEX idx_site_customer (fk_customer_id),
    INDEX idx_site_name     (site_name),
    INDEX idx_site_active   (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 4. site_contact ──────────────────────────────────────────
CREATE TABLE site_contact (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_site_id     BIGINT       NOT NULL,
    contact_name   VARCHAR(100) NOT NULL,
    phone_number   VARCHAR(50)  NOT NULL,
    position       VARCHAR(50),
    is_primary     CHAR(1)      NOT NULL DEFAULT 'N',
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_site_contact_site FOREIGN KEY (fk_site_id) REFERENCES site(id) ON DELETE CASCADE,
    INDEX idx_site_contact_site    (fk_site_id),
    INDEX idx_site_contact_primary (fk_site_id, is_primary)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 5. part ──────────────────────────────────────────────────
CREATE TABLE part (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    part_code    VARCHAR(100) UNIQUE,
    part_name    VARCHAR(150) NOT NULL COMMENT '기존 명칭 유지',
    category     ENUM('CPU','RAM','SSD','HDD','GPU','NIC','RAID','PLATFORM','CABLE','RISER','NPU','OTHER') NOT NULL,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_part_category (category),
    INDEX idx_part_name     (part_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 6. product (레거시 보존 + 신규 자산/개정/핵심3종 컬럼) ────
CREATE TABLE product (
    id                   BIGINT AUTO_INCREMENT PRIMARY KEY,

    -- [레거시]
    product_code         VARCHAR(100),
    product_name         VARCHAR(150) NOT NULL,
    manufacturer_name    VARCHAR(150),
    ship_date            DATE,
    maintenance_period_months INT,
    maintenance_end_date DATE,
    product_qty          INT NOT NULL DEFAULT 1,
    system_serial_no     VARCHAR(150),
    qc_confirmed_at      DATETIME,
    notes                TEXT,

    -- [신규 자산 관리]
    document_no          VARCHAR(100)           COMMENT '견적/납품 문서번호',
    company_asset_tag    VARCHAR(100) UNIQUE    COMMENT '사내 자산 번호',
    revision_id          INT          NOT NULL  DEFAULT 0,
    is_latest            CHAR(1)      NOT NULL  DEFAULT 'Y',

    -- [Phase 2.5 핵심 3종]
    mainboard_serial_no  VARCHAR(150)           COMMENT '메인보드 시리얼 (핵심 식별키)',
    system_uuid          VARCHAR(150)           COMMENT 'dmidecode 시스템 UUID',
    source_file_name     VARCHAR(200)           COMMENT 'QC 스크립트 원본파일명',

    status               ENUM('PENDING','COMPLETED','FAILED','CANCELED') NOT NULL DEFAULT 'PENDING',
    cancel_reason        VARCHAR(200),

    fk_customer_id       BIGINT,
    fk_end_user_id       BIGINT,
    fk_site_id           BIGINT,
    fk_sales_user_id     BIGINT,
    fk_assemble_user_id  BIGINT,
    fk_qc_user_id        BIGINT,
    fk_modifier_user_id  BIGINT,

    created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT uk_product_code UNIQUE (product_code),
    CONSTRAINT fk_product_customer FOREIGN KEY (fk_customer_id)      REFERENCES customer(id),
    CONSTRAINT fk_product_end_user FOREIGN KEY (fk_end_user_id)      REFERENCES customer(id),
    CONSTRAINT fk_product_site     FOREIGN KEY (fk_site_id)          REFERENCES site(id),
    CONSTRAINT fk_product_sales    FOREIGN KEY (fk_sales_user_id)    REFERENCES app_user(id),
    CONSTRAINT fk_product_assemble FOREIGN KEY (fk_assemble_user_id) REFERENCES app_user(id),
    CONSTRAINT fk_product_qc       FOREIGN KEY (fk_qc_user_id)       REFERENCES app_user(id),
    CONSTRAINT fk_product_modifier FOREIGN KEY (fk_modifier_user_id) REFERENCES app_user(id),
    INDEX idx_product_name       (product_name),
    INDEX idx_product_customer   (fk_customer_id),
    INDEX idx_product_end_user   (fk_end_user_id),
    INDEX idx_product_site       (fk_site_id),
    INDEX idx_product_sales      (fk_sales_user_id),
    INDEX idx_product_assemble   (fk_assemble_user_id),
    INDEX idx_product_qc         (fk_qc_user_id),
    INDEX idx_product_document   (document_no),
    INDEX idx_product_asset_tag  (company_asset_tag),
    INDEX idx_product_is_latest  (is_latest),
    INDEX idx_product_status     (status),
    INDEX idx_product_maintenance_end (maintenance_end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 7. product_part (fk_ 접두어 + required_qty 명칭 변경) ─────
CREATE TABLE product_part (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_product_id       BIGINT       NOT NULL,
    fk_part_id          BIGINT       NOT NULL,
    required_qty        INT          NOT NULL DEFAULT 1,
    part_name_snapshot  VARCHAR(150) NOT NULL,
    category_snapshot   VARCHAR(50)  NOT NULL,
    created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_product_part_product FOREIGN KEY (fk_product_id) REFERENCES product(id) ON DELETE CASCADE,
    CONSTRAINT fk_product_part_part    FOREIGN KEY (fk_part_id)    REFERENCES part(id),
    INDEX idx_product_part_product (fk_product_id),
    INDEX idx_product_part_part    (fk_part_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 8. product_part_serial (컬럼명 전면 재정비) ──────────────
CREATE TABLE product_part_serial (
    id                    BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_product_part_id    BIGINT       NOT NULL,
    company_asset_tag     VARCHAR(100),
    slot_position         VARCHAR(50),
    hardware_serial_no    VARCHAR(150),
    device_name           VARCHAR(100) COMMENT '스크립트 수집 장치명',
    notes                 TEXT,
    created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_product_part_serial_part FOREIGN KEY (fk_product_part_id) REFERENCES product_part(id) ON DELETE CASCADE,
    INDEX idx_pps_part       (fk_product_part_id),
    INDEX idx_pps_hw_serial  (hardware_serial_no),
    INDEX idx_pps_asset_tag  (company_asset_tag)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 9. as_request (고도화 — handled_by_name/memo/received_at 제거) ──
CREATE TABLE as_request (
    id                    BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_product_id         BIGINT NOT NULL,
    fk_handler_user_id    BIGINT,
    fk_site_contact_id    BIGINT,
    site_contact_name_snapshot     VARCHAR(100),
    site_contact_phone_snapshot    VARCHAR(50),
    site_contact_position_snapshot VARCHAR(100),

    service_type          ENUM('INBOUND','FIELD_VISIT') NOT NULL DEFAULT 'INBOUND',
    status                ENUM('RECEIVED','COMPLETED')  NOT NULL DEFAULT 'RECEIVED',

    inbound_at            DATETIME,
    visit_date            DATE,
    resolved_at           DATETIME,

    issue_summary         VARCHAR(500) NOT NULL,
    work_report           TEXT,

    created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_as_product      FOREIGN KEY (fk_product_id)      REFERENCES product(id),
    CONSTRAINT fk_as_handler      FOREIGN KEY (fk_handler_user_id) REFERENCES app_user(id),
    CONSTRAINT fk_as_site_contact FOREIGN KEY (fk_site_contact_id) REFERENCES site_contact(id),
    INDEX idx_as_product (fk_product_id),
    INDEX idx_as_status  (status),
    INDEX idx_as_handler (fk_handler_user_id),
    INDEX idx_as_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
