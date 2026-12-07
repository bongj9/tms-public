-- 제품 조립 시점(assembled_at) 컬럼 추가.
-- 엔티티: Product.assembledAt (@Column(name = "assembled_at"), nullable)
-- qc_confirmed_at(=qcConfirmedAt) 과 동일한 매핑 방식의 미러. 상태(ProductStatus)와 무관한 독립 마일스톤.
-- assembleUser 가 지정될 때 함께 now() 로 기록되고, 조립자 해제 시 NULL 로 비워진다.
-- nullable 이라 기존 행은 NULL 로 남는다(backfill 없음 — "조립 시점 미상" 의미).
-- prod ddl-auto=validate ↔ 엔티티 정합을 위해 append-only 로 추가(V053 다음).
ALTER TABLE product ADD COLUMN assembled_at DATETIME NULL;
