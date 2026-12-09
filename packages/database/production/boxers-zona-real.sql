-- Alta de BOXERS Zona Real en la D1 de producción. Repetible: no sobrescribe datos existentes.
-- Catálogo, horarios, barberos y lealtad los configura el propietario desde /admin/.
INSERT INTO businesses (id, slug, name, industry, timezone, currency, created_at)
VALUES ('00000000-0000-4000-8004-000000000000', 'boxers-zona-real', 'BOXERS Barbershop Zona Real', 'barber', 'America/Mexico_City', 'MXN', 0)
ON CONFLICT DO NOTHING;

INSERT INTO business_settings (business_id, slot_minutes, min_notice_minutes, max_advance_days, change_notice_minutes, capacity_mode)
SELECT id, 15, 60, 30, 120, 'single' FROM businesses WHERE slug = 'boxers-zona-real'
ON CONFLICT DO NOTHING;

INSERT INTO business_modules (business_id, module_key, enabled)
SELECT id, 'bookings', 1 FROM businesses WHERE slug = 'boxers-zona-real'
ON CONFLICT DO NOTHING;
