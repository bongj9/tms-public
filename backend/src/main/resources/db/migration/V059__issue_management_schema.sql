-- ============================================================
-- 이슈관리(Issue Management) 신규 스키마.
-- A/S(as_request) 계열 최종 구조를 거울삼아 구축하되 차이점 반영:
--   * status ENUM('OPEN','IN_PROGRESS','DONE') — A/S 의 RECEIVED/COMPLETED 2단계 대체(3단계).
--   * category ENUM(HARDWARE/SOFTWARE/BIOS/NETWORK/ETC) nullable 추가.
--   * service_type / inbound_at / visit_date 제거 — 이슈엔 처리 유형 개념이 없음.
--   * resolved_at 유지 — DONE 전환 시각.
-- 전부 additive(신규 테이블 4개)라 기존 데이터/쿼리에 영향 없음.
-- prod 는 ddl-auto: validate 라 엔티티 매핑(@Column/@JoinColumn/@Index)과 아래 스키마가 정확히 일치해야 한다.
-- enum 컬럼은 A/S(as_request)와 동일하게 DB ENUM 타입으로 둔다(@Enumerated(EnumType.STRING) 매핑).
-- fk_ 접두사 등 네이밍 규칙은 A/S 계열과 동일.
-- ============================================================

-- ── 1. issue_request ─────────────────────────────────────────
CREATE TABLE issue_request (
    id                    BIGINT AUTO_INCREMENT PRIMARY KEY,
    -- 대상 제품(시리얼). 모를 때는 NULL(자유접수) + free_product_info 사용. A/S V039 와 동일하게 nullable.
    fk_product_id         BIGINT NULL,
    free_product_info     VARCHAR(255) NULL,
    fk_handler_user_id     BIGINT,
    fk_sales_user_id       BIGINT NULL,
    fk_site_contact_id     BIGINT NULL,
    fk_customer_contact_id BIGINT NULL,

    site_contact_name_snapshot     VARCHAR(100),
    site_contact_phone_snapshot    VARCHAR(50),
    site_contact_position_snapshot VARCHAR(100),

    status                ENUM('OPEN','IN_PROGRESS','DONE') NOT NULL DEFAULT 'OPEN',
    category              ENUM('HARDWARE','SOFTWARE','BIOS','NETWORK','ETC') NULL,

    resolved_at           DATETIME,

    issue_summary         VARCHAR(500) NOT NULL,
    work_report           TEXT,

    created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_issue_product          FOREIGN KEY (fk_product_id)          REFERENCES product(id),
    CONSTRAINT fk_issue_handler          FOREIGN KEY (fk_handler_user_id)     REFERENCES app_user(id),
    CONSTRAINT fk_issue_sales_user       FOREIGN KEY (fk_sales_user_id)       REFERENCES app_user(id),
    CONSTRAINT fk_issue_site_contact     FOREIGN KEY (fk_site_contact_id)     REFERENCES site_contact(id),
    CONSTRAINT fk_issue_customer_contact FOREIGN KEY (fk_customer_contact_id) REFERENCES customer_contact(id),
    INDEX idx_issue_product          (fk_product_id),
    INDEX idx_issue_status           (status),
    INDEX idx_issue_handler          (fk_handler_user_id),
    INDEX idx_issue_sales_user       (fk_sales_user_id),
    INDEX idx_issue_customer_contact (fk_customer_contact_id),
    INDEX idx_issue_created          (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 2. issue_request_handlers (추가 담당자 다중 조인 테이블) ──
-- 엔티티: IssueRequest.additionalHandlers (@ManyToMany, @JoinTable name="issue_request_handlers")
--   joinColumn        = fk_issue_request_id -> issue_request(id)
--   inverseJoinColumn = fk_app_user_id      -> app_user(id)
-- 복합 PK(두 컬럼)로 같은 (이슈, 직원) 쌍의 중복 연결을 방지(엔티티의 Set 의미와 일치).
CREATE TABLE issue_request_handlers (
    fk_issue_request_id BIGINT NOT NULL,
    fk_app_user_id      BIGINT NOT NULL,
    PRIMARY KEY (fk_issue_request_id, fk_app_user_id),
    -- 이슈 삭제 시 연결도 함께 정리(부모가 사라지면 추가 담당자 연결은 무의미). A/S as_request_handlers 와 동일.
    CONSTRAINT fk_issue_handlers_request
        FOREIGN KEY (fk_issue_request_id) REFERENCES issue_request(id)
        ON DELETE CASCADE,
    -- 직원 삭제는 운영상 제약(RESTRICT 기본). 연결이 남은 직원은 막아 데이터 정합성 보존.
    CONSTRAINT fk_issue_handlers_user
        FOREIGN KEY (fk_app_user_id) REFERENCES app_user(id),
    INDEX idx_issue_handlers_request (fk_issue_request_id),
    INDEX idx_issue_handlers_user (fk_app_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 3. issue_request_attachment (as_request_attachment 미러) ──
CREATE TABLE issue_request_attachment (
    id BIGINT NOT NULL AUTO_INCREMENT,
    fk_issue_request_id BIGINT NOT NULL,
    fk_uploaded_by_user_id BIGINT NULL,
    original_file_name VARCHAR(255) NOT NULL,
    stored_file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL,
    storage_path VARCHAR(500) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_issue_attachment_request
        FOREIGN KEY (fk_issue_request_id) REFERENCES issue_request(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_issue_attachment_uploaded_by
        FOREIGN KEY (fk_uploaded_by_user_id) REFERENCES app_user(id),
    INDEX idx_issue_attachment_request (fk_issue_request_id),
    INDEX idx_issue_attachment_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── 4. issue_request_modification_log (as_request_modification_log 미러) ──
-- update() 에서 실제로 바뀐 필드가 1개 이상일 때만 1행 기록(접수는 이력 대상 아님).
CREATE TABLE issue_request_modification_log (
    id BIGINT NOT NULL AUTO_INCREMENT,
    fk_issue_request_id BIGINT NOT NULL,
    fk_modified_by_user_id BIGINT NULL,
    change_summary VARCHAR(1000) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_issue_modlog_request
        FOREIGN KEY (fk_issue_request_id) REFERENCES issue_request(id)
        ON DELETE CASCADE,
    -- 수정자는 비로그인/시스템 동작 대비 NULL 허용. 사용자 삭제 시에도 로그는 보존하고 수정자만 NULL 로.
    CONSTRAINT fk_issue_modlog_user
        FOREIGN KEY (fk_modified_by_user_id) REFERENCES app_user(id)
        ON DELETE SET NULL,
    INDEX idx_issue_modlog_request (fk_issue_request_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
