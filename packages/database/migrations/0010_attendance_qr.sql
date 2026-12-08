CREATE TABLE attendance_qr (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  appointment_id TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  stamped INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (business_id,customer_id) REFERENCES customers(business_id,id),
  FOREIGN KEY (business_id,service_id) REFERENCES services(business_id,id),
  FOREIGN KEY (business_id,appointment_id) REFERENCES appointments(business_id,id)
) STRICT;
CREATE UNIQUE INDEX attendance_qr_pending ON attendance_qr (business_id,customer_id,service_id) WHERE used_at IS NULL;

CREATE TRIGGER attendance_qr_record AFTER UPDATE OF used_at ON attendance_qr
WHEN OLD.used_at IS NULL AND NEW.used_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'attendance_changed') WHERE NEW.appointment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM appointments WHERE id=NEW.appointment_id AND business_id=NEW.business_id
      AND customer_id=NEW.customer_id AND service_id=NEW.service_id AND status='confirmed' AND start_at<=NEW.used_at
  );
  UPDATE appointments SET status='completed',updated_at=NEW.used_at
    WHERE id=NEW.appointment_id AND business_id=NEW.business_id;
  INSERT INTO appointment_events (id,business_id,appointment_id,event_type,actor_type,created_at)
    SELECT NEW.id,NEW.business_id,NEW.appointment_id,'completed','customer',NEW.used_at
    WHERE NEW.appointment_id IS NOT NULL;

  INSERT INTO visits (id,business_id,customer_id,service_id,appointment_id,occurred_at,idempotency_key,created_at)
    VALUES (NEW.id,NEW.business_id,NEW.customer_id,NEW.service_id,NEW.appointment_id,NEW.used_at,'attendance:'||NEW.id,NEW.used_at);

  INSERT INTO loyalty_claims (business_id,visit_id,token_hash,expires_at)
  SELECT NEW.business_id,NEW.id,NEW.token_hash,NEW.expires_at
  FROM loyalty_programs p JOIN business_modules m USING(business_id) JOIN loyalty_program_services s USING(business_id)
  WHERE p.business_id=NEW.business_id AND p.enabled=1 AND m.module_key='loyalty' AND m.enabled=1
    AND s.service_id=NEW.service_id AND s.program_version_id=coalesce(
      (SELECT program_version_id FROM loyalty_cycles WHERE business_id=NEW.business_id AND customer_id=NEW.customer_id AND status='open'),
      (SELECT id FROM loyalty_program_versions WHERE business_id=NEW.business_id ORDER BY version DESC LIMIT 1));
  UPDATE loyalty_claims SET claimed_at=NEW.used_at WHERE business_id=NEW.business_id AND visit_id=NEW.id;
  UPDATE attendance_qr SET stamped=1 WHERE id=NEW.id AND EXISTS (
    SELECT 1 FROM loyalty_transactions WHERE business_id=NEW.business_id AND visit_id=NEW.id
  );
END;
