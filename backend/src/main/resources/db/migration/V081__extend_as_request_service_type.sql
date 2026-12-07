-- 기술지원 처리 유형 확장: 일반대응(GENERAL, 메일·전화·원격접속 등) 추가.
-- 기존 값(INBOUND, FIELD_VISIT)은 그대로 보존. enterprise_as_request.service_type 은 VARCHAR(30) 이라 변경 불필요.
ALTER TABLE as_request
    MODIFY COLUMN service_type ENUM('INBOUND','FIELD_VISIT','GENERAL') NOT NULL;
