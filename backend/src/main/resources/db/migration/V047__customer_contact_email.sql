-- 고객사 소속 담당자(customer_contact)에 이메일 컬럼 추가.
-- additive(nullable 컬럼 추가) 변경이라 기존 데이터/쿼리에 영향이 없다.
-- 이메일은 필수가 아니다(선택 입력) — 미상이거나 전화만 아는 담당자가 많아 nullable 로 둔다.
-- 추후 A/S 접수 메일 알림(고객사 담당자에게 접수/진행 상태 통지) 등에 활용할 수 있도록 미리 확보한다.
-- prod 는 ddl-auto: validate 라 엔티티 매핑(@Column email, length=150)과 아래 스키마가 정확히 일치해야 한다.
ALTER TABLE customer_contact
  ADD COLUMN email VARCHAR(150) NULL;
