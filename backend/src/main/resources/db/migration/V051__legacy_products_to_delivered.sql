-- V051: 레거시 제품 상태 일괄 종결 처리
--
-- 배경:
--   신규 상태 머신은 QC대기(PENDING) → [QC완료 체크] → 배정대기(DELIVERY_PENDING)
--   → [기술지원팀 지정] → 납품중(IN_DELIVERY) → [완료 체크] → 납품완료(DELIVERED) 로 흐른다.
--   QC완료는 더 이상 상태(COMPLETED)가 아니라 액션이며, 신규 건은 COMPLETED 를 거치지 않고
--   PENDING 에서 곧장 DELIVERY_PENDING/IN_DELIVERY 로 전환된다.
--   따라서 이 마이그레이션 시점에 남아 있는 COMPLETED(구 검수완료, ~37k 레거시 import)와
--   DONE(구 '완료', enum 호환용으로만 보존)은 정의상 전부 과거 레거시 데이터다.
--
-- 처리:
--   레거시 COMPLETED/DONE 를 DELIVERED(납품완료, 최종 종결)로 일괄 전환한다.
--   QC대기 파이프라인/달력/대시보드가 레거시 더미로 오염되지 않게 하고,
--   "레거시 = 이미 납품 끝난 건" 이라는 의미를 상태로 일치시킨다.
--
-- 보존(건드리지 않음):
--   FAILED(불량), CANCELED(soft delete) 는 상태 머신 바깥의 종결 상태이므로 그대로 둔다.
--   PENDING/DELIVERY_PENDING/IN_DELIVERY/DELIVERED 등 신규 플로우 진행 중 데이터도 그대로 둔다.
UPDATE product
SET status = 'DELIVERED'
WHERE status IN ('COMPLETED', 'DONE');
