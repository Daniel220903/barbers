ALTER TABLE business_settings ADD COLUMN capacity_mode TEXT NOT NULL DEFAULT 'resource'
  CHECK (capacity_mode IN ('single', 'resource'));

INSERT INTO business_settings (business_id, slot_minutes, min_notice_minutes, max_advance_days, change_notice_minutes, capacity_mode)
SELECT id, 15, 60, 30, 120, 'single' FROM businesses WHERE slug = 'boxers-zona-real'
ON CONFLICT DO NOTHING;

CREATE TRIGGER schedule_version_guard BEFORE UPDATE OF schedule_version ON business_settings
WHEN NEW.schedule_version <> OLD.schedule_version + 1
BEGIN
  SELECT RAISE(ABORT, 'schedule_changed');
END;

CREATE TRIGGER single_capacity_mode BEFORE UPDATE OF capacity_mode ON business_settings
WHEN NEW.capacity_mode = 'single' AND OLD.capacity_mode <> 'single' AND EXISTS (
  SELECT 1 FROM appointments a JOIN appointments b ON a.business_id = b.business_id AND a.id < b.id
  WHERE a.business_id = NEW.business_id AND a.status = 'confirmed' AND b.status = 'confirmed'
    AND a.start_at < b.end_at AND b.start_at < a.end_at
    AND min(a.end_at,b.end_at) > unixepoch() * 1000
)
BEGIN
  SELECT RAISE(ABORT, 'conflicting_appointments');
END;

CREATE TRIGGER single_capacity_insert BEFORE INSERT ON appointments
WHEN NEW.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM business_settings WHERE business_id = NEW.business_id AND capacity_mode = 'single'
) AND EXISTS (
  SELECT 1 FROM appointments a WHERE a.business_id = NEW.business_id AND a.status = 'confirmed'
    AND a.start_at < NEW.end_at AND a.end_at > NEW.start_at 
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER appointments_version_insert AFTER INSERT ON appointments
BEGIN
  UPDATE business_settings SET schedule_version = schedule_version + 1 WHERE business_id = NEW.business_id;
END;

CREATE TRIGGER single_capacity_update BEFORE UPDATE ON appointments
WHEN NEW.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM business_settings WHERE business_id = NEW.business_id AND capacity_mode = 'single'
) AND EXISTS (
  SELECT 1 FROM appointments a WHERE a.business_id = NEW.business_id AND a.status = 'confirmed'
    AND a.start_at < NEW.end_at AND a.end_at > NEW.start_at AND a.id <> OLD.id
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER appointments_version_update AFTER UPDATE ON appointments
BEGIN
  UPDATE business_settings SET schedule_version = schedule_version + 1 WHERE business_id = NEW.business_id;
END;
