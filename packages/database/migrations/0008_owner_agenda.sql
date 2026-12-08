CREATE TRIGGER owner_block_conflicts BEFORE INSERT ON schedule_blocks
WHEN EXISTS (
  SELECT 1 FROM appointments WHERE business_id=NEW.business_id AND status='confirmed'
    AND (NEW.resource_id IS NULL OR resource_id=NEW.resource_id)
    AND start_at<NEW.end_at AND end_at>NEW.start_at
)
BEGIN
  SELECT RAISE(ABORT,'conflicting_appointments');
END;
