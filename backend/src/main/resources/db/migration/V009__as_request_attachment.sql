CREATE TABLE IF NOT EXISTS as_request_attachment (
  id BIGINT NOT NULL AUTO_INCREMENT,
  fk_as_request_id BIGINT NOT NULL,
  fk_uploaded_by_user_id BIGINT NULL,
  original_file_name VARCHAR(255) NOT NULL,
  stored_file_name VARCHAR(255) NOT NULL,
  content_type VARCHAR(100) NOT NULL,
  file_size BIGINT NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_as_attachment_request
    FOREIGN KEY (fk_as_request_id) REFERENCES as_request(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_as_attachment_uploaded_by
    FOREIGN KEY (fk_uploaded_by_user_id) REFERENCES app_user(id)
);

CREATE INDEX idx_as_attachment_request ON as_request_attachment(fk_as_request_id);
CREATE INDEX idx_as_attachment_created ON as_request_attachment(created_at);
