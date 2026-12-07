-- ============================================================
-- Phase 2: A/S 워크플로우 개편 (Backward-Compatible)
-- 원칙:
--   1. 기존 컬럼 (issue_summary, memo, handled_by_id, handled_by_name,
--      received_at, resolved_at, status) 전부 유지
--   2. 새 컬럼 전부 NULL 허용
--   3. resolved_at 은 DATE → DATETIME 승격 (시간 정밀도 향상, 기존 DATE값 00:00:00 자동 캐스팅)
-- ============================================================

-- 1. as_request 테이블: 신규 컬럼 추가
ALTER TABLE `as_request`
  ADD COLUMN `service_type`       VARCHAR(30)  NULL COMMENT '처리 유형 (INBOUND/FIELD_VISIT)' AFTER `status`,
  ADD COLUMN `site_contact_id`    BIGINT       NULL COMMENT '현장 담당자 FK' AFTER `service_type`,
  ADD COLUMN `inbound_at`         DATETIME     NULL COMMENT '장비 입고 시각 (INBOUND)' AFTER `received_at`,
  ADD COLUMN `visit_date`         DATE         NULL COMMENT '현장 방문 날짜 (FIELD_VISIT)' AFTER `inbound_at`,
  ADD COLUMN `work_report`        TEXT         NULL COMMENT '엔지니어 조치 상세 보고서' AFTER `memo`,
  ADD CONSTRAINT `fk_as_site_contact` FOREIGN KEY (`site_contact_id`) REFERENCES `site_contact`(`id`),
  ADD INDEX `idx_as_service_type`  (`service_type`),
  ADD INDEX `idx_as_site_contact`  (`site_contact_id`);

-- 2. resolved_at DATE → DATETIME 승격 (기존 DATE 값은 시간 00:00:00으로 자동 변환됨)
ALTER TABLE `as_request`
  MODIFY COLUMN `resolved_at` DATETIME NULL;
