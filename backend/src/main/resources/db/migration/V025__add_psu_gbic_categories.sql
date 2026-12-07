-- V025: psu, gbic 카테고리 신설.
-- 기존 nic 카테고리에 모듈류(SFP/GBIC 트랜시버)와 NIC 카드가 섞여 가시성이 떨어졌고,
-- 파워 서플라이는 별도 카테고리가 없어 cable 안에 파워 케이블과 혼동되던 문제를 정리한다.
-- 같은 마이그레이션에서 nic 카테고리의 신규 규칙(is_legacy=0) 트랜시버를 gbic 으로 이동한다.
-- NIC 카드(AOC-*, MCX-*, I210T*, AXX10GB* 등)는 그대로 nic 에 남긴다.
--
-- idempotent: 같은 마이그레이션이 두 번 실행돼도 안전하도록 WHERE NOT EXISTS 사용.

-- 1) display_order 재배열 (gbic 자리 만들기 위해 mcp/riser/cable 한 칸씩 이동)
UPDATE part_category SET display_order = 11 WHERE code = 'mcp';
UPDATE part_category SET display_order = 12 WHERE code = 'riser';
UPDATE part_category SET display_order = 13 WHERE code = 'cable' AND deleted_at IS NULL;

-- 2) gbic 카테고리 추가 (nic 바로 뒤, display_order = 10)
INSERT INTO part_category (code, label, display_order, color_token, cable_subtype)
SELECT 'gbic', 'GBIC', 10, 'gbic', 0
WHERE NOT EXISTS (SELECT 1 FROM part_category WHERE code = 'gbic');

-- 3) psu 카테고리 추가 (cable 다음, display_order = 14)
INSERT INTO part_category (code, label, display_order, color_token, cable_subtype)
SELECT 'psu', 'PSU', 14, 'psu', 0
WHERE NOT EXISTS (SELECT 1 FROM part_category WHERE code = 'psu');

-- 4) 신규 규칙(is_legacy=0) nic 부품 중 SFP/GBIC 트랜시버를 gbic 으로 이동
UPDATE part
SET category = 'gbic'
WHERE category = 'nic'
  AND is_legacy = 0
  AND part_name IN (
    '10GBASE SFP+ SR',
    '25GBASE SFP28 SR',
    'Eoptolink 10G SR'
  );

-- 5) snapshot 일관성: 위에서 카테고리 바뀐 part 를 참조하는 행의 category_snapshot 도 함께 갱신
UPDATE product_part pp
JOIN part p ON p.id = pp.fk_part_id
SET pp.category_snapshot = p.category
WHERE pp.category_snapshot = 'nic' AND p.category = 'gbic';

UPDATE product_spec_template_part stp
JOIN part p ON p.id = stp.fk_part_id
SET stp.category_snapshot = p.category
WHERE stp.category_snapshot = 'nic' AND p.category = 'gbic';
