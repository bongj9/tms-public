-- ============================================================
-- A/S·이슈 작성자(등록한 사람) 컬럼 추가 + 활동 기록에서 백필.
--
-- 지금까지 A/S·이슈에는 담당자(fk_handler_user_id)만 있고 "누가 이 건을 올렸는지"가 없었다.
-- 특히 이슈는 등록 시 담당자를 고르면 그 사람이 handler 가 되는데 화면은 이를 "작성자"로
-- 표시하고 있어, 담당자를 지정한 건은 작성자가 실제와 달랐다.
--
-- 백필 근거: 접수·등록 시점에 activity_log 가 actor(로그인 사용자)와 link_ref(건 id)를 남긴다.
-- 따라서 activity_log 도입(V072, 2026-07-20) 이후 건은 여기서 작성자를 복원할 수 있다.
-- 그 이전 건은 작성자가 DB 어디에도 없어 NULL 로 남으며, 화면에서 직접 지정한다.
--
-- 같은 건에 기록이 여러 번 남아 있으면 MIN(id) = 가장 먼저 적재된 행을 실제 등록으로 본다
-- (id 가 AUTO_INCREMENT 라 삽입 순서와 같다).
-- link_ref 는 자유 문자열 컬럼이라 숫자가 아닌 값이 섞일 수 있어 REGEXP 로 걸러낸다.
--
-- 전부 additive(컬럼 2개 + FK/인덱스, NULL 허용)라 기존 데이터/쿼리에 영향 없음.
-- prod 는 ddl-auto: validate 라 엔티티 매핑과 아래 스키마가 정확히 일치해야 한다.
-- ============================================================

ALTER TABLE as_request
    ADD COLUMN fk_created_by_user_id BIGINT NULL COMMENT '작성자(이 건을 접수한 app_user.id). 담당자와 별개',
    ADD CONSTRAINT fk_as_request_created_by FOREIGN KEY (fk_created_by_user_id) REFERENCES app_user(id),
    ADD INDEX idx_as_request_created_by (fk_created_by_user_id);

ALTER TABLE issue_request
    ADD COLUMN fk_created_by_user_id BIGINT NULL COMMENT '작성자(이 건을 등록한 app_user.id). 담당자와 별개',
    ADD CONSTRAINT fk_issue_request_created_by FOREIGN KEY (fk_created_by_user_id) REFERENCES app_user(id),
    ADD INDEX idx_issue_request_created_by (fk_created_by_user_id);

-- A/S 백필 — AS_CREATED 기록의 actor 를 작성자로.
UPDATE as_request a
JOIN (
    SELECT CAST(link_ref AS UNSIGNED) AS target_id, MIN(id) AS first_log_id
    FROM activity_log
    WHERE action = 'AS_CREATED'
      AND link_ref REGEXP '^[0-9]+$'
    GROUP BY link_ref
) f ON f.target_id = a.id
JOIN activity_log l ON l.id = f.first_log_id
SET a.fk_created_by_user_id = l.fk_actor_user_id
WHERE a.fk_created_by_user_id IS NULL
  AND l.fk_actor_user_id IS NOT NULL;

-- 이슈 백필 — ISSUE_CREATED 기록의 actor 를 작성자로.
UPDATE issue_request i
JOIN (
    SELECT CAST(link_ref AS UNSIGNED) AS target_id, MIN(id) AS first_log_id
    FROM activity_log
    WHERE action = 'ISSUE_CREATED'
      AND link_ref REGEXP '^[0-9]+$'
    GROUP BY link_ref
) f ON f.target_id = i.id
JOIN activity_log l ON l.id = f.first_log_id
SET i.fk_created_by_user_id = l.fk_actor_user_id
WHERE i.fk_created_by_user_id IS NULL
  AND l.fk_actor_user_id IS NOT NULL;
