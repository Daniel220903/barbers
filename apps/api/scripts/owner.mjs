import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { hashPassword } from 'better-auth/crypto';
import { getPlatformProxy } from 'wrangler';

// Uso: node apps/api/scripts/owner.mjs <slug> <correo> [--remote]
// Con --remote escribe en la D1 de producción (env.production) mediante wrangler; requiere `wrangler login`.
const args = process.argv.slice(2);
const remote = args.includes('--remote');
const [slug, emailInput] = args.filter(arg => arg !== '--remote');
const email = emailInput?.trim().toLowerCase();
const config = fileURLToPath(new URL('../wrangler.jsonc', import.meta.url));

if (!remote) {
  const file = new URL('../.dev.vars', import.meta.url);
  const vars = await readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (!/^BETTER_AUTH_SECRET=/m.test(vars)) {
    await appendFile(file, '\nBETTER_AUTH_SECRET=' + randomBytes(48).toString('base64url') + '\n', { mode: 0o600 });
  }
  if (slug === '--init') process.exit(0);
}
const password = process.env.OWNER_PASSWORD;
if (!slug || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error('Se requiere el slug del negocio y un correo válido.');
}
// En producción se exigen al menos 8 caracteres; en local se conserva la regla anterior.
const minimum = remote ? 8 : 1;
if (!password || password.length < minimum || !/^[A-Za-z0-9!@#._-]{1,128}$/.test(password)) {
  throw new Error(`Usa de ${minimum} a 128 caracteres: letras A-Z, números o ! @ # . _ -`);
}

const id = randomUUID();
const now = new Date().toISOString();
const passwordHash = await hashPassword(password);

if (remote) {
  const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
  const sql = value => "'" + String(value).replaceAll("'", "''") + "'";
  const d1 = command => JSON.parse(execFileSync(process.execPath,
    [wrangler, 'd1', 'execute', 'DB', '--remote', '--env', 'production', '--config', config, '--json', '--yes', '--command', command],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
  // D1 remoto no garantiza que varias sentencias sean atómicas: se comprueba todo antes de escribir.
  const [check] = d1(`SELECT b.id, (SELECT count(*) FROM owners WHERE business_id = b.id) AS owners,
    (SELECT count(*) FROM user WHERE email = ${sql(email)}) AS users FROM businesses b WHERE b.slug = ${sql(slug)} AND b.active = 1`);
  const business = check.results[0];
  if (!business) throw new Error('Negocio inexistente o inactivo en producción.');
  if (business.owners > 0) throw new Error('Ese negocio ya tiene propietario.');
  if (business.users > 0) throw new Error('Ese correo ya está registrado.');
  d1([
    `INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (${sql(id)},'Propietario',${sql(email)},0,${sql(now)},${sql(now)})`,
    `INSERT INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES (${sql(randomUUID())},${sql(id)},'credential',${sql(id)},${sql(passwordHash)},${sql(now)},${sql(now)})`,
    `INSERT INTO owners VALUES (${sql(business.id)},${sql(id)},${Date.now()})`,
  ].join(';\n'));
  console.log('Propietario creado en producción.');
  process.exit(0);
}

const proxy = await getPlatformProxy({
  configPath: config,
  persist: { path: fileURLToPath(new URL('../.wrangler/state/v3', import.meta.url)) },
});
try {
  const db = proxy.env.DB;
  const business = await db.prepare('SELECT id FROM businesses WHERE slug = ? AND active = 1').bind(slug).first('id');
  if (!business) throw new Error('Negocio inexistente o inactivo.');
  await db.batch([
    db.prepare('INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,0,?,?)').bind(id,'Propietario',email,now,now),
    db.prepare('INSERT INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?)').bind(randomUUID(),id,'credential',id,passwordHash,now,now),
    db.prepare('INSERT INTO owners VALUES (?,?,?)').bind(business,id,Date.now()),
  ]);
  console.log('Propietario creado.');
} finally { await proxy.dispose(); }
