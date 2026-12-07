-- TeraEnt 기술지원 티켓.
-- 티켓 = 장애/요청 하나. 번호는 시스템 발행(id, AUTO_INCREMENT). 화면 표기 '#12'.
-- 조치는 기존 enterprise_as_request 행이며 fk_ticket_id 로 티켓에 묶인다.
-- 티켓 상태(OPEN/CLOSED)는 저장하지 않고 조치 상태에서 계산한다.
-- 기존 enterprise_as_request 는 fk_ticket_id = NULL('이전 기록')로 그대로 남는다. NULL 허용 additive 변경.
CREATE TABLE enterprise_support_ticket (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(500) NOT NULL,
    project_name VARCHAR(255) NULL,
    fk_created_by_user_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_est_created_by FOREIGN KEY (fk_created_by_user_id)
        REFERENCES app_user(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE enterprise_as_request
    ADD COLUMN fk_ticket_id BIGINT NULL,
    ADD CONSTRAINT fk_eas_ticket FOREIGN KEY (fk_ticket_id) REFERENCES enterprise_support_ticket(id),
    ADD INDEX idx_eas_ticket (fk_ticket_id);
