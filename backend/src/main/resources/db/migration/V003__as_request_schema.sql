CREATE TABLE as_request (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_id      BIGINT        NOT NULL,
    issue_summary   VARCHAR(500)  NOT NULL COMMENT '증상 요약',
    memo            TEXT                   COMMENT '처리 메모',
    status          VARCHAR(30)   NOT NULL DEFAULT 'RECEIVED' COMMENT 'RECEIVED|IN_PROGRESS|COMPLETED',
    handled_by_id   BIGINT        NOT NULL COMMENT '처리자 (로그인 사용자)',
    handled_by_name VARCHAR(100)  NOT NULL COMMENT '처리자 이름 스냅샷',
    received_at     DATE                   COMMENT '입고일',
    resolved_at     DATE                   COMMENT '완료일',
    created_at      DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_as_product  FOREIGN KEY (product_id)    REFERENCES product(id)   ON DELETE CASCADE,
    CONSTRAINT fk_as_handler  FOREIGN KEY (handled_by_id) REFERENCES app_user(id)  ON DELETE RESTRICT
);

CREATE INDEX idx_as_product   ON as_request (product_id);
CREATE INDEX idx_as_status    ON as_request (status);
CREATE INDEX idx_as_handler   ON as_request (handled_by_id);
CREATE INDEX idx_as_created   ON as_request (created_at);
