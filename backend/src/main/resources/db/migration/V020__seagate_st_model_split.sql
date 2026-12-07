-- V020 — Seagate 부품의 ST 모델 코드를 part_name 에서 분리해 part_code 로 옮긴다.
-- 화면 표시에서 'ST500LM034 500GB 2.5" SATA' → '500GB 2.5" SATA' 처럼 용량·폼팩터·인터페이스만
-- 노출되도록. 검색은 part_code(ST...) + part_name(용량/폼팩터/인터페이스) + manufacturer(Seagate)
-- 셋 다를 매칭 대상으로 잡고 있으므로 동일 키워드 검색은 그대로 동작한다.
--
-- 같은 사양의 행이 여러 개라 part_name 만으로는 uk_part_identity(fk_manufacturer_id,
-- normalized_name, category) UNIQUE 가 깨진다. 그래서 normalized_name 을
-- '<UPPER(part_name)>|<part_code>' 형태로 재계산해서 모델 코드가 다르면 정규화명도 다르도록.

SET @seagate_id = (SELECT id FROM manufacturer WHERE normalized_name = 'SEAGATE');

-- 1) ST 다음 영숫자 모델 코드(예: ST500LM034) 를 part_code 로 추출.
--    'ST 2TB 2.5"' 처럼 ST 다음에 공백만 있는 prefix 케이스는 part_code 변경 없음(NULL 유지).
UPDATE part
SET part_code = REGEXP_REPLACE(part_name, '^(ST[A-Z0-9]+) .*$', '\\1')
WHERE fk_manufacturer_id = @seagate_id
  AND is_legacy = 0
  AND part_name REGEXP '^ST[A-Z0-9]+ ';

-- 2) part_name 에서 ST 모델 코드 또는 prefix 'ST ' 제거.
UPDATE part
SET part_name = CASE
    WHEN part_name REGEXP '^ST[A-Z0-9]+ ' THEN REGEXP_REPLACE(part_name, '^ST[A-Z0-9]+ +', '')
    WHEN part_name REGEXP '^ST '         THEN REGEXP_REPLACE(part_name, '^ST +', '')
    ELSE part_name
END
WHERE fk_manufacturer_id = @seagate_id
  AND is_legacy = 0
  AND (part_name REGEXP '^ST[A-Z0-9]+ ' OR part_name REGEXP '^ST ');

-- 3) normalized_name 을 part_code 포함 형태로 재계산.
--    같은 사양(예: 4TB 3.5" SATA) 행이 9개여도 part_code 가 다르면 정규화명도 달라져
--    uk_part_identity UNIQUE 를 만족한다.
UPDATE part
SET normalized_name = UPPER(TRIM(CONCAT_WS('|', part_name, COALESCE(part_code, ''))))
WHERE fk_manufacturer_id = @seagate_id
  AND is_legacy = 0;
