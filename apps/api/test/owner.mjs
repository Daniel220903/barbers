import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { hashPassword } from 'better-auth/crypto';
import { createTestHarness, unstable_splitSqlQuery } from 'wrangler';

test('owner access, tenant isolation and weekly agenda', async t => {
  const origin = 'http://127.0.0.1:8787';
  const server = createTestHarness({ workers: [{ configPath: new URL('../wrangler.jsonc',import.meta.url),
    secrets: { BETTER_AUTH_SECRET:randomBytes(48).toString('hex') } }] });
  t.after(()=>server.close());
  await server.listen();
  const { DB: db } = await server.getWorker().getEnv();
  const root = new URL('../../../packages/database/',import.meta.url);
  for (const file of [...(await readdir(new URL('migrations/',root))).sort().map(n=>'migrations/'+n),'seed.sql']) {
    await db.batch(unstable_splitSqlQuery(await readFile(new URL(file,root),'utf8')).map(q=>db.prepare(q)));
  }
  const email = 'owner@example.invalid';
  const password = randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  await db.batch([
    db.prepare("INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES ('u','Demo',?,0,?,?)").bind(email,now,now),
    db.prepare("INSERT INTO account (id,accountId,userId,providerId,password,createdAt,updatedAt) VALUES ('a','u','u','credential',?,?,?)").bind(await hashPassword(password),now,now),
    db.prepare("INSERT INTO owners SELECT id,'u',0 FROM businesses WHERE slug='boxers-zona-real'"),
  ]);
  let cookie = '';
  function request(path,method='GET',body,source=origin) {
    return server.fetch(origin+'/api/'+path,{method, headers:{origin:source,cookie,'content-type':'application/json','cf-connecting-ip':'127.0.0.1'},body:JSON.stringify(body)});
  }
  assert.equal((await request('owner/agenda')).status,401);
  assert.equal((await request('auth/sign-up/email','POST',{})).status,404);
  const login = await request('auth/sign-in/email','POST',{email,password});
  assert.equal(login.status,200);
  const header = login.headers.getSetCookie().find(value=>value.includes('session_token'));
  assert.match(header,/HttpOnly/i);
  cookie = header.split(';')[0];
  const agenda = () => request('owner/agenda').then(r=>r.json());
  let state = await agenda();
  assert.equal(state.mode,'single');
  const serviceId = crypto.randomUUID();
  const service = { name:'Corte de prueba', durationMinutes:30, priceMinor:15550, active:true };
  const publicServices = async () => (await (await request('public/boxers-zona-real/catalog')).json()).services;
  assert.equal((await request('owner/services','POST',{...service,id:serviceId,priceMinor:-1})).status,400);
  assert.equal((await request('owner/services','POST',{...service,id:serviceId})).status,201);
  assert.equal((await publicServices())[0].priceMinor,15550);
  const update = { ...service, version:1, durationMinutes:45, priceMinor:19999 };
  const path = 'owner/services/'+serviceId;
  assert.equal((await request(path,'PATCH',update)).status,200);
  assert.equal((await publicServices())[0].durationMinutes,45);
  assert.equal((await publicServices())[0].priceMinor,19999);
  assert.equal((await request(path,'PATCH',update)).status,409);
  const otherId = await db.prepare("SELECT id FROM services WHERE id<>? LIMIT 1").bind(serviceId).first('id');
  assert.equal((await request('owner/services/'+otherId,'PATCH',update)).status,404);
  assert.equal((await request(path,'PATCH',{...update,version:2,active:false})).status,200);
  assert.equal((await publicServices()).length,0);
  assert.equal((await agenda()).services[0].active,false);
  assert.equal((await request(path,'PATCH',{...update,version:3})).status,200);
  assert.equal((await publicServices()).length,1);
  assert.equal((await request('owner/barbers','POST',{name:'Ana'},'http://elsewhere.invalid')).status,403);
  assert.equal((await request('owner/barbers','POST',{name:'Ana'})).status,201);
  state = await agenda();
  const edit = {version:state.version,resource:null,day:1,inherit:false,intervals:[{start:600,end:1080}]};
  assert.equal((await request('owner/day','PUT',edit)).status,200);
  assert.equal((await request('owner/day','PUT',edit)).status,409);
  state = await agenda();
  const foreign = await db.prepare("SELECT id FROM resources WHERE name='Barbero 1' LIMIT 1").first('id');
  assert.equal((await request('owner/day','PUT',{...edit,resource:foreign,version:state.version})).status,404);
  assert.equal((await request('owner/day','PUT',{...edit,resource:state.resources[0].id,intervals:[],version:state.version})).status,200);
  state = await agenda();
  assert.equal(state.overrides.length,1);
  assert.equal((await request('owner/mode','PUT',{version:state.version,mode:'resource'})).status,200);
  assert.equal((await agenda()).mode,'resource');
  assert.equal((await request('public/boxers-zona-real/catalog').then(r=>r.json())).hours[0].startMinute,600);
  state = await agenda();
  const pooled = count => request('owner/mode','PUT',{version:state.version,mode:'pooled',count});
  assert.equal((await pooled(0)).status,400);
  assert.equal((await pooled(1.5)).status,400);
  assert.equal((await pooled(3)).status,200);
  state = await agenda();
  assert.equal(state.count,3);
  assert.equal(state.mode,'pooled');
  // Buscar un lunes futuro en la zona de la sucursal.
  const monday = new Date(Date.now() + 2 * 86400000);
  while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate()+1);
  const date = monday.toISOString().slice(0,10);
  const slots = await (await request('public/boxers-zona-real/availability?service='+serviceId+'&date='+date)).json();
  assert.ok(slots.slots?.length > 1, JSON.stringify(slots));
  const token = randomBytes(32).toString('hex');
  const booking = { token, service:serviceId, start:slots.slots[0], version:slots.version, name:'Cliente Demo', phone:'+12025550100' };
  const bookingPath = 'public/boxers-zona-real/appointments';
  const created = await request(bookingPath,'POST',booking);
  assert.equal(created.status,201,await created.text());
  assert.equal((await request(bookingPath,'POST',booking)).status,200);
  assert.equal((await request(bookingPath,'POST',{...booking,token:randomBytes(32).toString('hex')})).status,409);
  const management = 'customer/appointment/';
  assert.equal((await request(management+'access','POST',{token:randomBytes(32).toString('hex')})).status,404);
  const moved = await request(management+'reschedule','POST',{token,date,start:slots.slots[1]});
  assert.equal(moved.status,200,await moved.clone().text());
  assert.equal((await moved.json()).start,slots.slots[1]);
  const cancelled = await request(management+'cancel','POST',{token});
  assert.equal(cancelled.status,200);
  assert.equal((await cancelled.json()).status,'cancelled');
  assert.equal((await request('auth/sign-out','POST',{})).status,200);
  assert.equal((await request('owner/agenda')).status,401);
});



