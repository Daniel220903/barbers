import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';

export async function checkDatabase(binding: D1Database) {
  const row = await drizzle(binding).get<{ ready: number }>(sql`SELECT 1 AS ready`);
  return row?.ready === 1;
}

export async function getPublicCatalog(binding: D1Database, slug: string) {
  const business = binding.prepare("SELECT currency, timezone, EXISTS(SELECT 1 FROM business_modules WHERE business_id=businesses.id AND module_key='bookings' AND enabled=1) AS bookings, EXISTS(SELECT 1 FROM business_modules m JOIN loyalty_programs p USING(business_id) WHERE m.business_id=businesses.id AND m.module_key='loyalty' AND m.enabled=1 AND p.enabled=1) AS loyalty FROM businesses WHERE slug = ? AND active = 1").bind(slug);
  const services = binding.prepare(`SELECT s.version, s.id, s.name, s.price_minor AS priceMinor, s.duration_minutes AS durationMinutes
    FROM services s JOIN businesses b ON b.id = s.business_id
    WHERE b.slug = ? AND b.active = 1 AND s.active = 1 ORDER BY s.name, s.id`).bind(slug);
  const hours = binding.prepare(`SELECT h.weekday, h.start_minute AS startMinute, h.end_minute AS endMinute
    FROM business_schedules h JOIN businesses b ON b.id = h.business_id
    WHERE b.slug = ? AND b.active = 1 ORDER BY h.weekday, h.start_minute`).bind(slug);
  const [profile, catalog, schedule] = await binding.batch<Record<string, unknown>>([business, services, hours]);
  if (!profile.results.length) return null;
  return { timezone: profile.results[0].timezone, loyaltyEnabled: profile.results[0].loyalty === 1, bookingsEnabled: profile.results[0].bookings === 1, currency: profile.results[0].currency, services: catalog.results, hours: schedule.results };
}




