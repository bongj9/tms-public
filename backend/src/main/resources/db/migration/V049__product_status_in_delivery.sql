-- product.status ENUM 에 '납품중'(IN_DELIVERY) 신규 값 추가.
--
-- 상태 흐름 개편: 납품대기(DELIVERY_PENDING) → [기술지원팀 담당자 지정] → 납품중(IN_DELIVERY)
--                 → [담당자 완료 체크] → 납품완료(DELIVERED, 최종). 구 '완료'(DONE)는 흐름에서
-- 제거됐으나 enum 값은 레거시 호환을 위해 그대로 둔다.
--
-- V048 의 7개 값을 보존하고 IN_DELIVERY 1개만 끝에 append(순수 additive, 기존 행/순서/DEFAULT 불변).
-- prod 는 ddl-auto: validate 이므로 Product.status(@Enumerated(STRING)) 매핑과 일치해야 한다.
ALTER TABLE product
  MODIFY COLUMN status
    ENUM('PENDING','COMPLETED','FAILED','CANCELED','DELIVERY_PENDING','DELIVERED','DONE','IN_DELIVERY')
    NOT NULL DEFAULT 'PENDING';
