-- 납품(product) 추가 담당자(여러 명) 조인 테이블.
-- 주 담당자(product.fk_delivered_by_user_id = "맨 처음 담당자")는 그대로 두고,
-- 함께 납품에 참여한 등록 직원(app_user)을 다중으로 연결한다.
-- A/S 추가 담당자(as_request_handlers, V044)와 동일한 구조의 미러 설계다.
-- 엔티티: Product.additionalDeliveryAssignees (@ManyToMany, @JoinTable name="product_delivery_assignees")
--   joinColumn        = fk_product_id   -> product(id)
--   inverseJoinColumn = fk_app_user_id  -> app_user(id)
-- 복합 PK(두 컬럼)로 같은 (제품, 직원) 쌍의 중복 연결을 방지한다(엔티티의 Set 의미와 일치).
-- 기존 데이터/쿼리에 영향 없는 additive 변경(신규 테이블만 생성).
CREATE TABLE IF NOT EXISTS product_delivery_assignees (
  fk_product_id  BIGINT NOT NULL,
  fk_app_user_id BIGINT NOT NULL,
  PRIMARY KEY (fk_product_id, fk_app_user_id),
  -- 제품 삭제(=hard delete) 시 연결도 함께 정리(부모 product 가 사라지면 추가 담당자 연결은 무의미).
  -- 운영의 일반 삭제는 status=CANCELED soft delete 라 이 CASCADE 는 실제 hard delete 경로에서만 동작한다.
  CONSTRAINT fk_pda_product
    FOREIGN KEY (fk_product_id) REFERENCES product(id)
    ON DELETE CASCADE,
  -- 직원 삭제는 운영상 제약. 연결이 남아있는 직원은 막아 데이터 정합성을 지킨다(RESTRICT 기본).
  CONSTRAINT fk_pda_user
    FOREIGN KEY (fk_app_user_id) REFERENCES app_user(id),
  -- 엔티티 @JoinTable 의 인덱스 선언과 정합. PK 가 (product, user) 라 user 단독 조회용 보조 인덱스를 추가.
  INDEX idx_pda_product (fk_product_id),
  INDEX idx_pda_user (fk_app_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
