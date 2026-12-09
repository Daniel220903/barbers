import { Hono, type Context } from 'hono';
import { Temporal } from '@js-temporal/polyfill';
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { availability, BookingError, profile } from './availability';
import { bookingQuery, createBooking, manageBooking, slugSchema } from '@micrositios/shared';
import type { OwnerBindings } from './auth';
import { verifyTurnstile } from './protection';

export const bookings = new Hono<{Bindings:OwnerBindings}>();
bookings.use('*',async(c,next)=>{c.header('Cache-Control','no-store');await next();});
const digest = async (s:string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
function slug(value:string|undefined) {
  const parsed=slugSchema.safeParse(value);
  if(!parsed.success) throw new BookingError(400,'invalid_slug');
  return parsed.data;
}
type Managed = {id:string; business_id:string; slug:string; service_id:string; customer_id:string; name:string; duration:number;
  price:number; currency:string; start:number; status:string; timezone:string; notice:number; version:number};
async function lookup(db:D1Database,token:string) {
  const value=await db.prepare(`SELECT a.id,a.business_id,b.slug,a.service_id,a.customer_id,a.service_name_snapshot AS name,
    a.duration_minutes_snapshot AS duration,a.price_minor_snapshot AS price,a.currency_snapshot AS currency,a.start_at AS start,
    a.status,b.timezone,s.change_notice_minutes AS notice,s.schedule_version AS version FROM appointment_access_tokens t
    JOIN appointments a ON a.id=t.appointment_id AND a.business_id=t.business_id JOIN businesses b ON b.id=a.business_id
    JOIN business_settings s ON s.business_id=b.id WHERE t.token_hash=? AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>?)
    AND b.active=1`).bind(await digest(token),Date.now()).first<Managed>();
  if(!value) throw new BookingError(404,'invalid_link');
  return value;
}
function receipt(a:Managed) {
  return {name:a.name,start:a.start,duration:a.duration,price:a.price,currency:a.currency,status:a.status,timezone:a.timezone,
    canChange:a.status==='confirmed' && a.start-Date.now()>a.notice*60000};
}
function event(db:D1Database,b:string,id:string,action:string,details:object,actor='customer') {
  return db.prepare('INSERT INTO appointment_events VALUES (?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(),b,id,action,actor,JSON.stringify(details),Date.now());
}
function guard(db:D1Database,b:string,version:number) {
  return db.prepare('UPDATE business_settings SET schedule_version=? WHERE business_id=?').bind(version+1,b);
}
bookings.get('/public/:slug/availability',async c=>{
  const query=bookingQuery.safeParse(c.req.query());
  if(!query.success) throw new BookingError(400,'invalid_request');
  const {date,service,resource}=query.data;
  const {p,service:item,slots,resources}=await availability(c.env.DB,slug(c.req.param('slug')),service,date,resource);
  return c.json({slots:[...slots.keys()],resources,timezone:p.timezone,version:item.version});
});
export async function reserve(c:Pick<Context,'req'|'json'> & {env:Pick<OwnerBindings,'DB'|'TURNSTILE_SECRET_KEY'>}, ownerSlug?:string) {
  const parsed=createBooking.safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) throw new BookingError(400,'invalid_request');
  const data=parsed.data;
  const phone=parsePhoneNumberFromString(data.phone,{defaultCountry:'MX',extract:false});
  if(!phone?.isValid()) throw new BookingError(400,'invalid_phone');
  const db=c.env.DB;
  const businessSlug=ownerSlug ?? slug(c.req.param('slug'));
  const manual=ownerSlug !== undefined;
  const key=await digest(data.token);
  const hash=await digest(JSON.stringify([businessSlug,data.service,data.start,data.resource??null,data.name,phone.number,data.version]));
  const replay=async()=>{
    const old=await db.prepare(`SELECT a.request_hash FROM appointments a JOIN businesses b ON a.business_id=b.id
      WHERE b.slug=? AND a.idempotency_key=?`).bind(businessSlug,key).first<string>('request_hash');
    if(!old) return false;
    if(old!==hash) throw new BookingError(409,'different_request');
    await lookup(db,data.token);
    return true;
  };
  if(await replay()) return c.json({confirmed:true});
  // Las reservas públicas exigen Turnstile; el reintento idempotente de arriba no lo necesita.
  if(!manual && !await verifyTurnstile(c.env,data.turnstile,c.req.raw.headers)) throw new BookingError(403,'turnstile_failed');
  for(let attempt=0;attempt<3;attempt++){
    const p=await profile(db,businessSlug,manual);
    const date=Temporal.Instant.fromEpochMilliseconds(data.start).toZonedDateTimeISO(p.timezone).toPlainDate().toString();
    const cal=await availability(db,businessSlug,data.service,date,data.resource,undefined,manual);
    const resource=cal.slots.get(data.start)?.[0];
    if(!resource || cal.service.version!==data.version) {
      if(await replay()) return c.json({confirmed:true});
      throw new BookingError(409,'slot_changed');
    }
    const id=crypto.randomUUID(),now=Date.now();
    const statements=[guard(db,p.id,cal.p.schedule_version)];
    if(resource==='pool:'+p.id) statements.push(db.prepare("INSERT INTO resources (id,business_id,name,kind) VALUES (?,?,'Equipo de turno','station') ON CONFLICT(id) DO NOTHING").bind(resource,p.id));
    statements.push(db.prepare('INSERT INTO customers (id,business_id,name,phone_e164,created_at) VALUES (?,?,?,?,?) ON CONFLICT(business_id,phone_e164) DO NOTHING')
      .bind(crypto.randomUUID(),p.id,data.name,phone.number,now),
      db.prepare(`INSERT INTO appointments (id,business_id,customer_id,resource_id,service_id,service_name_snapshot,
        price_minor_snapshot,duration_minutes_snapshot,currency_snapshot,start_at,end_at,status,source,idempotency_key,request_hash,created_at,updated_at)
        VALUES (?,?,(SELECT id FROM customers WHERE business_id=? AND phone_e164=?),?,?,?,?,?,?,?,?,'confirmed',?,?,?,?,?)`)
      .bind(id,p.id,p.id,phone.number,resource,data.service,cal.service.name,cal.service.price_minor,cal.duration,p.currency,data.start,data.start+cal.duration*60000,manual ? 'owner' : 'web',key,hash,now,now),
      db.prepare('INSERT INTO appointment_access_tokens (id,business_id,appointment_id,token_hash,created_at) VALUES (?,?,?,?,?)')
        .bind(crypto.randomUUID(),p.id,id,key,now),event(db,p.id,id,'created',{},manual ? 'owner' : 'customer'));
    try {await db.batch(statements);return c.json({confirmed:true},201);}
    catch(error){
      if(await replay()) return c.json({confirmed:true});
      if(!/overlap|schedule_changed/.test(String(error))) throw error;
    }
  }
  throw new BookingError(409,'slot_changed');
}
bookings.post('/public/:slug/appointments', c => reserve(c));
bookings.post('/customer/appointment/:action',async c=>{
  const parsed=manageBooking.safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) throw new BookingError(400,'invalid_request');
  const db=c.env.DB, data=parsed.data, action=c.req.param('action');
  const a=await lookup(db,data.token);
  if(action==='access') return c.json(receipt(a));
  if(!receipt(a).canChange) throw new BookingError(409,'change_closed');
  const writes=[guard(db,a.business_id,a.version)];
  if(action==='cancel') writes.push(db.prepare("UPDATE appointments SET status='cancelled',updated_at=? WHERE id=?").bind(Date.now(),a.id),event(db,a.business_id,a.id,'cancelled',{}));
  else if((action==='availability' || action==='reschedule') && data.date){
    const cal=await availability(db,a.slug,a.service_id,data.date,undefined,{id:a.id,duration:a.duration,customer:a.customer_id});
    if(action==='availability') return c.json({slots:[...cal.slots.keys()],timezone:a.timezone});
    const target=data.start && cal.slots.get(data.start)?.[0];
    if(cal.p.schedule_version!==a.version || !target || !data.start) throw new BookingError(409,'slot_changed');
    if(target==='pool:'+a.business_id) writes.push(db.prepare("INSERT INTO resources (id,business_id,name,kind) VALUES (?,?,'Equipo de turno','station') ON CONFLICT(id) DO NOTHING").bind(target,a.business_id));
    writes.push(db.prepare('UPDATE appointments SET start_at=?,end_at=?,resource_id=?,updated_at=? WHERE id=?')
      .bind(data.start,data.start+a.duration*60000,target,Date.now(),a.id),event(db,a.business_id,a.id,'rescheduled',{from:a.start,to:data.start}));
  } else throw new BookingError(400,'invalid_request');
  await db.batch(writes);
  return c.json(receipt(await lookup(db,data.token)));
});
bookings.onError((error,c)=>{
  if(error instanceof BookingError) return c.json({error:error.message},error.status);
  if(/schedule_changed|overlap|terminal_appointment/.test(error.message)) return c.json({error:'slot_changed'},409);
  return c.json({error:'booking_failed'},500);
});



