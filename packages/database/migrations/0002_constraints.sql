CREATE TRIGGER appointments_overlap_insert
BEFORE INSERT ON appointments
WHEN NEW.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM appointments AS existing
  WHERE existing.business_id = NEW.business_id
    AND existing.status = 'confirmed'
    AND (existing.resource_id = NEW.resource_id OR existing.customer_id = NEW.customer_id)
    AND existing.start_at < NEW.end_at AND existing.end_at > NEW.start_at
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER business_schedules_overlap_insert
BEFORE INSERT ON business_schedules
WHEN EXISTS (
  SELECT 1 FROM business_schedules AS existing
  WHERE existing.business_id = NEW.business_id
    AND existing.weekday = NEW.weekday
    AND existing.start_minute < NEW.end_minute AND existing.end_minute > NEW.start_minute
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER resource_schedules_overlap_insert
BEFORE INSERT ON resource_schedules
WHEN EXISTS (
  SELECT 1 FROM resource_schedules AS existing
  WHERE existing.business_id = NEW.business_id
    AND existing.weekday = NEW.weekday AND existing.resource_id = NEW.resource_id
    AND existing.start_minute < NEW.end_minute AND existing.end_minute > NEW.start_minute
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER appointments_overlap_update
BEFORE UPDATE ON appointments
WHEN NEW.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM appointments AS existing
  WHERE existing.business_id = NEW.business_id
    AND existing.status = 'confirmed'
    AND (existing.resource_id = NEW.resource_id OR existing.customer_id = NEW.customer_id)
    AND existing.start_at < NEW.end_at AND existing.end_at > NEW.start_at
    AND existing.id <> OLD.id
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER business_schedules_overlap_update
BEFORE UPDATE ON business_schedules
WHEN EXISTS (
  SELECT 1 FROM business_schedules AS existing
  WHERE existing.business_id = NEW.business_id
    AND existing.weekday = NEW.weekday
    AND existing.start_minute < NEW.end_minute AND existing.end_minute > NEW.start_minute
    AND existing.id <> OLD.id
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER resource_schedules_overlap_update
BEFORE UPDATE ON resource_schedules
WHEN EXISTS (
  SELECT 1 FROM resource_schedules AS existing
  WHERE existing.business_id = NEW.business_id
    AND existing.weekday = NEW.weekday AND existing.resource_id = NEW.resource_id
    AND existing.start_minute < NEW.end_minute AND existing.end_minute > NEW.start_minute
    AND existing.id <> OLD.id
)
BEGIN
  SELECT RAISE(ABORT, 'overlap');
END;

CREATE TRIGGER visits_invalid_appointment_insert
BEFORE INSERT ON visits
WHEN NEW.appointment_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM appointments WHERE id = NEW.appointment_id AND business_id = NEW.business_id
    AND customer_id = NEW.customer_id AND service_id = NEW.service_id AND status = 'completed'
)
BEGIN
  SELECT RAISE(ABORT, 'invalid_appointment');
END;

CREATE TRIGGER loyalty_transactions_ineligible_visit_insert
BEFORE INSERT ON loyalty_transactions
WHEN NOT EXISTS (
  SELECT 1 FROM loyalty_cycles AS c
  JOIN visits AS v ON v.business_id = c.business_id AND v.customer_id = c.customer_id
  JOIN loyalty_program_services AS s ON s.business_id = c.business_id
    AND s.program_version_id = c.program_version_id AND s.service_id = v.service_id
  WHERE c.id = NEW.cycle_id AND c.business_id = NEW.business_id AND c.status = 'open' AND v.id = NEW.visit_id
)
BEGIN
  SELECT RAISE(ABORT, 'ineligible_visit');
END;

CREATE TRIGGER loyalty_rewards_incomplete_cycle_insert
BEFORE INSERT ON loyalty_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM loyalty_cycles WHERE id = NEW.cycle_id AND business_id = NEW.business_id AND status = 'completed'
)
BEGIN
  SELECT RAISE(ABORT, 'incomplete_cycle');
END;

CREATE TRIGGER loyalty_rewards_already_redeemed_update
BEFORE UPDATE ON loyalty_rewards
WHEN OLD.redeemed_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'already_redeemed');
END;

CREATE TRIGGER visits_immutable_update
BEFORE UPDATE ON visits
WHEN 1
BEGIN
  SELECT RAISE(ABORT, 'immutable');
END;

CREATE TRIGGER visits_immutable_delete
BEFORE DELETE ON visits
WHEN 1
BEGIN
  SELECT RAISE(ABORT, 'immutable');
END;

CREATE TRIGGER loyalty_transactions_immutable_update
BEFORE UPDATE ON loyalty_transactions
WHEN 1
BEGIN
  SELECT RAISE(ABORT, 'immutable');
END;

CREATE TRIGGER loyalty_transactions_immutable_delete
BEFORE DELETE ON loyalty_transactions
WHEN 1
BEGIN
  SELECT RAISE(ABORT, 'immutable');
END;

CREATE TRIGGER appointments_terminal_appointment_update
BEFORE UPDATE ON appointments
WHEN OLD.status <> 'confirmed'
BEGIN
  SELECT RAISE(ABORT, 'terminal_appointment');
END;
