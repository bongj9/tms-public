-- V014 — 엔터프라이즈 A/S 관리 스키마
--
-- 배경:
--   V010이 "초기 엔터프라이즈 A/S" 스키마로 enterprise_as_request, enterprise_as_attachment
--   테이블과 fk_enterprise_as_* FK들을 이미 만들어 두었음.
--   이 V014는 코드(엔티티)가 사용하는 정식 스키마 (enterprise_as_request 컬럼 구성이 다르고,
--   첨부 테이블 이름도 enterprise_as_request_attachment로 변경)로 재구성하기 위한 것.
--   첫 시도에서 errno 121 (Duplicate key on write) 발생 — V010의 enterprise_as_attachment 가
--   가진 FK 이름 fk_enterprise_as_attachment_request 와 충돌이 원인.
--
-- 해결:
--   V010 잔재 두 테이블을 _legacy_v010_ 접두사로 RENAME 하여 안전하게 보존(데이터가 있다면
--   사후에 수동 마이그레이션 가능)하고, 정식 스키마로 재생성.

-- 1) V010 잔재 안전 백업 (테이블이 존재하는 환경에서만 RENAME, 없으면 스킵)
SET @t := (SELECT COUNT(*) FROM information_schema.tables
           WHERE table_schema = DATABASE() AND table_name = 'enterprise_as_attachment');
SET @s := IF(@t > 0,
             'RENAME TABLE enterprise_as_attachment TO _legacy_v010_enterprise_as_attachment',
             'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- enterprise_as_request 백업도 마찬가지. 단 V014가 같은 이름을 다시 만들 것이므로 RENAME 필수.
SET @t := (SELECT COUNT(*) FROM information_schema.tables
           WHERE table_schema = DATABASE() AND table_name = 'enterprise_as_request');
SET @s := IF(@t > 0,
             'RENAME TABLE enterprise_as_request TO _legacy_v010_enterprise_as_request',
             'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2) 코드가 기대하는 정식 스키마로 재생성
CREATE TABLE enterprise_as_request (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_enterprise_asset_id BIGINT NOT NULL,
    fk_handler_user_id BIGINT NULL,
    service_type VARCHAR(30) NOT NULL DEFAULT 'INBOUND',
    status VARCHAR(30) NOT NULL DEFAULT 'RECEIVED',
    issue_summary VARCHAR(500) NOT NULL,
    contact_name VARCHAR(100) NULL,
    contact_phone VARCHAR(50) NULL,
    contact_position VARCHAR(100) NULL,
    inbound_at DATETIME NULL,
    visit_date DATE NULL,
    resolved_at DATETIME NULL,
    work_report TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    -- FK 이름은 V010의 fk_enterprise_as_asset 등을 RENAME으로 회피했으므로 그대로 사용 가능
    CONSTRAINT fk_enterprise_as_request_asset FOREIGN KEY (fk_enterprise_asset_id) REFERENCES enterprise_asset(id),
    CONSTRAINT fk_enterprise_as_request_handler FOREIGN KEY (fk_handler_user_id) REFERENCES app_user(id),
    INDEX idx_enterprise_as_request_asset (fk_enterprise_asset_id),
    INDEX idx_enterprise_as_request_status (status),
    INDEX idx_enterprise_as_request_created (created_at)
);

CREATE TABLE enterprise_as_request_attachment (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    fk_enterprise_as_request_id BIGINT NOT NULL,
    fk_uploaded_by_user_id BIGINT NULL,
    original_file_name VARCHAR(255) NOT NULL,
    stored_file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL,
    storage_path VARCHAR(500) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- 기존 V010 FK 이름과 충돌 회피를 위해 더 길고 unique한 이름 부여
    CONSTRAINT fk_enterprise_as_req_attach_to_request
        FOREIGN KEY (fk_enterprise_as_request_id) REFERENCES enterprise_as_request(id) ON DELETE CASCADE,
    CONSTRAINT fk_enterprise_as_req_attach_to_user
        FOREIGN KEY (fk_uploaded_by_user_id) REFERENCES app_user(id),
    INDEX idx_enterprise_as_req_attach_request (fk_enterprise_as_request_id),
    INDEX idx_enterprise_as_req_attach_created (created_at)
);

-- 3) 후처리 안내
-- _legacy_v010_enterprise_as_request, _legacy_v010_enterprise_as_attachment 테이블에
-- 데이터가 있다면 운영 DBA가 직접 확인 후 마이그레이션/삭제 결정.
-- 빈 테이블이면 다음 마이그레이션에서 DROP TABLE 처리하면 됨.
