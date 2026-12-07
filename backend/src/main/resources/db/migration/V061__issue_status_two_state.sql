-- ============================================================
-- 이슈관리 status 를 2단계(A안: 제품 특이사항 메모형)로 전환.
-- 기존 3단계 ENUM('OPEN','IN_PROGRESS','DONE') → 2단계 ENUM('OPEN','DONE').
--   * IssueStatus enum 에서 IN_PROGRESS 제거(OPEN=활성, DONE=해결로 표시만 변경).
--   * enum 이름(OPEN/DONE)은 유지 — 리스크 최소화.
-- prod 는 ddl-auto: validate 라 DB ENUM 정의가 엔티티(@Enumerated(EnumType.STRING)) 와
-- 정확히 일치해야 하므로 컬럼 정의를 ALTER 로 맞춘다.
--
-- 데이터 손실 주의: IN_PROGRESS 잔존 행이 있을 경우, 컬럼 ENUM 을 좁히기 전에
-- 반드시 OPEN(활성)으로 먼저 병합한다. 병합하지 않고 ENUM 을 좁히면 잘못된 값이
-- 빈 문자열('')로 강등되어 데이터가 깨진다.
-- ============================================================

-- 1) 잔존 IN_PROGRESS 행을 활성(OPEN)으로 병합.
UPDATE issue_request SET status = 'OPEN' WHERE status = 'IN_PROGRESS';

-- 2) status 컬럼을 2단계 ENUM 으로 좁힌다(엔티티 IssueStatus 와 정확히 일치).
ALTER TABLE issue_request
    MODIFY COLUMN status ENUM('OPEN','DONE') NOT NULL DEFAULT 'OPEN';
