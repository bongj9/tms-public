-- 배송(택배) 납품 표시용 컬럼
--   * 기본 false. 기술지원팀 지정·납품중 단계를 건너뛰고 택배로 바로 납품완료(DELIVERED)된 건을 true 로 마킹.
--   * "배송 처리"(PATCH /api/products/group/ship-delivered) 로만 true 가 된다.
--   * UI: 납품완료 목록/상세에서 "배송" 구분 표시에 사용.
--   * NOT NULL DEFAULT FALSE — 기존 행은 모두 false 로 백필 (V032 is_additional 컨벤션 미러).
ALTER TABLE product
    ADD COLUMN delivered_by_shipping BOOLEAN NOT NULL DEFAULT FALSE;
