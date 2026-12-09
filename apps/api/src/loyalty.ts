import { Temporal } from '@js-temporal/polyfill';
import { Hono } from 'hono';
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { loyaltyProgram, attendanceInput, loyaltyAccess, loyaltyClaim, loyaltyCode } from '@micrositios/shared';
import type { OwnerBindings } from './auth';

export const ownerLoyalty = new Hono<{Bindings:OwnerBindings;Variables:{business:string}}>();
export const customerLoyalty = new Hono<{Bindings:OwnerBindings}>();

async function hash(secret:string) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
}
// Código de 6 dígitos sin sesgo: 4 294 000 000 es múltiplo de 1 000 000.
function pin() {
  const value=new Uint32Array(1);
  do crypto.getRandomValues(value); while(value[0]>=4_294_000_000);
  return String(value[0]%1_000_000).padStart(6,'0');
}
// El hash del código usa el del QR como sal, así cada código solo es válido para su QR.
const pinHash=(qrHash:string,code:string)=>hash(qrHash+':'+code);
const maxPinAttempts=5;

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
  const qr=token(),card=token(),code=pin();
  const qrHash=await hash(qr);
  const results=await db.batch([
    db.prepare(`DELETE FROM attendance_qr WHERE business_id=? AND customer_id=? AND service_id=? AND used_at IS NULL`)
      .bind(b,customer,service),
    db.prepare(`INSERT INTO attendance_qr (id,business_id,customer_id,service_id,appointment_id,token_hash,code_hash,expires_at)
      SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM attendance_qr WHERE business_id=? AND customer_id=?
        AND service_id=? AND used_at IS NOT NULL AND expires_at>?)`)
      .bind(crypto.randomUUID(),b,customer,service,appointment,qrHash,await pinHash(qrHash,code),now+15*60000,b,customer,service,now),
    db.prepare(`INSERT INTO customer_access_tokens (id,business_id,customer_id,token_hash,created_at)
      SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM attendance_qr WHERE token_hash=?) AND NOT EXISTS (
        SELECT 1 FROM customer_access_tokens WHERE business_id=? AND customer_id=? AND revoked_at IS NULL)`)
      .bind(crypto.randomUUID(),b,customer,await hash(card),now,qrHash,b,customer),
  ]);
  if(!results[1].meta.changes)return c.json({error:'attendance_recent'},409);
  return c.json({token:qr,code,card:results[2].meta.changes?card:null,hasAppointment:!!appointment,customerId:customer},201);
});

