CREATE TABLE loyalty_claims (
  business_id TEXT NOT NULL,
  visit_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  claimed_at INTEGER,
  PRIMARY KEY (business_id,visit_id),
  FOREIGN KEY (business_id,visit_id) REFERENCES visits(business_id,id)
) STRICT;

CREATE TRIGGER loyalty_claim_stamp AFTER UPDATE OF claimed_at ON loyalty_claims
WHEN OLD.claimed_at IS NULL AND NEW.claimed_at IS NOT NULL
BEGIN
  INSERT INTO loyalty_cycles (id,business_id,customer_id,program_version_id,status,started_at)
  SELECT lower(hex(randomblob(16))),v.business_id,v.customer_id,p.id,'open',NEW.claimed_at
  FROM visits v JOIN loyalty_program_versions p ON p.business_id=v.business_id
  WHERE v.id=NEW.visit_id AND v.business_id=NEW.business_id
    AND p.version=(SELECT max(version) FROM loyalty_program_versions WHERE business_id=v.business_id)
    AND NOT EXISTS (SELECT 1 FROM loyalty_cycles WHERE business_id=v.business_id AND customer_id=v.customer_id AND status='open');

  INSERT INTO loyalty_transactions (id,business_id,cycle_id,visit_id,created_at)
  SELECT lower(hex(randomblob(16))),c.business_id,c.id,v.id,NEW.claimed_at
  FROM visits v JOIN loyalty_cycles c USING(business_id,customer_id)
  WHERE v.id=NEW.visit_id AND v.business_id=NEW.business_id AND c.status='open';

  UPDATE loyalty_cycles SET status='completed',completed_at=NEW.claimed_at
  WHERE id=(SELECT cycle_id FROM loyalty_transactions WHERE visit_id=NEW.visit_id)
    AND (SELECT count(*) FROM loyalty_transactions WHERE cycle_id=loyalty_cycles.id)
      >= (SELECT visits_required FROM loyalty_program_versions WHERE id=program_version_id);

  INSERT INTO loyalty_rewards (id,business_id,cycle_id,description_snapshot,issued_at,expires_at)
  SELECT lower(hex(randomblob(16))),c.business_id,c.id,p.reward_description,NEW.claimed_at,
    NEW.claimed_at+p.reward_valid_days*86400000
  FROM loyalty_cycles c JOIN loyalty_program_versions p ON p.id=c.program_version_id
  WHERE c.id=(SELECT cycle_id FROM loyalty_transactions WHERE visit_id=NEW.visit_id) AND c.status='completed';
END;
