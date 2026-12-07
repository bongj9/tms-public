-- V019 — part.category / product_part.category_snapshot 의 MySQL ENUM 컬럼을
-- VARCHAR(30) 으로 완화 + 카테고리 값 표기를 소문자로 통일.
--
-- 1) 컬럼 타입 변경 (마스터 테이블에서 신규 카테고리를 자유롭게 추가하려면 ENUM 으로
--    값을 고정해 둘 수 없다). 데이터는 그대로 보존된다.
-- 2) 값 정규화: 기존 enum 시절 대문자('CPU','RAM',...) 로 들어간 행들을 소문자로 통일.
--    프론트엔드의 ComponentCategory 가 'cpu'/'ram' 같은 소문자라 같은 표기로 맞춘다.
-- 3) part_category 마스터의 code 도 함께 소문자로 정렬해 두 컬럼이 1:1 매칭되게 한다.

ALTER TABLE part
    MODIFY COLUMN category VARCHAR(30) NOT NULL;

ALTER TABLE product_part
    MODIFY COLUMN category_snapshot VARCHAR(30) NOT NULL;

UPDATE part            SET category          = LOWER(category)          WHERE category          IS NOT NULL;
UPDATE product_part    SET category_snapshot = LOWER(category_snapshot) WHERE category_snapshot IS NOT NULL;
UPDATE part_category   SET code              = LOWER(code)              WHERE code              IS NOT NULL;
