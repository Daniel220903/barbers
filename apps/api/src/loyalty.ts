import { Temporal } from '@js-temporal/polyfill';
import { Hono } from 'hono';
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { loyaltyProgram, attendanceInput, loyaltyAccess, loyaltyClaim } from '@micrositios/shared';
import type { OwnerBindings } from './auth';

export const ownerLoyalty = new Hono<{Bindings:OwnerBindings;Variables:{business:string}}>();
export const customerLoyalty = new Hono<{Bindings:{DB:D1Database}}>();

async function hash(secret:string) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
}

ownerLoyalty.get('/',async c=>{
  const db=c.env.DB,b=c.get('business');
  const page = Number(c.req.query('page') ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) return c.json({error:'invalid_loyalty'},400);
  const pageSize = 25;
  const [program, services, visits, rewards] = await db.batch([
    db.prepare('SELECT visits_required AS required,reward_description AS description,reward_valid_days AS days FROM loyalty_program_versions WHERE business_id=? ORDER BY version DESC LIMIT 1').bind(b),
    db.prepare(`SELECT service_id AS id FROM loyalty_program_services WHERE business_id=? AND program_version_id=
      (SELECT id FROM loyalty_program_versions WHERE business_id=? ORDER BY version DESC LIMIT 1)`).bind(b,b),
    db.prepare(`SELECT v.id,v.customer_id AS customerId,c.name,s.name AS service,v.occurred_at AS occurred,b.timezone,v.appointment_id IS NOT NULL AS booked,t.visit_id IS NOT NULL AS stamped
      FROM visits v JOIN businesses b ON b.id=v.business_id JOIN customers c ON c.id=v.customer_id JOIN services s ON s.id=v.service_id
      LEFT JOIN loyalty_transactions t ON t.visit_id=v.id WHERE v.business_id=? ORDER BY v.occurred_at DESC,v.id DESC LIMIT ? OFFSET ?`).bind(b,pageSize+1,(page-1)*pageSize),
    db.prepare(`SELECT r.id,r.description_snapshot AS description,l.customer_id AS customerId,r.expires_at AS expires
      FROM loyalty_rewards r JOIN loyalty_cycles l ON l.id=r.cycle_id JOIN customers c ON c.id=l.customer_id
      WHERE r.business_id=? AND r.redeemed_at IS NULL AND (r.expires_at IS NULL OR r.expires_at>?) ORDER BY r.issued_at DESC`).bind(b,Date.now()),
  ]);
  return c.json({program:program.results[0]??null, services:services.results,visits:visits.results.slice(0,pageSize),hasNext:visits.results.length>pageSize,rewards:rewards.results});
});

ownerLoyalty.put('/program',async c=>{
  const input=loyaltyProgram.safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:'invalid_loyalty'},400);
  const db=c.env.DB,b=c.get('business'),id=crypto.randomUUID();
  const {required,description,days,services}=input.data;
  try {
    await db.batch([
      db.prepare('INSERT INTO loyalty_programs VALUES (?,1) ON CONFLICT(business_id) DO UPDATE SET enabled=1').bind(b),
      db.prepare("INSERT INTO business_modules VALUES (?,'loyalty',1) ON CONFLICT(business_id,module_key) DO UPDATE SET enabled=1").bind(b),
      db.prepare(`INSERT INTO loyalty_program_versions SELECT ?,?,coalesce(max(version),0)+1,?,?,?,?
        FROM loyalty_program_versions WHERE business_id=?`).bind(id,b,required,description,days,Date.now(),b),
      ...services.map(service=>db.prepare('INSERT INTO loyalty_program_services VALUES (?,?,?)').bind(b,id,service)),
    ]);
  } catch(error) {
    if (/FOREIGN KEY/.test(String(error))) return c.json({error:'invalid_loyalty'},400);
    throw error;
  }
  return c.json({ok:true});
});

