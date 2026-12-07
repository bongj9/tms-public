-- 엔터프라이즈 A/S 접수 시 "대상 시스템(자산)을 모를 때" 자유 텍스트로 접수 가능하게 한다.
--   * fk_enterprise_asset_id 를 NULL 허용으로 완화 — 기존엔 NOT NULL 이라 자산 없이는 접수 불가했다.
--     기존 행은 모두 자산을 가지고 있으므로 데이터 손실/backfill 없음.
--   * free_asset_info 컬럼 추가 — 자산(시리얼/호스트명)을 특정 못 할 때 적는 자유 메모.
--     NULL 허용, 기존 행은 모두 NULL 로 시작(데이터 보존).
--   * FK 제약(fk_enterprise_asset_id REFERENCES enterprise_asset)은 그대로 유지된다. NULL 은 FK 검사 대상이
--     아니므로 컬럼만 NULL 허용으로 MODIFY 하면 충분하다(제약 재생성 불필요).
ALTER TABLE enterprise_as_request
    MODIFY COLUMN fk_enterprise_asset_id BIGINT NULL;

ALTER TABLE enterprise_as_request
    ADD COLUMN free_asset_info VARCHAR(255) NULL;
