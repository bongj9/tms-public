-- V029: 신규 규칙(is_legacy=0)으로 등록된 HDD 부품 중 part_name 에 모델명이 포함된 항목을
-- "용량 폼팩터 인터페이스" 형식의 정규 이름으로 정리한다. 제조사는 fk_manufacturer_id 로 유지.
-- 같은 제조사 안에서 정규 이름이 중복되는 케이스는 그대로 모델명을 남겨둔다(추후 수동 정리 대상).
-- 모든 대상 부품의 product_part / spec_template_part 참조 수는 0이라 fk_part_id 이동 작업은 불필요.
--
-- idempotent: WHERE 조건에 현재 모델명 prefix 가 매칭될 때만 변경하므로 두 번 실행해도 안전.

-- ── Toshiba ──────────────────────────────────────────────────────────────
UPDATE part SET part_name = '500GB 3.5" SATA', normalized_name = '500GB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'DT01ACA050 500GB 3.5" SATA';

UPDATE part SET part_name = '3TB 3.5" SATA', normalized_name = '3TB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HDWD130-3 3TB 3.5" SATA';

-- ── Hitachi ──────────────────────────────────────────────────────────────
UPDATE part SET part_name = '4TB 3.5" SATA', normalized_name = '4TB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HDN726040ALE614 4TB 3.5" SATA';

UPDATE part SET part_name = '8TB 3.5" SATA', normalized_name = '8TB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HDN728080ALE604 8TB 3.5" SATA';

UPDATE part SET part_name = '160GB 3.5" SATA', normalized_name = '160GB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HDT721016SLA380 160GB 3.5" SATA';

UPDATE part SET part_name = '1TB 2.5" SATA', normalized_name = '1TB 2.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HTS721010A9E630 1TB 2.5" SATA';

-- ── Western Digital ──────────────────────────────────────────────────────
UPDATE part SET part_name = '147GB SAS', normalized_name = '147GB SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS153014VLS300 147GB SAS';

UPDATE part SET part_name = '300GB SAS', normalized_name = '300GB SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS156030VLS600 300GB SAS';

UPDATE part SET part_name = '450GB SAS', normalized_name = '450GB SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS156045VLS600 450GB SAS';

UPDATE part SET part_name = '600GB SAS', normalized_name = '600GB SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS156060VLS600 600GB SAS';

UPDATE part SET part_name = '2TB 3.5"', normalized_name = '2TB 3.5"'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS722T2TALA604 2TB 3.5"';

UPDATE part SET part_name = '6TB 3.5" SATA', normalized_name = '6TB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS726060ALE610 6TB 3.5" SATA';

UPDATE part SET part_name = '4TB 3.5" SAS', normalized_name = '4TB 3.5" SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS726T4TAL5204 4TB 3.5" SAS';

UPDATE part SET part_name = '6TB 3.5" SAS', normalized_name = '6TB 3.5" SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS726T6TAL5204 6TB 3.5" SAS';

UPDATE part SET part_name = '6TB 3.5"', normalized_name = '6TB 3.5"'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS726T6TALE6L4 6TB 3.5"';

UPDATE part SET part_name = '8TB 3.5" SAS', normalized_name = '8TB 3.5" SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'HUS728T8TAL5204 8TB 3.5" SAS';

UPDATE part SET part_name = '2TB SATA', normalized_name = '2TB SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WD20EZRZ-00Z5HB0 2TB SATA';

UPDATE part SET part_name = '2TB 2.5" SATA', normalized_name = '2TB 2.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WD20SPZX 2TB 2.5" SATA';

UPDATE part SET part_name = '3TB SATA', normalized_name = '3TB SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WD30EFRX 3TB SATA';

UPDATE part SET part_name = '14TB 3.5" SATA', normalized_name = '14TB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WUH721414ALE6L4 14TB 3.5" SATA';

UPDATE part SET part_name = '20TB 3.5" SAS', normalized_name = '20TB 3.5" SAS'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WUH722020BL5204 20TB 3.5" SAS';

UPDATE part SET part_name = '26TB 3.5" SATA', normalized_name = '26TB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WUH722626ALE6L4 26TB 3.5" SATA';

UPDATE part SET part_name = '10TB', normalized_name = '10TB'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WUS721010ALE6L4 10TB';

UPDATE part SET part_name = '8TB 3.5" SATA', normalized_name = '8TB 3.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'WUS721208BLE6L4 8TB 3.5" SATA';

-- ── IBM ──────────────────────────────────────────────────────────────────
UPDATE part SET part_name = '500GB 2.5" SATA', normalized_name = '500GB 2.5" SATA'
WHERE is_legacy=0 AND category='hdd' AND part_name = 'STAT 500GB 2.5" SATA';
