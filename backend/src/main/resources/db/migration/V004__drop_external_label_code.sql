-- external_label_code는 product_code와 동일한 값으로 중복 관리되던 컬럼
-- product_code가 라벨코드 겸 고유 식별자 역할을 하므로 제거
ALTER TABLE product DROP COLUMN external_label_code;
