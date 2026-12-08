CREATE TABLE businesses (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  industry TEXT NOT NULL,
  timezone TEXT NOT NULL,
  currency TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at INTEGER NOT NULL
) STRICT;


CREATE TABLE business_settings (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id),
  slot_minutes INTEGER NOT NULL CHECK (slot_minutes BETWEEN 1 AND 1440),
  min_notice_minutes INTEGER NOT NULL CHECK (min_notice_minutes >= 0),
  max_advance_days INTEGER NOT NULL CHECK (max_advance_days * 1440 >= min_notice_minutes),
  change_notice_minutes INTEGER NOT NULL CHECK (change_notice_minutes >= 0),
  schedule_version INTEGER NOT NULL DEFAULT 1 CHECK (schedule_version > 0)
) STRICT;


CREATE TABLE business_modules (
  business_id TEXT NOT NULL REFERENCES businesses(id),
  module_key TEXT NOT NULL CHECK (module_key IN ('bookings','assistant','loyalty')),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  PRIMARY KEY (business_id, module_key)
) STRICT;


CREATE TABLE owners (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id),
  auth_user_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
) STRICT;


CREATE TABLE customers (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (business_id, id),
  UNIQUE (business_id, phone_e164)
) STRICT;


CREATE TABLE services (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  description TEXT,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  UNIQUE (business_id, id)
) STRICT;


CREATE TABLE resources (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('person','station','other')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  UNIQUE (business_id, id)
) STRICT;


CREATE TABLE resource_services (
  business_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  PRIMARY KEY (business_id, resource_id, service_id),
  FOREIGN KEY (business_id, resource_id) REFERENCES resources (business_id, id),
  FOREIGN KEY (business_id, service_id) REFERENCES services (business_id, id)
) STRICT;


CREATE TABLE business_schedules (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN start_minute + 1 AND 1440),
  UNIQUE (business_id, weekday, start_minute)
) STRICT;


CREATE TABLE resource_schedule_days (
  business_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  PRIMARY KEY (business_id, resource_id, weekday),
  FOREIGN KEY (business_id, resource_id) REFERENCES resources (business_id, id)
) STRICT;


CREATE TABLE resource_schedules (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN start_minute + 1 AND 1440),
  UNIQUE (business_id, resource_id, weekday, start_minute),
  FOREIGN KEY (business_id, resource_id, weekday) REFERENCES resource_schedule_days (business_id, resource_id, weekday)
) STRICT;


CREATE TABLE schedule_blocks (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  resource_id TEXT,
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL CHECK (end_at > start_at),
  reason TEXT,
  FOREIGN KEY (business_id, resource_id) REFERENCES resources (business_id, id)
) STRICT;
CREATE INDEX schedule_blocks_business_id_resource_id_start_at ON schedule_blocks (business_id, resource_id, start_at);

CREATE TABLE appointments (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  customer_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  service_name_snapshot TEXT NOT NULL,
  price_minor_snapshot INTEGER NOT NULL CHECK (price_minor_snapshot >= 0),
  duration_minutes_snapshot INTEGER NOT NULL CHECK (duration_minutes_snapshot > 0),
  currency_snapshot TEXT NOT NULL,
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL CHECK (end_at > start_at),
  status TEXT NOT NULL CHECK (status IN ('confirmed','completed','cancelled','no_show')),
  source TEXT NOT NULL CHECK (source IN ('web','owner','assistant')),
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (business_id, id),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id),
  FOREIGN KEY (business_id, service_id) REFERENCES services (business_id, id),
  FOREIGN KEY (business_id, resource_id) REFERENCES resources (business_id, id),
  CHECK (end_at - start_at = duration_minutes_snapshot * 60000)
) STRICT;
CREATE INDEX appointments_business_id_resource_id_status_start_at ON appointments (business_id, resource_id, status, start_at);
CREATE INDEX appointments_business_id_customer_id_status_start_at ON appointments (business_id, customer_id, status, start_at);

CREATE TABLE appointment_events (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  appointment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  details_json TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (business_id, appointment_id) REFERENCES appointments (business_id, id)
) STRICT;
CREATE INDEX appointment_events_business_id_appointment_id_created_at ON appointment_events (business_id, appointment_id, created_at);

