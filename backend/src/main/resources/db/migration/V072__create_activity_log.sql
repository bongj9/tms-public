-- ============================================================
-- 활동 기록(activity_log) 신규 스키마 — 핵심 액션 감사 로그.
-- 제품 등록/삭제/납품완료/배정, A/S·이슈 등록/상태변경/삭제 등 핵심 액션마다 한 행씩 적재하고,
-- ADMIN 전용 API 로 최근순 조회한다.
--
-- fk_actor_user_id 는 app_user(id) 를 참조하되 nullable — 비대화형 경로(TXT import 등
-- SecurityContext 가 없는 흐름)에서는 actor 가 비어 있을 수 있다.
-- action 은 VARCHAR 로 저장(@Enumerated STRING) 하므로 값 추가에 스키마 변경이 불필요하다.
-- 전부 additive(신규 테이블 1개)라 기존 데이터/쿼리에 영향 없음.
-- prod 는 ddl-auto: validate 라 엔티티 매핑(@Column/@JoinColumn/@Index)과 아래 스키마가 정확히 일치해야 한다.
-- ============================================================

CREATE TABLE activity_log (
    id                BIGINT AUTO_INCREMENT PRIMARY KEY,
    -- 행동 주체(app_user.id). 비대화형 경로에서는 NULL 허용.
    fk_actor_user_id  BIGINT NULL,
    -- 액션 종류(ActivityAction enum 이름).
    action            VARCHAR(40) NOT NULL,
    -- 대상 요약 한 줄(예: "제품 등록 — TS-2400 (가람정보기술)").
    summary           VARCHAR(500) NOT NULL,
    -- 클릭 시 이동 힌트(예: 'my_tasks'). NULL 허용.
    link_type         VARCHAR(40) NULL,
    -- 이동 참조키(예: productId/asId 문자열). NULL 허용.
    link_ref          VARCHAR(100) NULL,
    -- 기록 시각. 엔티티의 @CreationTimestamp 가 채운다(DEFAULT 는 안전망).
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_activity_log_actor FOREIGN KEY (fk_actor_user_id) REFERENCES app_user(id),
    -- 최근순 정렬 / 주체별 조회용 인덱스.
    INDEX idx_activity_log_created_at (created_at),
    INDEX idx_activity_log_actor (fk_actor_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
