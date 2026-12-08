ALTER TABLE business_settings ADD COLUMN simultaneous_barbers INTEGER
  CHECK (simultaneous_barbers IS NULL OR (capacity_mode = 'resource' AND simultaneous_barbers > 0));

CREATE INDEX confirmed_business_start ON appointments (business_id, start_at) WHERE status = 'confirmed';

-- Un puesto compartido permite reservar sin dar de alta personas ficticias.
CREATE TRIGGER pooled_station AFTER UPDATE OF simultaneous_barbers ON business_settings
WHEN NEW.simultaneous_barbers IS NOT NULL
BEGIN
  INSERT INTO resources (id,business_id,name,kind)
  VALUES ('pool:' || NEW.business_id, NEW.business_id, 'Equipo de turno', 'station')
  ON CONFLICT (id) DO NOTHING;
END;

CREATE TRIGGER pooled_settings_guard BEFORE UPDATE OF simultaneous_barbers, capacity_mode ON business_settings
WHEN NEW.simultaneous_barbers IS NOT NULL AND EXISTS (
  SELECT 1 FROM appointments a WHERE a.business_id = NEW.business_id AND a.status = 'confirmed'
    AND a.end_at > unixepoch('subsec') * 1000 AND (
      SELECT count(*) FROM appointments b WHERE b.business_id = a.business_id AND b.status = 'confirmed'
        AND b.start_at <= max(a.start_at, unixepoch('subsec') * 1000)
        AND b.end_at > max(a.start_at, unixepoch('subsec') * 1000)
    ) > NEW.simultaneous_barbers
)
BEGIN
  SELECT RAISE(ABORT, 'conflicting_appointments');
END;

CREATE TRIGGER pooled_to_named BEFORE UPDATE OF simultaneous_barbers, capacity_mode ON business_settings
WHEN (OLD.simultaneous_barbers IS NOT NULL OR OLD.capacity_mode <> NEW.capacity_mode) AND NEW.simultaneous_barbers IS NULL AND NEW.capacity_mode = 'resource'
  AND EXISTS (SELECT 1 FROM appointments WHERE business_id = NEW.business_id AND status = 'confirmed'
    AND resource_id = 'pool:' || NEW.business_id AND end_at > unixepoch('subsec') * 1000)
BEGIN
  SELECT RAISE(ABORT, 'conflicting_appointments');
END;

DROP TRIGGER appointments_overlap_insert;
CREATE TRIGGER appointments_overlap_insert BEFORE INSERT ON appointments
WHEN NEW.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM appointments a WHERE a.business_id = NEW.business_id AND a.status = 'confirmed'
    AND a.start_at < NEW.end_at AND a.end_at > NEW.start_at
    AND (a.customer_id = NEW.customer_id OR (a.resource_id = NEW.resource_id AND NOT (
      NEW.resource_id = 'pool:' || NEW.business_id AND EXISTS (
        SELECT 1 FROM business_settings WHERE business_id = NEW.business_id AND simultaneous_barbers IS NOT NULL))))
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

-- El máximo solo puede aumentar cuando empieza una cita; los extremos son semiabiertos.
CREATE TRIGGER pooled_limit_insert AFTER INSERT ON appointments
WHEN NEW.status = 'confirmed' AND (SELECT simultaneous_barbers FROM business_settings WHERE business_id = NEW.business_id) IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM appointments a WHERE a.business_id = NEW.business_id AND a.status = 'confirmed'
      AND a.start_at >= NEW.start_at AND a.start_at < NEW.end_at AND (
        SELECT count(*) FROM appointments b WHERE b.business_id = NEW.business_id AND b.status = 'confirmed'
          AND b.start_at <= a.start_at AND b.end_at > a.start_at
      ) > (SELECT simultaneous_barbers FROM business_settings WHERE business_id = NEW.business_id)
  )
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

DROP TRIGGER appointments_overlap_update;
CREATE TRIGGER appointments_overlap_update BEFORE UPDATE ON appointments
WHEN NEW.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM appointments a WHERE a.business_id = NEW.business_id AND a.status = 'confirmed'
    AND a.start_at < NEW.end_at AND a.end_at > NEW.start_at AND a.id <> OLD.id
    AND (a.customer_id = NEW.customer_id OR (a.resource_id = NEW.resource_id AND NOT (
      NEW.resource_id = 'pool:' || NEW.business_id AND EXISTS (
        SELECT 1 FROM business_settings WHERE business_id = NEW.business_id AND simultaneous_barbers IS NOT NULL))))
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

-- El máximo solo puede aumentar cuando empieza una cita; los extremos son semiabiertos.
CREATE TRIGGER pooled_limit_update AFTER UPDATE ON appointments
WHEN NEW.status = 'confirmed' AND (SELECT simultaneous_barbers FROM business_settings WHERE business_id = NEW.business_id) IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM appointments a WHERE a.business_id = NEW.business_id AND a.status = 'confirmed'
      AND a.start_at >= NEW.start_at AND a.start_at < NEW.end_at AND (
        SELECT count(*) FROM appointments b WHERE b.business_id = NEW.business_id AND b.status = 'confirmed'
          AND b.start_at <= a.start_at AND b.end_at > a.start_at
      ) > (SELECT simultaneous_barbers FROM business_settings WHERE business_id = NEW.business_id)
  )
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