ownerLoyalty.post('/visits/:id/qr',async c=>{
  const db=c.env.DB,b=c.get('business'),secret=token(),code=pin(),now=Date.now();
  const secretHash=await hash(secret);
  const result=await db.prepare(`INSERT INTO loyalty_claims (business_id,visit_id,token_hash,code_hash,expires_at)
    SELECT business_id,id,?,?,? FROM visits WHERE business_id=? AND id=? AND EXISTS (
      SELECT 1 FROM loyalty_program_services s JOIN loyalty_programs p USING(business_id)
      WHERE s.business_id=visits.business_id AND p.enabled=1 AND s.service_id=visits.service_id
        AND s.program_version_id=coalesce(
          (SELECT program_version_id FROM loyalty_cycles WHERE business_id=visits.business_id AND customer_id=visits.customer_id AND status='open'),
          (SELECT id FROM loyalty_program_versions WHERE business_id=visits.business_id ORDER BY version DESC LIMIT 1))
    ) AND NOT EXISTS
      (SELECT 1 FROM loyalty_transactions WHERE business_id=? AND visit_id=visits.id)
    ON CONFLICT(business_id,visit_id) DO UPDATE SET token_hash=excluded.token_hash,code_hash=excluded.code_hash,
      expires_at=excluded.expires_at,attempts=0
    WHERE loyalty_claims.claimed_at IS NULL`).bind(secretHash,await pinHash(secretHash,code),now+15*60000,b,c.req.param('id'),b).run();
  return result.meta.changes ? c.json({token:secret,code}) : c.json({error:'invalid_loyalty'},409);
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

// --- Tarjeta del cliente ---
// El primer enlace trae el token en el fragmento de la URL. La API lo guarda en una cookie HttpOnly
// de primera parte: Safari no la borra a los 7 días como al localStorage, y el JavaScript no la lee.
type CustomerContext = Context<{Bindings:OwnerBindings}>;
const cardCookie = 'loyalty_card';
const secure = (c:CustomerContext) => new URL(c.env.BETTER_AUTH_URL).protocol==='https:';
const cookiePrefix = (c:CustomerContext) => secure(c) ? 'host' as const : undefined;
function rememberCard(c:CustomerContext, value:string) {
  setCookie(c,cardCookie,value,{path:'/',httpOnly:true,secure:secure(c),sameSite:'Lax',maxAge:400*86400,prefix:cookiePrefix(c)});
}
function forgetCard(c:CustomerContext) {
  deleteCookie(c,cardCookie,{path:'/',secure:secure(c),prefix:cookiePrefix(c)});
}
const cardToken = (c:CustomerContext, fromBody?:string) => fromBody ?? getCookie(c,cardCookie,cookiePrefix(c));

async function findCard(db:D1Database, cardHash:string) {
  return db.prepare(`SELECT t.business_id,t.customer_id,b.name FROM customer_access_tokens t JOIN businesses b ON b.id=t.business_id
    WHERE t.token_hash=? AND b.active=1 AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>?)`)
    .bind(cardHash,Date.now()).first<{business_id:string;customer_id:string;name:string}>();
}

// Confirma un QR de atención: el trigger completa la cita, registra la visita y otorga el sello.
async function claimAttendance(db:D1Database, qrHash:string, cardHash:string) {
  const now=Date.now();
  try {
    const result=await db.prepare(`UPDATE attendance_qr SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>?
      AND EXISTS (SELECT 1 FROM customer_access_tokens t JOIN businesses b ON b.id=t.business_id
        WHERE t.business_id=attendance_qr.business_id AND t.customer_id=attendance_qr.customer_id
          AND b.active=1 AND t.token_hash=? AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>?))`)
      .bind(now,qrHash,now,cardHash,now).run();
    if(!result.meta.changes)return null;
    const stamped=await db.prepare('SELECT stamped FROM attendance_qr WHERE token_hash=?').bind(qrHash).first<number>('stamped');
    return {stamped:stamped===1};
  } catch(error) {
    if(/attendance_changed|UNIQUE/.test(String(error)))return null;
    throw error;
  }
}

// Canjea el QR de sello de una visita ya registrada.
async function claimVisit(db:D1Database, qrHash:string, cardHash:string) {
  const now=Date.now();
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
    )`).bind(now,qrHash,now,cardHash,now).run();
  return result.meta.changes ? {stamped:true} : null;
}

customerLoyalty.use('*',async(c,next)=>{
  c.header('Cache-Control','no-store');
  if(c.req.header('Origin')!==new URL(c.env.BETTER_AUTH_URL).origin)return c.json({error:'origin'},403);
  await next();
});

customerLoyalty.post('/access',async c=>{
  const input=loyaltyAccess.safeParse(await c.req.json().catch(()=>null));
  if(!input.success)return c.json({error:'invalid_link'},400);
  const value=cardToken(c,input.data.token);
  const card=value && await findCard(c.env.DB,await hash(value));
  if(!card) {
    if(!input.data.token)forgetCard(c);
    return c.json({error:'invalid_link'},404);
  }
  rememberCard(c,value);
  const db=c.env.DB;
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

customerLoyalty.post('/attendance',async c=>{
  const input=loyaltyClaim.safeParse(await c.req.json().catch(()=>null));
  const value=input.success && cardToken(c,input.data.token);
  if(!input.success || !value)return c.json({error:'invalid_link'},400);
  const result=await claimAttendance(c.env.DB,await hash(input.data.qr),await hash(value));
  return result ? c.json({ok:true,...result}) : c.json({error:'claim_unavailable'},409);
});

customerLoyalty.post('/claim',async c=>{
  const input=loyaltyClaim.safeParse(await c.req.json().catch(()=>null));
  const value=input.success && cardToken(c,input.data.token);
  if(!input.success || !value)return c.json({error:'invalid_link'},400);
  const result=await claimVisit(c.env.DB,await hash(input.data.qr),await hash(value));
  return result ? c.json({ok:true}) : c.json({error:'claim_unavailable'},409);
});

// Alternativa al QR: el cliente escribe el código de 6 dígitos desde su tarjeta.
// Solo se comparan los códigos pendientes de ese cliente, con 5 intentos fallidos por código.
customerLoyalty.post('/code',async c=>{
  const input=loyaltyCode.safeParse(await c.req.json().catch(()=>null));
  const value=input.success && cardToken(c,input.data.token);
  if(!input.success || !value)return c.json({error:'invalid_link'},400);
  const db=c.env.DB,now=Date.now(),cardHash=await hash(value);
  const card=await findCard(db,cardHash);
  if(!card)return c.json({error:'invalid_link'},404);
  const [attendance,claims]=await db.batch<{token_hash:string;code_hash:string}>([
    db.prepare(`SELECT token_hash,code_hash FROM attendance_qr WHERE business_id=? AND customer_id=? AND used_at IS NULL
      AND expires_at>? AND attempts<? AND code_hash IS NOT NULL`).bind(card.business_id,card.customer_id,now,maxPinAttempts),
    db.prepare(`SELECT l.token_hash,l.code_hash FROM loyalty_claims l JOIN visits v ON v.business_id=l.business_id AND v.id=l.visit_id
      WHERE l.business_id=? AND v.customer_id=? AND l.claimed_at IS NULL AND l.expires_at>? AND l.attempts<? AND l.code_hash IS NOT NULL`)
      .bind(card.business_id,card.customer_id,now,maxPinAttempts),
  ]);
  for(const row of attendance.results) {
    if(row.code_hash!==await pinHash(row.token_hash,input.data.code))continue;
    const result=await claimAttendance(db,row.token_hash,cardHash);
    return result ? c.json({ok:true,kind:'attendance',...result}) : c.json({error:'claim_unavailable'},409);
  }
  for(const row of claims.results) {
    if(row.code_hash!==await pinHash(row.token_hash,input.data.code))continue;
    const result=await claimVisit(db,row.token_hash,cardHash);
    return result ? c.json({ok:true,kind:'claim',stamped:true}) : c.json({error:'claim_unavailable'},409);
  }
  await db.batch([
    db.prepare(`UPDATE attendance_qr SET attempts=attempts+1 WHERE business_id=? AND customer_id=? AND used_at IS NULL AND expires_at>?`)
      .bind(card.business_id,card.customer_id,now),
    db.prepare(`UPDATE loyalty_claims SET attempts=attempts+1 WHERE business_id=? AND claimed_at IS NULL AND expires_at>?
      AND visit_id IN (SELECT id FROM visits WHERE business_id=? AND customer_id=?)`)
      .bind(card.business_id,now,card.business_id,card.customer_id),
  ]);
  return c.json({error:'invalid_code'},409);
});

customerLoyalty.post('/forget',c=>{
  forgetCard(c);
  return c.json({ok:true});
});