ownerLoyalty.post('/attendance',async c=>{
  const input=attendanceInput.safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:'invalid_loyalty'},400);
  const db=c.env.DB,b=c.get('business'),now=Date.now();
  const {name,phone,service}=input.data;
  const number=parsePhoneNumberFromString(phone,{defaultCountry:'MX',extract:false});
  if(!number?.isValid())return c.json({error:'invalid_phone'},400);
  const timezone=await db.prepare(`SELECT b.timezone FROM businesses b JOIN services s ON s.business_id=b.id
    WHERE b.id=? AND s.id=? AND s.active=1`).bind(b,service).first<string>('timezone');
  if(!timezone)return c.json({error:'not_found'},404);
  await db.prepare('INSERT INTO customers VALUES (?,?,?,?,?) ON CONFLICT(business_id,phone_e164) DO NOTHING')
    .bind(crypto.randomUUID(),b,name,number.number,now).run();
  const customer=await db.prepare('SELECT id FROM customers WHERE business_id=? AND phone_e164=?')
    .bind(b,number.number).first<string>('id');
  if(!customer)return c.json({error:'not_found'},404);
  const first=Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(timezone).startOfDay().epochMilliseconds;
  const candidates=await db.prepare(`SELECT id FROM appointments WHERE business_id=? AND customer_id=? AND service_id=?
    AND status='confirmed' AND start_at>=? AND start_at<=? ORDER BY start_at LIMIT 2`).bind(b,customer,service,first,now).all<{id:string}>();
  if(candidates.results.length>1)return c.json({error:'ambiguous_appointment'},409);
  const appointment=candidates.results[0]?.id??null;
  if(!appointment && await db.prepare("SELECT id FROM appointments WHERE business_id=? AND customer_id=? AND service_id=? AND start_at>=? AND start_at<=? AND status='completed'")
    .bind(b,customer,service,first,now).first()) return c.json({error:'attendance_recent'},409);
  const qr=token(),card=token();
  const qrHash=await hash(qr);
  const results=await db.batch([
    db.prepare(`DELETE FROM attendance_qr WHERE business_id=? AND customer_id=? AND service_id=? AND used_at IS NULL`)
      .bind(b,customer,service),
    db.prepare(`INSERT INTO attendance_qr (id,business_id,customer_id,service_id,appointment_id,token_hash,expires_at)
      SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM attendance_qr WHERE business_id=? AND customer_id=?
        AND service_id=? AND used_at IS NOT NULL AND expires_at>?)`)
      .bind(crypto.randomUUID(),b,customer,service,appointment,qrHash,now+15*60000,b,customer,service,now),
    db.prepare(`INSERT INTO customer_access_tokens (id,business_id,customer_id,token_hash,created_at)
      SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM attendance_qr WHERE token_hash=?) AND NOT EXISTS (
        SELECT 1 FROM customer_access_tokens WHERE business_id=? AND customer_id=? AND revoked_at IS NULL)`)
      .bind(crypto.randomUUID(),b,customer,await hash(card),now,qrHash,b,customer),
  ]);
  if(!results[1].meta.changes)return c.json({error:'attendance_recent'},409);
  return c.json({token:qr,card:results[2].meta.changes?card:null,hasAppointment:!!appointment,customerId:customer},201);
});

customerLoyalty.post('/attendance',async c=>{
  const input=loyaltyClaim.safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:'invalid_link'},400);
  const db=c.env.DB,now=Date.now();
  const qrHash=await hash(input.data.qr),cardHash=await hash(input.data.token);
  try {
    const result=await db.prepare(`UPDATE attendance_qr SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>?
      AND EXISTS (SELECT 1 FROM customer_access_tokens t JOIN businesses b ON b.id=t.business_id
        WHERE t.business_id=attendance_qr.business_id AND t.customer_id=attendance_qr.customer_id
          AND b.active=1 AND t.token_hash=? AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>?))`)
      .bind(now,qrHash,now,cardHash,now).run();
    if(!result.meta.changes)return c.json({error:'claim_unavailable'},409);
    const stamped=await db.prepare('SELECT stamped FROM attendance_qr WHERE token_hash=?').bind(qrHash).first<number>('stamped');
    return c.json({ok:true,stamped:stamped===1});
  } catch(error) {
    if(/attendance_changed|UNIQUE/.test(String(error)))return c.json({error:'claim_unavailable'},409);
    throw error;
  }
});

ownerLoyalty.post('/visits/:id/qr',async c=>{
  const db=c.env.DB,b=c.get('business'),secret=token(),now=Date.now();
  const result=await db.prepare(`INSERT INTO loyalty_claims (business_id,visit_id,token_hash,expires_at)
    SELECT business_id,id,?,? FROM visits WHERE business_id=? AND id=? AND EXISTS (
      SELECT 1 FROM loyalty_program_services s JOIN loyalty_programs p USING(business_id)
      WHERE s.business_id=visits.business_id AND p.enabled=1 AND s.service_id=visits.service_id
        AND s.program_version_id=coalesce(
          (SELECT program_version_id FROM loyalty_cycles WHERE business_id=visits.business_id AND customer_id=visits.customer_id AND status='open'),
          (SELECT id FROM loyalty_program_versions WHERE business_id=visits.business_id ORDER BY version DESC LIMIT 1))
    ) AND NOT EXISTS
      (SELECT 1 FROM loyalty_transactions WHERE business_id=? AND visit_id=visits.id)
    ON CONFLICT(business_id,visit_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at
    WHERE loyalty_claims.claimed_at IS NULL`).bind(await hash(secret),now+15*60000,b,c.req.param('id'),b).run();
  return result.meta.changes ? c.json({token:secret}) : c.json({error:'invalid_loyalty'},409);
});

