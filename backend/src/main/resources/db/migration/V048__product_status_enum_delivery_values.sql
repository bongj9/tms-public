-- product.status ENUM 에 5단계 상태 머신 신규 값(DELIVERY_PENDING/DELIVERED/DONE) 추가.
--
-- 배경(중요): status 는 V007 에서 ENUM('PENDING','COMPLETED','FAILED','CANCELED') 로 생성된
-- 네이티브 ENUM 이다. V046 이 5단계 상태를 도입하면서 "status 는 VARCHAR(30) 라 변경 불필요"
-- 라고 잘못 가정해 ENUM 을 확장하지 않았다. 그 결과 앱이 DELIVERY_PENDING/DELIVERED/DONE 를
-- 저장하려 하면 MariaDB 가 ENUM 에 없는 값이라 거부/절단되어 납품 단계 전환이 실제로 동작하지
-- 않았다(H2 단위테스트는 ENUM 을 재현하지 않아 미검출).
--
-- 조치: 기존 4개 값/순서를 그대로 보존한 채 신규 3개 값을 ENUM 끝에 append 한다. 기존 행의
-- status 값은 변하지 않으며(값 문자열 기준 저장), DEFAULT 'PENDING' 도 유지한다. 순수 additive.
-- prod 는 ddl-auto: validate 이므로 Product.status(@Enumerated(STRING)) 매핑과 일치해야 한다.
ALTER TABLE product
  MODIFY COLUMN status
    ENUM('PENDING','COMPLETED','FAILED','CANCELED','DELIVERY_PENDING','DELIVERED','DONE')
    NOT NULL DEFAULT 'PENDING';