CREATE TABLE visits (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  customer_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  appointment_id TEXT,
  occurred_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (business_id, id),
  UNIQUE (business_id, appointment_id),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id),
  FOREIGN KEY (business_id, service_id) REFERENCES services (business_id, id),
  FOREIGN KEY (business_id, appointment_id) REFERENCES appointments (business_id, id)
) STRICT;


CREATE TABLE loyalty_programs (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1))
) STRICT;


CREATE TABLE loyalty_program_versions (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES loyalty_programs(business_id),
  version INTEGER NOT NULL CHECK (version > 0),
  visits_required INTEGER NOT NULL CHECK (visits_required > 0),
  reward_description TEXT NOT NULL,
  reward_valid_days INTEGER CHECK (reward_valid_days > 0),
  created_at INTEGER NOT NULL,
  UNIQUE (business_id, id),
  UNIQUE (business_id, version)
) STRICT;


CREATE TABLE loyalty_program_services (
  business_id TEXT NOT NULL,
  program_version_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  PRIMARY KEY (business_id, program_version_id, service_id),
  FOREIGN KEY (business_id, program_version_id) REFERENCES loyalty_program_versions (business_id, id),
  FOREIGN KEY (business_id, service_id) REFERENCES services (business_id, id)
) STRICT;


CREATE TABLE loyalty_cycles (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  customer_id TEXT NOT NULL,
  program_version_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','completed')),
  started_at INTEGER NOT NULL,
  completed_at INTEGER,
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id),
  FOREIGN KEY (business_id, program_version_id) REFERENCES loyalty_program_versions (business_id, id),
  CHECK ((status = 'open') = (completed_at IS NULL))
) STRICT;
CREATE INDEX loyalty_cycles_business_id_customer_id_status ON loyalty_cycles (business_id, customer_id, status);

CREATE TABLE loyalty_transactions (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  cycle_id TEXT NOT NULL,
  visit_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (business_id, visit_id),
  FOREIGN KEY (business_id, cycle_id) REFERENCES loyalty_cycles (business_id, id),
  FOREIGN KEY (business_id, visit_id) REFERENCES visits (business_id, id)
) STRICT;
CREATE INDEX loyalty_transactions_business_id_cycle_id ON loyalty_transactions (business_id, cycle_id);

CREATE TABLE loyalty_rewards (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  cycle_id TEXT NOT NULL,
  description_snapshot TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER,
  redeemed_at INTEGER CHECK (redeemed_at >= issued_at AND (expires_at IS NULL OR redeemed_at < expires_at)),
  UNIQUE (business_id, cycle_id),
  FOREIGN KEY (business_id, cycle_id) REFERENCES loyalty_cycles (business_id, id)
) STRICT;


CREATE TABLE customer_access_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash NOT GLOB '*[^0-9a-f]*' AND length(token_hash) = 64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER,
  FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id)
) STRICT;
CREATE INDEX customer_access_tokens_business_id_customer_id ON customer_access_tokens (business_id, customer_id);

CREATE TABLE appointment_access_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  appointment_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash NOT GLOB '*[^0-9a-f]*' AND length(token_hash) = 64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER,
  FOREIGN KEY (business_id, appointment_id) REFERENCES appointments (business_id, id)
) STRICT;
CREATE INDEX appointment_access_tokens_business_id_appointment_id ON appointment_access_tokens (business_id, appointment_id);

CREATE TABLE assistant_settings (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id),
  monthly_budget_minor_usd INTEGER NOT NULL CHECK (monthly_budget_minor_usd >= 0),
  max_turns INTEGER NOT NULL CHECK (max_turns > 0)
) STRICT;


CREATE TABLE assistant_usage (
  business_id TEXT NOT NULL REFERENCES businesses(id),
  period TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_microusd INTEGER NOT NULL DEFAULT 0 CHECK (cost_microusd >= 0),
  reserved_microusd INTEGER NOT NULL DEFAULT 0 CHECK (reserved_microusd >= 0),
  PRIMARY KEY (business_id, period)
) STRICT;


CREATE UNIQUE INDEX loyalty_cycles_active ON loyalty_cycles (business_id, customer_id) WHERE status = 'open';
CREATE UNIQUE INDEX customer_access_tokens_active ON customer_access_tokens (business_id, customer_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX appointment_access_tokens_active ON appointment_access_tokens (business_id, appointment_id) WHERE revoked_at IS NULL;
