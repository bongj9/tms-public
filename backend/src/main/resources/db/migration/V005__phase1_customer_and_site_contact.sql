-- V005: Phase 1 — customer 테이블 확장 + site_contact 테이블 신설
-- 목적:
--   1) customer 에 수동 입력 고유코드(customer_code) + 업종/시설 분류 + updated_at 추가
--   2) 납품 사이트별 현장 담당자 다건 관리용 site_contact 신설 (A/S 현장 방문 연동)
-- 백워드 호환:
--   - customer_code / industry_category / facility_category 는 전부 NULL 허용
--   - 기존 행은 NULL 로 유지되어 기존 동작 그대로
--   - customer_code 는 UNIQUE 제약만, 자동 생성 없음 (수동 입력 정책)

-- ── customer 컬럼 추가 ────────────────────────────────────────
ALTER TABLE `customer`
  ADD COLUMN IF NOT EXISTS `customer_code`      VARCHAR(20)  NULL AFTER `id`,
  ADD COLUMN IF NOT EXISTS `industry_category`  VARCHAR(50)  NULL AFTER `customer_code`,
  ADD COLUMN IF NOT EXISTS `facility_category`  VARCHAR(50)  NULL AFTER `industry_category`,
  ADD COLUMN IF NOT EXISTS `updated_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                                             ON UPDATE CURRENT_TIMESTAMP AFTER `created_at`;

-- customer_code 유니크 (NULL 은 다건 허용되므로 미입력 행끼리 충돌 없음)
ALTER TABLE `customer`
  ADD CONSTRAINT `uk_customer_code` UNIQUE (`customer_code`);

-- ── site_contact 테이블 신설 ─────────────────────────────────
CREATE TABLE IF NOT EXISTS `site_contact` (
  `id`            BIGINT       NOT NULL AUTO_INCREMENT,
  `site_id`       BIGINT       NOT NULL,
  `contact_name`  VARCHAR(100) NOT NULL,
  `phone_number`  VARCHAR(50)  NOT NULL,
  `position`      VARCHAR(50)  NULL,
  `is_primary`    CHAR(1)      NOT NULL DEFAULT 'N',
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_site_contact_site`
    FOREIGN KEY (`site_id`) REFERENCES `site`(`id`),
  INDEX `idx_site_contact_site`    (`site_id`),
  INDEX `idx_site_contact_primary` (`site_id`, `is_primary`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
