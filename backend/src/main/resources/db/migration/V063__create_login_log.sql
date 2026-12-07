-- ============================================================
-- 로그인 이력(login_log) 신규 스키마 (B안 — 성공 로그인 누적).
-- 성공한 로그인마다 한 행씩 적재하고, 관리자 전용 API 로 최근순 조회한다.
-- 범위: 성공 로그인만. IP/User-Agent/로그인 실패는 이번 범위 제외.
--
-- user_id 는 app_user(id) 를 참조하지만, 이력 보존이 목적이므로 비정규화(login_id/user_name)를
-- 함께 둔다 — 사용자가 이후 개명/삭제되어도 "당시" 이름 스냅샷이 남도록 한다.
-- 기존 테이블(issue_request 등)이 FK 를 쓰므로 동일하게 FK 를 둔다. 단, 사용자 삭제 시에도
-- 이력은 보존되어야 하므로 RESTRICT(기본) 가 아닌 운영 정합성 관점에서 app_user 는
-- 소프트삭제(status=CANCELED) 위주라 실제 DELETE 가 드물다. 그래도 안전하게 FK 를 둔다.
-- 전부 additive(신규 테이블 1개)라 기존 데이터/쿼리에 영향 없음.
-- prod 는 ddl-auto: validate 라 엔티티 매핑(@Column/@JoinColumn/@Index)과 아래 스키마가 정확히 일치해야 한다.
-- ============================================================

CREATE TABLE login_log (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    -- 로그인한 사용자(app_user.id). 비정규화 컬럼과 함께 보관.
    user_id    BIGINT NOT NULL,
    -- 조회 편의를 위한 비정규화 — 당시 로그인 아이디 스냅샷.
    login_id   VARCHAR(100) NOT NULL,
    -- 비정규화 — 당시 사용자 이름 스냅샷.
    user_name  VARCHAR(100) NOT NULL,
    -- 로그인 성공 시각. 엔티티에서 기록 시점 값으로 채운다(DEFAULT 는 안전망).
    login_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_login_log_user FOREIGN KEY (user_id) REFERENCES app_user(id),
    -- 사용자별 조회 / 최근순 정렬용 인덱스.
    INDEX idx_login_log_user (user_id),
    INDEX idx_login_log_login_at (login_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
