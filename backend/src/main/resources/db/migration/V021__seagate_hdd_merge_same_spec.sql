-- V021 — Seagate HDD 같은 사양 통합 (모델 코드는 제거).
--
-- V020 에서 Seagate ST 모델 코드를 part_code 로 분리한 결과, 같은 (용량·인치·인터페이스)
-- 사양인데 모델 코드만 다른 행이 다수 존재 (예: '4TB 3.5" SATA' 9건). 운영상 부품 등록
-- 화면에서 너무 많은 옵션을 보여줘 선택이 어려움.
--
-- 정리 규칙:
--   * part_name 또는 part_code 에 '<숫자>K' (예: -10K, -15K) 가 들어간 행은 그대로 둔다.
--     이건 회전속도(10K=10000RPM, 15K=15000RPM) 표시라 같은 용량이라도 성능이 다른 별도 부품.
--   * 그 외 같은 part_name 행은 첫 번째(MIN id) 대표 행으로 통합:
--       1) 기존 product_part.fk_part_id 를 대표 id 로 재연결 (BOM 이력 보존)
--       2) 비-대표 행은 is_legacy=1 마킹 (검색·등록 옵션에서 빠짐, 데이터는 보존)
--       3) 대표 행의 part_code 는 NULL — 사양 통합 후 모델 식별 의미 없음
--       4) 대표 행의 normalized_name 은 UPPER(part_name) — uk_part_identity UNIQUE 회피용
--          접두 PIPE 표기는 V020 의 임시 형태였고 여기서 정상 표기로 복원

SET @seagate_id = (SELECT id FROM manufacturer WHERE normalized_name = 'SEAGATE');

-- 통합 대상 = part_code 가 NULL 이 아니고 '<숫자>K' 패턴이 아닌 활성 Seagate HDD 행.
-- 각 part_name 별 MIN(id) 를 대표로 결정.
CREATE TEMPORARY TABLE seagate_hdd_canonical (
    part_name VARCHAR(150) NOT NULL PRIMARY KEY,
    canonical_id BIGINT NOT NULL
) ENGINE=Memory;

INSERT INTO seagate_hdd_canonical (part_name, canonical_id)
SELECT part_name, MIN(id)
FROM part
WHERE fk_manufacturer_id = @seagate_id
  AND category = 'hdd'
  AND is_legacy = 0
  AND part_code IS NOT NULL
  AND part_code NOT REGEXP '[0-9]+K$'
GROUP BY part_name;

-- 1) product_part 의 부품 참조를 대표 id 로 일괄 재연결.
UPDATE product_part pp
JOIN part p ON pp.fk_part_id = p.id
JOIN seagate_hdd_canonical c ON c.part_name = p.part_name
SET pp.fk_part_id = c.canonical_id
WHERE p.fk_manufacturer_id = @seagate_id
  AND p.category = 'hdd'
  AND p.is_legacy = 0
  AND p.part_code IS NOT NULL
  AND p.part_code NOT REGEXP '[0-9]+K$'
  AND p.id <> c.canonical_id;

-- 2) 비-대표 행: normalized_name 을 충돌 없는 임시 키로 바꾸고 is_legacy=1.
--    (대표 행이 같은 part_name 으로 normalize 되는 step 4 에서 UNIQUE 충돌 회피).
UPDATE part p
JOIN seagate_hdd_canonical c ON c.part_name = p.part_name
SET p.normalized_name = CONCAT('MERGED|', p.id),
    p.is_legacy = 1
WHERE p.fk_manufacturer_id = @seagate_id
  AND p.category = 'hdd'
  AND p.is_legacy = 0
  AND p.part_code IS NOT NULL
  AND p.part_code NOT REGEXP '[0-9]+K$'
  AND p.id <> c.canonical_id;

-- 3) 대표 행: 모델 코드 제거, normalized_name 을 깔끔한 UPPER(part_name) 으로.
UPDATE part p
JOIN seagate_hdd_canonical c ON c.canonical_id = p.id
SET p.part_code = NULL,
    p.normalized_name = UPPER(TRIM(p.part_name));

DROP TEMPORARY TABLE seagate_hdd_canonical;
