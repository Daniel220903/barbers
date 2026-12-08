import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { getPlatformProxy, unstable_splitSqlQuery } from 'wrangler';

test('local D1 domain constraints', async (t) => {
  const proxy = await getPlatformProxy({
    configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
    persist: false,
  });
  t.after(() => proxy.dispose());
  const db = proxy.env.DB;
  const root = new URL('../../../packages/database/', import.meta.url);
  async function apply(path) {
    const sql = await readFile(new URL(path, root), 'utf8');
    await db.batch(unstable_splitSqlQuery(sql).map((part) => db.prepare(part)));
  }
  for (const name of (await readdir(new URL('migrations/', root))).sort()) {
    await apply('migrations/' + name);
  }
  await apply('seed.sql');
  await apply('seed.sql');
  const { results: demos } = await db.prepare(`SELECT b.id, count(s.id) AS services
    FROM businesses b JOIN services s ON s.business_id = b.id GROUP BY b.id ORDER BY b.id`).all();
  assert.deepEqual(demos.map((demo) => demo.services), [4, 4, 4]);
  const business = demos[2].id;
  const service = await db.prepare("SELECT id FROM services WHERE business_id = ? AND name = 'Corte'").bind(business).first('id');
  const { results: resources } = await db.prepare('SELECT id FROM resources WHERE business_id = ? ORDER BY id').bind(business).all();
  const run = (sql, ...args) => db.prepare(sql).bind(...args).run();
  await assert.rejects(run('INSERT INTO resource_services VALUES (?, ?, ?)', demos[0].id, resources[0].id, service), /FOREIGN KEY/);
  await run("INSERT INTO customers VALUES ('customer', ?, 'Demo', '+12025550100', 0)", business);
  const book = (id, start, resource, customer = 'customer') => run(`INSERT INTO appointments
    (id, business_id, customer_id, resource_id, service_id, service_name_snapshot, price_minor_snapshot,
     duration_minutes_snapshot, currency_snapshot, start_at, end_at, status, source, idempotency_key,
     request_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'Corte', 20000, 30, 'MXN', ?, ?, 'confirmed', 'web', ?, 'test', 0, 0)`,
    id, business, customer, resource, service, start, start + 1800000, id);
  const race = await Promise.allSettled(['a','b'].map((id) => book(id, 0, resources[0].id)));
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
  assert.match(String(race.find((r) => r.status === 'rejected').reason), /overlap/);
  await assert.rejects(book('other', 0, resources[1].id), /overlap/);
  await book('next', 1800000, resources[0].id);
  await assert.rejects(run("UPDATE appointments SET start_at = 0, end_at = 1800000 WHERE id = ?", 'next'), /overlap/);
  assert.equal(await db.prepare("SELECT start_at FROM appointments WHERE id = 'next'").first('start_at'), 1800000);
  await run("INSERT INTO customers VALUES ('second', ?, 'Demo', '+12025550101', 0)", business);
  const future = Date.now() + 86400000;
  await book('first-parallel', future, resources[0].id);
  await assert.rejects(run('UPDATE services SET active=0 WHERE id=?',service), /conflicting_appointments/);
  await book('second-parallel', future, resources[1].id, 'second');
  await assert.rejects(run("UPDATE business_settings SET capacity_mode='single' WHERE business_id=?", business), /conflicting_appointments/);
  await run("UPDATE appointments SET status='cancelled' WHERE id=?", 'second-parallel');
  await run("UPDATE business_settings SET capacity_mode='single' WHERE business_id=?", business);
  await assert.rejects(book('blocked', future, resources[1].id, 'second'), /overlap/);
  await book('adjacent', future + 1800000, resources[1].id, 'second');
  await assert.rejects(run("UPDATE appointments SET start_at=?,end_at=? WHERE id='adjacent'",future,future+1800000), /overlap/);
  const setCount = count => run("UPDATE business_settings SET capacity_mode='resource', simultaneous_barbers=? WHERE business_id=?", count, business);
  await setCount(2);
  const pool = 'pool:' + business;
  const start = future + 86400000;
  await run("INSERT INTO customers VALUES ('third', ?, 'Demo', '+12025550102', 0)", business);
  await book('pool-a', start, pool);
  await book('pool-b', start + 1800000, pool, 'second');
  // La cita intermedia coincide con dos citas consecutivas, pero el pico solo es dos.
  await book('bridge', start + 900000, pool, 'third');
  await assert.rejects(book('full', start, pool, 'second'), /overlap/);
  await assert.rejects(setCount(1), /conflicting_appointments/);
  await assert.rejects(run("UPDATE appointments SET start_at=?,end_at=? WHERE id='pool-b'", start,start+1800000), /overlap/);
  await setCount(3);
  await book('full', start, pool, 'second');
  await assert.rejects(book('same-client', start, pool, 'second'), /overlap/);
  const visit = () => run("INSERT INTO visits VALUES ('visit', ?, 'customer', ?, 'next', 0, 'key', 0)", business, service);
  await assert.rejects(visit(), /invalid_appointment/);
  await run("UPDATE appointments SET status = 'completed' WHERE id = ?", 'next');
  await visit();
  const version = await db.prepare('SELECT id FROM loyalty_program_versions WHERE business_id = ?').bind(business).first('id');
  await run("INSERT INTO loyalty_cycles VALUES ('cycle', ?, 'customer', ?, 'open', 0, NULL)", business, version);
  await run("INSERT INTO loyalty_transactions VALUES ('stamp', ?, 'cycle', 'visit', 0)", business);
  await assert.rejects(run("INSERT INTO loyalty_transactions VALUES ('repeat', ?, 'cycle', 'visit', 0)", business), /UNIQUE/);
  await assert.rejects(run("INSERT INTO loyalty_rewards VALUES ('reward', ?, 'cycle', 'Corte', 0, NULL, NULL)", business), /incomplete_cycle/);
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, []);
});



