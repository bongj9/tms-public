-- 대시보드/기간검색 가속용 ship_date 인덱스
--   * 대시보드 최근납품: WHERE ship_date IS NOT NULL ... ORDER BY ship_date DESC (DashboardService:171-173)
--   * 대시보드 월별/고객별 집계: WHERE ship_date >= :monthStart AND ship_date < :monthEnd (DashboardService:139-140)
--   * 제품 검색의 납품일 기간 필터(ProductQueryRepositoryImpl)
-- 기존엔 인덱스가 없어 product 풀스캔 + filesort 였다.
-- 단일 컬럼으로 둔다: 위 쿼리들의 status 조건은 'status <> FAILED' 부등호(선택도 낮음)라
-- (status, ship_date) 복합으로 두면 선두 컬럼이 범위조건이 되어 ship_date 정렬/범위를 못 살린다.
-- ship_date 단일 인덱스가 ORDER BY ship_date DESC 역스캔과 기간 범위 스캔을 직접 가속한다.
CREATE INDEX idx_product_ship_date ON product (ship_date);
