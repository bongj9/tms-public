-- 직접납품(direct delivery) 표시용 컬럼
--   * 기본 false. true 면 시스템 시리얼넘버(system_serial_no)와 라벨(product_code)을 갖지 않는다.
--   * 라벨(product_code)이 없으면 QC 문서 드롭이 타깃을 못 잡으므로 시리얼이 원천 차단된다(QC 대상 아님).
--   * NOT NULL DEFAULT FALSE — 기존 행은 모두 false 로 백필.
--   * is_additional(V032) 매핑 컨벤션(BOOLEAN NOT NULL DEFAULT FALSE)을 그대로 미러.
ALTER TABLE product
    ADD COLUMN is_direct_delivery BOOLEAN NOT NULL DEFAULT FALSE;
