ALTER TABLE services ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);

CREATE TRIGGER services_deactivate_guard BEFORE UPDATE OF active ON services
WHEN OLD.active = 1 AND NEW.active = 0 AND EXISTS (
  SELECT 1 FROM appointments WHERE business_id = OLD.business_id AND service_id = OLD.id
    AND status = 'confirmed' AND end_at > unixepoch('subsec') * 1000
)
BEGIN
  SELECT RAISE(ABORT, 'conflicting_appointments');
END;
