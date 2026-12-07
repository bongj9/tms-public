-- V026: 사전조립 엑셀 매핑 작업에 필요한 부품을 신규 명명 규칙(is_legacy=0)으로 등록.
-- 같은 의미의 legacy 부품(other 카테고리, fk_manufacturer_id NULL)이 일부 존재하지만,
-- 신규 시스템 등록 흐름에서 일관성을 유지하기 위해 신규 규칙으로 별도 추가한다.
--
-- 사용 ID:
--   Intel=14, Advantech=6, ASUS=3, Western Digital=26, Transcend=24,
--   Samsung=19, Broadcom=7, XFusion=27, Unknown=25
--
-- TERA 제조사는 마스터에 없어 함께 신규 등록한다.
-- idempotent: 같은 마이그레이션이 두 번 실행돼도 안전하도록 NOT EXISTS 가드 사용.

-- 1) 제조사 'TERA' 추가
INSERT INTO manufacturer (name, normalized_name)
SELECT 'TERA', 'TERA'
WHERE NOT EXISTS (SELECT 1 FROM manufacturer WHERE normalized_name = 'TERA');

-- 2) 신규 부품 등록 (각 행을 WHERE NOT EXISTS 로 가드)
INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'AXX1300TCRPS','AXX1300TCRPS','psu',14,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='AXX1300TCRPS' AND category='psu' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'AXXRMM4LITE2','AXXRMM4LITE2','other',14,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='AXXRMM4LITE2' AND category='other' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'AXXELVRAIL','AXXELVRAIL','other',14,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='AXXELVRAIL' AND category='other' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'FWA-3033 Rack Rail Kit','FWA-3033 RACK RAIL KIT','other',6,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='FWA-3033 RACK RAIL KIT' AND category='other' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'FWA-6170 Rack Rail Kit','FWA-6170 RACK RAIL KIT','other',6,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='FWA-6170 RACK RAIL KIT' AND category='other' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT '2288H V7 2U Rack Rail Kit','2288H V7 2U RACK RAIL KIT','other',27,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='2288H V7 2U RACK RAIL KIT' AND category='other' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'MINISASHD to SLIMSASX4 Cable','MINISASHD TO SLIMSASX4 CABLE','cable',NULL,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='MINISASHD TO SLIMSASX4 CABLE' AND category='cable' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'RS720-E11/12 NVMe Cable Kit','RS720-E11/12 NVME CABLE KIT','cable',3,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='RS720-E11/12 NVME CABLE KIT' AND category='cable' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'i3-12100','I3-12100','cpu',14,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='I3-12100' AND category='cpu' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT '1TB 3.5" SATA','1TB 3.5" SATA','hdd',26,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='1TB 3.5" SATA' AND category='hdd' AND fk_manufacturer_id=26 AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'Transcend M.2 SATA 120GB','TRANSCEND M.2 SATA 120GB','ssd',24,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='TRANSCEND M.2 SATA 120GB' AND category='ssd' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'PM893 960GB SATA','PM893 960GB SATA','ssd',19,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='PM893 960GB SATA' AND category='ssd' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'MegaRAID 9361-8i','MEGARAID 9361-8I','raid',7,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='MEGARAID 9361-8I' AND category='raid' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'MegaRAID 9540-8i','MEGARAID 9540-8I','raid',7,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='MEGARAID 9540-8I' AND category='raid' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT 'TERA 2U Server Platform 2288H V7 2U','TERA 2U SERVER PLATFORM 2288H V7 2U','platform',
       (SELECT id FROM manufacturer WHERE normalized_name='TERA' LIMIT 1),0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='TERA 2U SERVER PLATFORM 2288H V7 2U' AND category='platform' AND is_legacy=0);

INSERT INTO part (part_name, normalized_name, category, fk_manufacturer_id, is_legacy, created_at, updated_at)
SELECT '1G Copper SFP','1G COPPER SFP','gbic',25,0,NOW(6),NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM part WHERE normalized_name='1G COPPER SFP' AND category='gbic' AND is_legacy=0);
