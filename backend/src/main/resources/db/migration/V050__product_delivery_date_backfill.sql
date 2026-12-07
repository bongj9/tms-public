-- 생산일/납품일 분리: 기존 데이터 백필.
--
-- 배경: ship_date 는 이제 "생산일" 라벨로, delivery_scheduled_date 가 진짜 "납품일"로 승격된다.
-- delivery_scheduled_date 컬럼은 V031(5단계 상태 머신)에서 이미 추가·인덱싱돼 있으므로
-- 스키마 변경 없이 데이터만 채운다.
--
-- 과거 행은 delivery_scheduled_date 가 NULL 인 경우가 많다(납품 담당자 미지정 단계 등).
-- 이런 행은 생산일(ship_date)을 납품일 기본값으로 백필해, 납품일 기준 집계/검색에서 누락되지 않게 한다.
-- 이미 값이 있는 행(assign-delivery 로 채워진 행 등)은 건드리지 않는다.
UPDATE product
   SET delivery_scheduled_date = ship_date
 WHERE delivery_scheduled_date IS NULL;
