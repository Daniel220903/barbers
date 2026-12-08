-- BOXERS ofrece reserva pública; el catálogo y los horarios siguen a cargo del propietario.
INSERT INTO business_modules (business_id,module_key,enabled)
SELECT id,'bookings',1 FROM businesses WHERE slug='boxers-zona-real'
ON CONFLICT DO NOTHING;

CREATE TRIGGER booking_revision_services_insert AFTER INSERT ON services
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_services_delete AFTER DELETE ON services
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_services_update AFTER UPDATE ON services
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resource_services_insert AFTER INSERT ON resource_services
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resource_services_delete AFTER DELETE ON resource_services
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_resource_services_update AFTER UPDATE ON resource_services
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resources_insert AFTER INSERT ON resources
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resources_delete AFTER DELETE ON resources
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_resources_update AFTER UPDATE ON resources
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_business_modules_insert AFTER INSERT ON business_modules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_business_modules_delete AFTER DELETE ON business_modules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_business_modules_update AFTER UPDATE ON business_modules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_schedule_blocks_insert AFTER INSERT ON schedule_blocks
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_schedule_blocks_delete AFTER DELETE ON schedule_blocks
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_schedule_blocks_update AFTER UPDATE ON schedule_blocks
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_business_schedules_insert AFTER INSERT ON business_schedules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_business_schedules_delete AFTER DELETE ON business_schedules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_business_schedules_update AFTER UPDATE ON business_schedules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resource_schedule_days_insert AFTER INSERT ON resource_schedule_days
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resource_schedule_days_delete AFTER DELETE ON resource_schedule_days
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_resource_schedule_days_update AFTER UPDATE ON resource_schedule_days
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resource_schedules_insert AFTER INSERT ON resource_schedules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;

CREATE TRIGGER booking_revision_resource_schedules_delete AFTER DELETE ON resource_schedules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=OLD.business_id;
END;

CREATE TRIGGER booking_revision_resource_schedules_update AFTER UPDATE ON resource_schedules
BEGIN
  UPDATE business_settings SET schedule_version=schedule_version+1 WHERE business_id=NEW.business_id;
END;
