-- 엔터프라이즈 자산 엑셀 업로드 원본 파일 보관.
-- 미리보기 시 원본 .xlsx 를 디스크(app.upload.enterprise-as-attachments-path/asset-imports)에 저장하고
-- 메타데이터를 이 테이블에 남긴다. 저장(commit)된 자산 행은 source_file_id 로 원본을 가리킨다.
-- NULL 허용 additive 변경이라 기존 데이터에 영향 없음(기존 자산은 source_file_id NULL).
-- 포트형 양식은 카드 하나의 MAC 여러 개를 ", " 로 이어 저장한다. 6포트 이상이면 100자를 넘어 255로 늘린다.
CREATE TABLE IF NOT EXISTS enterprise_asset_import_file (
  id BIGINT NOT NULL AUTO_INCREMENT,
  original_file_name VARCHAR(255) NOT NULL,
  stored_file_name VARCHAR(255) NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  content_type VARCHAR(100) NULL,
  file_size BIGINT NOT NULL,
  fk_uploaded_by_user_id BIGINT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_enterprise_asset_import_file_user FOREIGN KEY (fk_uploaded_by_user_id) REFERENCES app_user(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE enterprise_asset ADD COLUMN source_file_id BIGINT NULL;
ALTER TABLE enterprise_asset
  ADD CONSTRAINT fk_enterprise_asset_source_file FOREIGN KEY (source_file_id) REFERENCES enterprise_asset_import_file(id);


ALTER TABLE enterprise_asset_component MODIFY COLUMN mac_address VARCHAR(255) NULL;
