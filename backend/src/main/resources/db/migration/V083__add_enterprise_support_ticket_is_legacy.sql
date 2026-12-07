-- 기술지원 티켓 '이관' 표시. 티켓 도입 이전 기록을 묶어 발행한 티켓은 TRUE.
-- DEFAULT FALSE 라 기존 행(V082 이후 발행분)은 그대로 일반 티켓.
ALTER TABLE enterprise_support_ticket ADD COLUMN is_legacy BOOLEAN NOT NULL DEFAULT FALSE;
