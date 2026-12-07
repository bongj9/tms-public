-- 수집 사양(collectedSpec) 저장 (B안)
-- 납품이력 서버 상세에서 하드웨어 스펙 txt 드롭 시, 프론트가 파싱한 사양 JSON 을
-- product 행에 verbatim 저장한다(백엔드는 파싱하지 않음). 식별 시리얼 경로와 별개로
-- collected_spec(JSON 문자열) + collected_spec_at(수집 시각) 두 컬럼만 추가.
-- 상태머신/담당자/QC 컬럼은 일절 건드리지 않는다(비파괴 확장).
ALTER TABLE product
    ADD COLUMN collected_spec TEXT NULL,
    ADD COLUMN collected_spec_at DATETIME NULL;
