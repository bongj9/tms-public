-- V022 — 누락 컬럼(`is_legacy`) 을 마이그레이션으로 명시.
--
-- Part / Customer 엔티티는 boolean legacy 필드를 `@Column(name="is_legacy", nullable=false)` 로
-- 매핑하고 있었지만, 어떤 Flyway 마이그레이션에도 이 컬럼 추가 DDL 이 없어 그동안 운영 DB 는
-- Hibernate `ddl-auto: update` 가 자동으로 만들어 운영해 왔다. prod 프로파일을 `validate` 로
-- 전환하려면 entity 가 기대하는 컬럼이 마이그레이션에 확정돼야 한다.
--
-- 운영 DB 에는 이미 컬럼이 있으므로 `ADD COLUMN IF NOT EXISTS` 로 idempotent 보장.
-- 신규 환경에서는 V017 의 INSERT 가 이 컬럼을 참조하기 전에 컬럼이 생기도록 V022 가 아닌
-- 더 앞 단계로 옮기는 게 정공법이지만, baseline-version 이 운영에선 17 이라 V022 로 두는 게
-- 안전하다. 신규 환경(baseline=0)에서는 V017 이 컬럼 없이 실패하므로, 신규 환경은 별도로
-- V001~V017 사이에 ALTER 를 추가하거나 V022 를 V016 직후로 옮기는 운영 매뉴얼 필요.
-- 베타 단계에서는 운영 환경 보호가 우선이므로 V022 위치를 유지한다.

ALTER TABLE part
  ADD COLUMN IF NOT EXISTS is_legacy TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE customer
  ADD COLUMN IF NOT EXISTS is_legacy TINYINT(1) NOT NULL DEFAULT 0;
