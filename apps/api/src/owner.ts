import { ownerLoyalty } from './loyalty';
import { Temporal } from '@js-temporal/polyfill';
import { availability, BookingError } from './availability';
import { reserve } from './bookings';
import { agendaDate, agendaBlock, appointmentTransition, bookingQuery } from '@micrositios/shared';
import { Hono } from 'hono';
import { createServiceSchema, updateServiceSchema, barberSchema, dayEditSchema, modeEditSchema, ownerAgendaSchema } from '@micrositios/shared';
import { ownerAuth, type OwnerBindings } from './auth';

export const owner = new Hono<{ Bindings: OwnerBindings; Variables: { business: string } }>();

owner.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  if (c.req.method !== 'GET' && c.req.header('Origin') !== new URL(c.env.BETTER_AUTH_URL).origin)
    return c.json({ error: 'origin' }, 403);
  const session = await ownerAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: 'unauthorized' }, 401);
  const business = await c.env.DB.prepare(`SELECT b.id FROM businesses b JOIN owners o ON o.business_id = b.id
    WHERE o.auth_user_id = ? AND b.active = 1`).bind(session.user.id).first<string>('id');
  if (!business) return c.json({ error: 'forbidden' }, 403);
  c.set('business', business);
  await next();
});

owner.get('/agenda', async c => {
  const b = c.get('business');
  const q = (sql: string) => c.env.DB.prepare(sql).bind(b);
  const [profile, resources, overrides, hours, services] = await c.env.DB.batch<Record<string, unknown>>([
    q(`SELECT b.name, b.currency, CASE WHEN s.simultaneous_barbers IS NULL THEN s.capacity_mode ELSE 'pooled' END AS mode, s.simultaneous_barbers AS count, s.schedule_version AS version FROM businesses b
      JOIN business_settings s ON s.business_id = b.id WHERE b.id = ?`),
    q("SELECT id,name FROM resources WHERE business_id = ? AND active = 1 AND kind = 'person' ORDER BY name,id"),
    q('SELECT resource_id AS resource, weekday AS day FROM resource_schedule_days WHERE business_id = ?'),
    c.env.DB.prepare(`SELECT NULL AS resource, weekday AS day, start_minute AS start, end_minute AS end FROM business_schedules WHERE business_id = ?
      UNION ALL SELECT resource_id, weekday, start_minute, end_minute FROM resource_schedules WHERE business_id = ? ORDER BY day,start`).bind(b,b),
    q('SELECT id,name,price_minor AS priceMinor,duration_minutes AS durationMinutes,active,version FROM services WHERE business_id=? ORDER BY active DESC,name,id'),
  ]);
  return c.json(ownerAgendaSchema.parse({ ...profile.results[0], services: services.results.map(row => ({ ...row, active: row.active === 1 })), resources: resources.results, overrides: overrides.results, hours: hours.results }));
});

