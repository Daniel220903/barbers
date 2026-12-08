import { Temporal } from '@js-temporal/polyfill';

export class BookingError extends Error {
  constructor(readonly status: 400|403|404|409, message:string) { super(message); }
}
type Profile = { id:string; timezone:string; currency:string; capacity_mode:string; simultaneous_barbers:number|null;
  schedule_version:number; min_notice_minutes:number; max_advance_days:number; slot_minutes:number; change_notice_minutes:number };
type Service = {id:string; name:string; price_minor:number; duration_minutes:number; version:number};
type Window = {resource:string|null; start:number; end:number};
export async function profile(db:D1Database, slug:string, manual=false) {
  const p = await db.prepare(`SELECT b.id,b.timezone,b.currency,s.* FROM businesses b JOIN business_settings s ON s.business_id=b.id
    LEFT JOIN business_modules m ON m.business_id=b.id AND m.module_key='bookings'
    WHERE b.slug=? AND b.active=1 AND (m.enabled=1 OR ?=1)`).bind(slug,Number(manual)).first<Profile>();
  if (!p) throw new BookingError(404,'booking_unavailable');
  return p;
}

export async function availability(db:D1Database, slug:string, serviceId:string, date:string,
  selected?:string, existing?:{id:string; duration:number; customer:string}, manual=false) {
  const p = await profile(db,slug,manual);
  const service = await db.prepare('SELECT id,name,price_minor,duration_minutes,version FROM services WHERE business_id=? AND id=? AND active=1')
    .bind(p.id,serviceId).first<Service>();
  if (!service) throw new BookingError(404,'service_unavailable');
  const day = Temporal.PlainDate.from(date);
  const midnight = day.toZonedDateTime(p.timezone);
  const first = midnight.epochMilliseconds;
  const last = day.add({days:1}).toZonedDateTime(p.timezone).epochMilliseconds;
  const dayKey = day.dayOfWeek;
  const named = p.capacity_mode==='resource' && p.simultaneous_barbers===null;
  const q = (sql:string,...args:(string|number|null)[])=>db.prepare(sql).bind(p.id,...args);
  const resources = named ? (await q(`SELECT id,name FROM resources r WHERE business_id=? AND active=1 AND kind='person'
    AND (NOT EXISTS (SELECT 1 FROM resource_services WHERE business_id=r.business_id AND service_id=?)
      OR EXISTS (SELECT 1 FROM resource_services WHERE resource_id=r.id AND service_id=?)) ORDER BY id`,serviceId,serviceId)
    .all<{id:string;name:string}>()).results : [{id:'pool:'+p.id,name:''}];
  const windows = (await q('SELECT NULL AS resource,start_minute AS start,end_minute AS end FROM business_schedules WHERE business_id=? AND weekday=?',dayKey).all<Window>()).results;
  const overrides = (await q(`SELECT d.resource_id AS resource,s.start_minute AS start,s.end_minute AS end FROM resource_schedule_days d
    LEFT JOIN resource_schedules s USING(business_id,resource_id,weekday) WHERE d.business_id=? AND d.weekday=?`,dayKey).all<Window>()).results;
  const blocks = (await q('SELECT resource_id AS resource,start_at AS start,end_at AS end FROM schedule_blocks WHERE business_id=? AND start_at<? AND end_at>?',last,first).all<Window>()).results;
  const bookings = (await q(`SELECT resource_id AS resource,start_at AS start,end_at AS end,customer_id AS customer FROM appointments
    WHERE business_id=? AND status='confirmed' AND start_at<? AND end_at>? AND id<>?`,last,first,existing?.id??'').all<Window & {customer:string}>()).results;
  const load = (id:string)=>bookings.filter(row=>row.resource===id).length;
  resources.sort((a,b)=>load(a.id)-load(b.id)||a.id.localeCompare(b.id));
  const now = Date.now();
  const duration = existing?.duration ?? service.duration_minutes;
  const slots = new Map<number,string[]>();
  const maxDate = Temporal.Now.plainDateISO(p.timezone).add({days:p.max_advance_days});
  if ((manual || first <= maxDate.toZonedDateTime(p.timezone).epochMilliseconds) && last > now) {
    for(let start=first;start+duration*60000<=last;start+=60000) {
      if(start < now+(manual ? 0 : p.min_notice_minutes)*60000) continue;
      const end=start+duration*60000;
      const local=Temporal.Instant.fromEpochMilliseconds(start).toZonedDateTimeISO(p.timezone);
      const minute=local.hour*60+local.minute;
      const finish=Temporal.Instant.fromEpochMilliseconds(end-1).toZonedDateTimeISO(p.timezone);
      const endMinute=finish.hour*60+finish.minute+1;
      if(!windows.some(w=>minute>=w.start && endMinute<=w.end && endMinute>minute && (minute-w.start)%p.slot_minutes===0)) continue;
      const busy=bookings.filter(row=>row.start<end && row.end>start);
      const limit=p.simultaneous_barbers ?? (named?Infinity:1);
      if(busy.length>=limit && [start,...busy.map(row=>row.start).filter(t=>t>start)].some(t=>busy.filter(row=>row.start<=t && row.end>t).length>=limit)) continue;
      const candidates=resources.filter(r=>{
        if (selected && selected!==r.id) return false;
        const shifts=overrides.filter(w=>w.resource===r.id);
        return (!named || !shifts.length || shifts.some(w=>w.start!=null && minute>=w.start && endMinute<=w.end))
          && !blocks.some(w=>(!w.resource || w.resource===r.id) && w.start<end && w.end>start)
          && !busy.some(w=>(named && w.resource===r.id) || w.customer===existing?.customer);
      });
      if(candidates.length) slots.set(start,candidates.map(r=>r.id));
    }
  }
  return {p,service,slots,resources:named?resources:[],duration};
}


