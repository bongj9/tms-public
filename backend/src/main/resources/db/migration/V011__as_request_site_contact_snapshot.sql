ALTER TABLE as_request
  ADD COLUMN IF NOT EXISTS site_contact_name_snapshot VARCHAR(100) NULL AFTER fk_site_contact_id,
  ADD COLUMN IF NOT EXISTS site_contact_phone_snapshot VARCHAR(50) NULL AFTER site_contact_name_snapshot,
  ADD COLUMN IF NOT EXISTS site_contact_position_snapshot VARCHAR(100) NULL AFTER site_contact_phone_snapshot;

UPDATE as_request ar
LEFT JOIN site_contact sc ON sc.id = ar.fk_site_contact_id
SET
  ar.site_contact_name_snapshot = COALESCE(ar.site_contact_name_snapshot, sc.contact_name),
  ar.site_contact_phone_snapshot = COALESCE(ar.site_contact_phone_snapshot, sc.phone_number),
  ar.site_contact_position_snapshot = COALESCE(ar.site_contact_position_snapshot, sc.position)
WHERE ar.fk_site_contact_id IS NOT NULL;
