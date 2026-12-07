-- A/S 접수 개선 4(영업 정보) + 고객사 정보 개편.
-- 전부 additive(컬럼/테이블 추가) 변경이라 기존 데이터/쿼리에 영향이 없다.
--   1) customer 에 우리측 영업담당자(app_user) 연결 추가.
--   2) 고객사 소속 담당자(customer_contact) 신규 테이블 추가(SiteContact shape 참고, 소속만 customer).
--   3) as_request 에 영업담당자(app_user) + 선택한 고객사 담당자(customer_contact) 연결 추가.
-- prod 는 ddl-auto: validate 라 엔티티 매핑(@JoinColumn/@Index)과 아래 스키마가 정확히 일치해야 한다.

-- 1) customer.fk_sales_owner_user_id — 고객사별 우리측 영업담당자(nullable).
--    Product.salesOwner 와는 별개 의미(제품 영업주가 아니라 고객사 영업주). 컬럼명을 구분해 둔다.
ALTER TABLE customer
  ADD COLUMN fk_sales_owner_user_id BIGINT NULL,
  ADD CONSTRAINT fk_customer_sales_owner
    FOREIGN KEY (fk_sales_owner_user_id) REFERENCES app_user(id),
  ADD INDEX idx_customer_sales_owner (fk_sales_owner_user_id);

-- 2) customer_contact — 고객사(발주처/고객사) 소속 담당자. SiteContact 와 같은 형태지만 소속이 customer.
--    엔티티: CustomerContact (@ManyToOne customer, @Index idx_customer_contact_customer).
--    soft delete(고객사 status/legacy) 운영을 고려해 부모 삭제 시 CASCADE 가 아닌 RESTRICT 로 둔다.
--      → 담당자가 남아있는 고객사는 hard delete 가 FK 로 막혀 우발적 데이터 손실을 방지한다
--        (CustomerService.delete 는 이미 제품 사용 시 차단; 담당자도 같은 보호 레벨).
--    phone_number 는 고객사 담당자 특성상 미상일 수 있어 nullable 허용(SiteContact 는 NOT NULL 이지만 정책이 다름).
CREATE TABLE IF NOT EXISTS customer_contact (
  id              BIGINT NOT NULL AUTO_INCREMENT,
  fk_customer_id  BIGINT NOT NULL,
  contact_name    VARCHAR(100) NOT NULL,
  phone_number    VARCHAR(50)  NULL,
  position        VARCHAR(50)  NULL,
  created_at      DATETIME(6)  NOT NULL,
  updated_at      DATETIME(6)  NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_customer_contact_customer
    FOREIGN KEY (fk_customer_id) REFERENCES customer(id),
  INDEX idx_customer_contact_customer (fk_customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3) as_request 영업 정보 연결.
--    fk_sales_user_id        — AS 건의 영업담당자(app_user, nullable).
--    fk_customer_contact_id  — AS 접수 시 골라낸 고객사 담당자(nullable; 자유입력이면 null, 스냅샷이 진실).
ALTER TABLE as_request
  ADD COLUMN fk_sales_user_id BIGINT NULL,
  ADD COLUMN fk_customer_contact_id BIGINT NULL,
  ADD CONSTRAINT fk_as_sales_user
    FOREIGN KEY (fk_sales_user_id) REFERENCES app_user(id),
  ADD CONSTRAINT fk_as_customer_contact
    FOREIGN KEY (fk_customer_contact_id) REFERENCES customer_contact(id),
  ADD INDEX idx_as_sales_user (fk_sales_user_id),
  ADD INDEX idx_as_customer_contact (fk_customer_contact_id);
