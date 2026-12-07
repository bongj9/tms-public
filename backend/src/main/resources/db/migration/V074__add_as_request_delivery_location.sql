-- A/S 접수 당시의 납품 위치 스냅샷.
-- 제품에 등록된 납품 사이트가 있으면 접수 시 자동으로 채우고,
-- 사이트가 없는 서버는 접수자가 직접 입력한 위치를 보존한다.
-- 기존 A/S 는 NULL 로 남기며, 조회 시 연결 제품의 납품 사이트로 하위 호환 표시한다.
ALTER TABLE as_request
    ADD COLUMN delivery_location_snapshot VARCHAR(200) NULL
    AFTER free_product_info;
