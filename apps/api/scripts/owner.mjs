import { randomBytes, randomUUID } from 'node:crypto';
import { appendFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { hashPassword } from 'better-auth/crypto';
import { getPlatformProxy } from 'wrangler';

const [slug, emailInput] = process.argv.slice(2);
const email = emailInput?.trim().toLowerCase();
const file = new URL('../.dev.vars', import.meta.url);
const vars = await readFile(file, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
if (!/^BETTER_AUTH_SECRET=/m.test(vars)) {
  await appendFile(file, '\nBETTER_AUTH_SECRET=' + randomBytes(48).toString('base64url') + '\n', { mode: 0o600 });
}
if (slug === '--init') process.exit(0);
const password = process.env.OWNER_PASSWORD;
if (!slug || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error('Se requiere el slug del negocio y un correo válido.');
}
if (!password || !/^[A-Za-z0-9!@#._-]{1,128}$/.test(password)) {
  throw new Error('Usa de 1 a 128 caracteres: letras A-Z, números o ! @ # . _ -');
}
const proxy = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
  persist: { path: fileURLToPath(new URL('../.wrangler/state/v3', import.meta.url)) },
});
try {
  const db = proxy.env.DB;
  const business = await db.prepare('SELECT id FROM businesses WHERE slug = ? AND active = 1').bind(slug).first('id');
  if (!business) throw new Error('Negocio inexistente o inactivo.');
  const id = randomUUID();
  const now = new Date().toISOString();
  await db.batch([
    db.prepare('INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,0,?,?)').bind(id,'Propietario',email,now,now),
    db.prepare('INSERT INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?)').bind(randomUUID(),id,'credential',id,await hashPassword(password),now,now),
    db.prepare('INSERT INTO owners VALUES (?,?,?)').bind(business,id,Date.now()),
  ]);
  console.log('Propietario creado.');
} finally { await proxy.dispose(); }