owner.post('/services', async c => {
  const input = createServiceSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'invalid_service' }, 400);
  const { id, name, priceMinor, durationMinutes, active } = input.data;
  const result = await c.env.DB.prepare(`INSERT INTO services (id,business_id,name,price_minor,duration_minutes,active)
    VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
    .bind(id,c.get('business'),name,priceMinor,durationMinutes,Number(active)).run();
  if (!result.meta.changes) return c.json({ error: 'service_changed' },409);
  return c.json({ id },201);
});

owner.patch('/services/:id', async c => {
  const input = updateServiceSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'invalid_service' },400);
  const { name, priceMinor, durationMinutes, active, version } = input.data;
  const business = c.get('business');
  const id = c.req.param('id');
  const result = await c.env.DB.prepare(`UPDATE services SET name=?,price_minor=?,duration_minutes=?,active=?,version=version+1
    WHERE business_id=? AND id=? AND version=?`)
    .bind(name,priceMinor,durationMinutes,Number(active),business,id,version).run();
  if (result.meta.changes) return c.json({ ok:true });
  const exists = await c.env.DB.prepare('SELECT id FROM services WHERE business_id=? AND id=?').bind(business,id).first();
  return exists ? c.json({ error:'service_changed' },409) : c.json({ error:'not_found' },404);
});

owner.post('/barbers', async c => {
  const input = barberSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'invalid' }, 400);
  await c.env.DB.prepare("INSERT INTO resources (id,business_id,name,kind) VALUES (?,?,?,'person')")
    .bind(crypto.randomUUID(),c.get('business'),input.data.name).run();
  return c.json({ ok: true }, 201);
});

owner.put('/mode', async c => {
  const input = modeEditSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'invalid' }, 400);
  await c.env.DB.prepare('UPDATE business_settings SET capacity_mode = ?, simultaneous_barbers = ?, schedule_version = ? WHERE business_id = ?')
    .bind(input.data.mode === 'pooled' ? 'resource' : input.data.mode,input.data.mode === 'pooled' ? input.data.count : null,input.data.version + 1,c.get('business')).run();
  return c.json({ ok: true });
});

function localTime(format: Intl.DateTimeFormat, instant: number) {
  const parts = Object.fromEntries(format.formatToParts(instant).map(part => [part.type,part.value]));
  return { day: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.weekday) + 1,
    minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

owner.put('/day', async c => {
  const input = dayEditSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'invalid' }, 400);
  const { resource, day, version, intervals, inherit } = input.data;
  const b = c.get('business');
  const db = c.env.DB;
  if (resource && !await db.prepare("SELECT id FROM resources WHERE business_id=? AND id=? AND active=1 AND kind='person'").bind(b,resource).first())
    return c.json({ error: 'not_found' }, 404);
  const tz = await db.prepare('SELECT timezone FROM businesses WHERE id=?').bind(b).first<string>('timezone');
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: tz!, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const general = await db.prepare('SELECT start_minute AS start,end_minute AS end FROM business_schedules WHERE business_id=? AND weekday=?')
    .bind(b,day).all<{ start:number; end:number }>();
  const future = await db.prepare(`SELECT start_at,end_at FROM appointments WHERE business_id=? AND status='confirmed'
    AND end_at>? AND (? IS NULL OR resource_id=?)`).bind(b,Date.now(),resource,resource).all<{ start_at:number; end_at:number }>();
  for (const appointment of future.results) {
    const start = localTime(format,appointment.start_at);
    const end = localTime(format,appointment.end_at - 1);
    if (start.day !== day) continue;
    const fits = (slots: typeof intervals) => slots.some(slot => slot.start <= start.minute && slot.end > end.minute && end.day === day);
    if ((!inherit && !fits(intervals)) || (resource && !fits(general.results)))
      return c.json({ error:'conflicting_appointments' },409);
  }
  const writes = [db.prepare('UPDATE business_settings SET schedule_version=? WHERE business_id=?').bind(version+1,b)];
  if (resource) {
    writes.push(db.prepare('DELETE FROM resource_schedules WHERE business_id=? AND resource_id=? AND weekday=?').bind(b,resource,day),
      db.prepare('DELETE FROM resource_schedule_days WHERE business_id=? AND resource_id=? AND weekday=?').bind(b,resource,day));
    if (!inherit) writes.push(db.prepare('INSERT INTO resource_schedule_days VALUES (?,?,?)').bind(b,resource,day));
    for (const slot of intervals) writes.push(db.prepare('INSERT INTO resource_schedules VALUES (?,?,?,?,?,?)').bind(crypto.randomUUID(),b,resource,day,slot.start,slot.end));
  } else {
    writes.push(db.prepare('DELETE FROM business_schedules WHERE business_id=? AND weekday=?').bind(b,day));
    for (const slot of intervals) writes.push(db.prepare('INSERT INTO business_schedules VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),b,day,slot.start,slot.end));
  }
  await db.batch(writes);
  return c.json({ ok:true });
});

async function agendaBusiness(db: D1Database, id: string) {
  const business = await db.prepare('SELECT slug,timezone FROM businesses WHERE id=?').bind(id).first<{slug:string;timezone:string}>();
  if (!business) throw new BookingError(404,'not_found');
  return business;
}

owner.get('/appointments', async c => {
  const b = c.get('business');
  const db = c.env.DB;
  const { timezone } = await agendaBusiness(db,b);
  const date = agendaDate.safeParse(c.req.query('date') ?? Temporal.Now.plainDateISO(timezone).toString());
  if (!date.success) return c.json({error:'invalid'},400);
  const day = Temporal.PlainDate.from(date.data);
  const first = day.toZonedDateTime(timezone).epochMilliseconds;
  const last = day.add({days:1}).toZonedDateTime(timezone).epochMilliseconds;
  const [appointments, blocks] = await db.batch([
    db.prepare(`SELECT a.id,a.start_at AS start,a.end_at AS end,a.status,a.service_name_snapshot AS service,
      c.name AS customer,c.phone_e164 AS phone,r.name AS resource FROM appointments a
      JOIN customers c ON c.business_id=a.business_id AND c.id=a.customer_id
      JOIN resources r ON r.business_id=a.business_id AND r.id=a.resource_id
      WHERE a.business_id=? AND a.start_at<? AND a.end_at>? ORDER BY a.start_at`).bind(b,last,first),
    db.prepare(`SELECT s.id,s.start_at AS start,s.end_at AS end,r.name AS resource FROM schedule_blocks s
      LEFT JOIN resources r ON r.business_id=s.business_id AND r.id=s.resource_id
      WHERE s.business_id=? AND s.start_at<? AND s.end_at>? ORDER BY s.start_at`).bind(b,last,first),
  ]);
  return c.json({date:date.data,timezone,appointments:appointments.results,blocks:blocks.results});
});

owner.get('/availability',async c => {
  const query = bookingQuery.safeParse(c.req.query());
  if (!query.success) return c.json({error:'invalid'},400);
  const {slug} = await agendaBusiness(c.env.DB,c.get('business'));
  const {service,date,resource} = query.data;
  const result = await availability(c.env.DB,slug,service,date,resource,undefined,true);
  return c.json({slots:[...result.slots.keys()], resources:result.resources, version:result.service.version});
});

owner.post('/appointments',async c => {
  const {slug} = await agendaBusiness(c.env.DB,c.get('business'));
  return reserve(c,slug);
});

owner.patch('/appointments/:id',async c => {
  const input = appointmentTransition.safeParse(await c.req.json().catch(()=>null));
  if (!input.success) return c.json({error:'invalid'},400);
  const db = c.env.DB, b = c.get('business'), id = c.req.param('id');
  const {status,reason} = input.data;
  const now = Date.now();
  const current = await db.prepare('SELECT a.status,a.start_at,s.schedule_version AS version FROM appointments a JOIN business_settings s USING(business_id) WHERE a.business_id=? AND a.id=?')
    .bind(b,id).first<{status:string;start_at:number;version:number}>();
  if (!current) return c.json({error:'not_found'},404);
  if (current.status===status) return c.json({ok:true});
  if (current.status!=='confirmed' || (status!=='cancelled' && now<current.start_at))
    return c.json({error:'invalid_transition'},409);
  if (status==='cancelled' && !reason) return c.json({error:'reason_required'},400);
  await db.batch([
    db.prepare('UPDATE business_settings SET schedule_version=? WHERE business_id=?').bind(current.version+1,b),
    db.prepare('UPDATE appointments SET status=?,updated_at=? WHERE business_id=? AND id=?').bind(status,now,b,id),
    db.prepare('INSERT INTO appointment_events VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),b,id,status,'owner',reason ? JSON.stringify({reason}) : null,now),
    ...(status==='completed' ? [db.prepare(`INSERT INTO visits (id,business_id,customer_id,service_id,appointment_id,occurred_at,idempotency_key,created_at)
      SELECT ?,business_id,customer_id,service_id,id,?,?,? FROM appointments WHERE business_id=? AND id=?
      ON CONFLICT(business_id,appointment_id) DO NOTHING`).bind(crypto.randomUUID(),now,'appointment:'+id,now,b,id)] : []),
  ]);
  return c.json({ok:true});
});

owner.post('/blocks',async c => {
  const input = agendaBlock.safeParse(await c.req.json().catch(()=>null));
  if (!input.success) return c.json({error:'invalid'},400);
  const db = c.env.DB, b = c.get('business');
  const {timezone} = await agendaBusiness(db,b);
  const {date,start,end,resource} = input.data;
  let first:number,last:number;
  try {
    first = Temporal.PlainDateTime.from(date+'T'+start).toZonedDateTime(timezone,{disambiguation:'reject'}).epochMilliseconds;
    last = Temporal.PlainDateTime.from(date+'T'+end).toZonedDateTime(timezone,{disambiguation:'reject'}).epochMilliseconds;
  } catch { return c.json({error:'invalid'},400); }
  if (first>=last || last<=Date.now()) return c.json({error:'invalid'},400);
  if (resource && !await db.prepare("SELECT id FROM resources WHERE business_id=? AND id=? AND active=1 AND kind='person'").bind(b,resource).first())
    return c.json({error:'not_found'},404);
  await db.prepare('INSERT INTO schedule_blocks (id,business_id,resource_id,start_at,end_at) VALUES (?,?,?,?,?)')
    .bind(crypto.randomUUID(),b,resource??null,first,last).run();
  return c.json({ok:true},201);
});

owner.delete('/blocks/:id',async c => {
  const result = await c.env.DB.prepare('DELETE FROM schedule_blocks WHERE business_id=? AND id=?')
    .bind(c.get('business'),c.req.param('id')).run();
  return result.meta.changes ? c.json({ok:true}) : c.json({error:'not_found'},404);
});

owner.route('/loyalty', ownerLoyalty);

owner.onError((error,c) => {
  if (error instanceof BookingError) return c.json({error:error.message},error.status);
  if (/terminal_appointment/.test(error.message)) return c.json({error:'invalid_transition'},409);
  if (/schedule_changed|conflicting_appointments/.test(error.message))
    return c.json({ error: error.message.includes('schedule_changed') ? 'schedule_changed' : 'conflicting_appointments' },409);
  return c.json({ error: 'internal_error' },500);
});





