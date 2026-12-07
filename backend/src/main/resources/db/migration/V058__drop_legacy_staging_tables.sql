-- 일회성 레거시 임포트/스테이징 테이블 정리.
-- 사전 확인(2026-06-18): 런타임 코드 참조 없음(매칭은 V014 주석/RENAME 뿐),
--   이 테이블들을 매핑한 JPA 엔티티 없음, 보존 테이블에서 들어오는 FK 없음.
-- _legacy_v010_* 는 attachment → request 내부 FK 가 있어 자식(attachment) 먼저 DROP.
-- 전부 IF EXISTS 로 멱등 처리(이미 없어도 안전).

DROP TABLE IF EXISTS _legacy_v010_enterprise_as_attachment;
DROP TABLE IF EXISTS _legacy_v010_enterprise_as_request;

DROP TABLE IF EXISTS legacy_bom_part_stage;
DROP TABLE IF EXISTS legacy_product_map;
DROP TABLE IF EXISTS legacy_part_map;
DROP TABLE IF EXISTS legacy_part_key_stats;
DROP TABLE IF EXISTS legacy_missing_bom_table;
DROP TABLE IF EXISTS legacy_customer_map;
