-- Teratec 기술지원(as_request)도 케이스로 묶는다. 표·번호(AUTO_INCREMENT)는 TeraEnt 와 같이 써서 #N 이 한 흐름으로 이어진다.
-- scope 로 어느 쪽 케이스인지 구분. 기존 행은 전부 TeraEnt(ENTERPRISE).
ALTER TABLE enterprise_support_ticket ADD COLUMN scope VARCHAR(16) NOT NULL DEFAULT 'ENTERPRISE';
ALTER TABLE as_request ADD COLUMN fk_ticket_id BIGINT NULL;
ALTER TABLE as_request ADD CONSTRAINT fk_asr_ticket FOREIGN KEY (fk_ticket_id) REFERENCES enterprise_support_ticket(id) ON DELETE SET NULL;
CREATE INDEX idx_asr_ticket ON as_request (fk_ticket_id);
