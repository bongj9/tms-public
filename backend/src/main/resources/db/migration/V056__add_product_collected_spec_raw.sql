-- 수집 사양 원본 txt(collectedSpecRaw) 보관 컬럼 추가.
-- 납품이력 서버 상세에서 드롭한 하드웨어 스펙 txt 의 "원본 전체 텍스트"를 그대로 저장해
-- 나중에 "원본 보기"로 다시 볼 수 있게 한다. 파싱 JSON(collected_spec, V055)과 별개의 raw 원문.
-- 원본 txt 는 보통 수 KB 지만 여유롭게 LONGTEXT. NULL 허용(backfill/데이터 손실 없음).
ALTER TABLE product
    ADD COLUMN collected_spec_raw LONGTEXT NULL;
