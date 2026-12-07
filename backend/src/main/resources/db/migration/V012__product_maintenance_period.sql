ALTER TABLE product
  ADD COLUMN IF NOT EXISTS maintenance_period_months INT NULL AFTER ship_date,
  ADD COLUMN IF NOT EXISTS maintenance_end_date DATE NULL AFTER maintenance_period_months;

CREATE INDEX IF NOT EXISTS idx_product_maintenance_end ON product(maintenance_end_date);