ownerLoyalty.post('/customers/:id/card',async c=>{
  const db=c.env.DB,b=c.get('business'),id=c.req.param('id'),secret=token(),now=Date.now();
  if(!await db.prepare('SELECT id FROM customers WHERE business_id=? AND id=?').bind(b,id).first()) return c.json({error:'not_found'},404);
  await db.batch([
    db.prepare('UPDATE customer_access_tokens SET revoked_at=? WHERE business_id=? AND customer_id=? AND revoked_at IS NULL').bind(now,b,id),
    db.prepare('INSERT INTO customer_access_tokens (id,business_id,customer_id,token_hash,created_at) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),b,id,await hash(secret),now),
  ]);
  return c.json({token:secret});
});

ownerLoyalty.post('/rewards/:id/redeem',async c=>{
  const now=Date.now();
  const result=await c.env.DB.prepare(`UPDATE loyalty_rewards SET redeemed_at=? WHERE business_id=? AND id=?
    AND redeemed_at IS NULL AND (expires_at IS NULL OR expires_at>?)`).bind(now,c.get('business'),c.req.param('id'),now).run();
  return result.meta.changes ? c.json({ok:true}) : c.json({error:'invalid_loyalty'},409);
});

customerLoyalty.use('*',async(c,next)=>{c.header('Cache-Control','no-store');await next();});
customerLoyalty.post('/access',async c=>{
  const input=loyaltyAccess.safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:'invalid_link'},400);
  const db=c.env.DB;
  const card=await db.prepare(`SELECT t.business_id,t.customer_id,b.name FROM customer_access_tokens t JOIN businesses b ON b.id=t.business_id
    WHERE t.token_hash=? AND b.active=1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)`)
    .bind(await hash(input.data.token),Date.now()).first<{business_id:string;customer_id:string;name:string}>();
  if(!card)return c.json({error:'invalid_link'},404);
  const [cycle,rewards]=await db.batch([
    db.prepare(`SELECT p.visits_required AS required,p.reward_description AS description,
      (SELECT count(*) FROM loyalty_transactions WHERE cycle_id=c.id) AS stamps
      FROM loyalty_program_versions p LEFT JOIN loyalty_cycles c ON c.program_version_id=p.id AND c.customer_id=? AND c.status='open'
      WHERE p.business_id=? ORDER BY (c.id IS NOT NULL) DESC,p.version DESC LIMIT 1`).bind(card.customer_id,card.business_id),
    db.prepare(`SELECT r.description_snapshot AS description,r.expires_at AS expires,r.redeemed_at AS redeemed FROM loyalty_rewards r
      JOIN loyalty_cycles c ON c.id=r.cycle_id WHERE r.business_id=? AND c.customer_id=? ORDER BY r.issued_at DESC`).bind(card.business_id,card.customer_id),
  ]);
  return c.json({name:card.name,cycle:cycle.results[0]??null,rewards:rewards.results});
});

customerLoyalty.post('/claim',async c=>{
  const input=loyaltyClaim.safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:'invalid_link'},400);
  const now=Date.now(),db=c.env.DB;
  const result=await db.prepare(`UPDATE loyalty_claims SET claimed_at=? WHERE token_hash=? AND claimed_at IS NULL AND expires_at>?
    AND EXISTS (
      SELECT 1 FROM visits v JOIN customer_access_tokens t USING(business_id,customer_id)
      JOIN loyalty_programs p USING(business_id) JOIN businesses b ON b.id=v.business_id
      JOIN business_modules m ON m.business_id=b.id AND m.module_key='loyalty' AND m.enabled=1
      JOIN loyalty_program_services eligible ON eligible.business_id=v.business_id AND eligible.service_id=v.service_id
      WHERE v.id=loyalty_claims.visit_id AND v.business_id=loyalty_claims.business_id
        AND t.token_hash=? AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>?) AND p.enabled=1 AND b.active=1
        AND eligible.program_version_id=coalesce(
          (SELECT program_version_id FROM loyalty_cycles WHERE business_id=v.business_id AND customer_id=v.customer_id AND status='open'),
          (SELECT id FROM loyalty_program_versions WHERE business_id=v.business_id ORDER BY version DESC LIMIT 1))
    )`).bind(now,await hash(input.data.qr),now,await hash(input.data.token),now).run();
  return result.meta.changes ? c.json({ok:true}) : c.json({error:'claim_unavailable'},409);
});






