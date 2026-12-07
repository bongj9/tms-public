-- 기존 Teratec 기술지원 건마다 케이스 1개를 발행해 연결(이관 표시 is_legacy=1). 접수일 순으로 번호가 붙는다.
-- SQL 만으로 새 케이스 id 를 되찾으려고 project_name 에 임시 표식 'asr:<건 id>' 를 넣었다가 지운다.
-- as_request.status 는 RECEIVED/COMPLETED 뿐이라 CANCELED 조건은 방어용.
INSERT INTO enterprise_support_ticket (title, project_name, fk_created_by_user_id, created_at, updated_at, is_legacy, scope)
SELECT LEFT(a.issue_summary, 500), CONCAT('asr:', a.id), a.fk_created_by_user_id, a.created_at, a.created_at, 1, 'TERATEC'
FROM as_request a WHERE a.status <> 'CANCELED' AND a.fk_ticket_id IS NULL ORDER BY a.created_at, a.id;

UPDATE as_request a JOIN enterprise_support_ticket t ON t.scope = 'TERATEC' AND t.project_name = CONCAT('asr:', a.id)
SET a.fk_ticket_id = t.id;

UPDATE enterprise_support_ticket SET project_name = NULL WHERE scope = 'TERATEC' AND project_name LIKE 'asr:%';
