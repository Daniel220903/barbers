import type { MiddlewareHandler } from 'hono';
import type { OwnerBindings } from './auth';

const clientIp = (headers: Headers) => headers.get('CF-Connecting-IP') ?? 'unknown';

// Límite por IP para las escrituras públicas y de clientes. Cloudflare cuenta por ubicación,
// así que es una barrera contra abuso, no un contador exacto.
export const publicLimit: MiddlewareHandler<{ Bindings: OwnerBindings }> = async (c, next) => {
  if (c.req.method !== 'GET') {
    const { success } = await c.env.PUBLIC_LIMITER.limit({ key: clientIp(c.req.raw.headers) });
    if (!success) return c.json({ error: 'rate_limited' }, 429);
  }
  await next();
};

// Verifica el token de Turnstile en el servidor. Sin clave secreta configurada, rechaza.
export async function verifyTurnstile(env: Pick<OwnerBindings, 'TURNSTILE_SECRET_KEY'>, token: string | undefined, headers: Headers) {
  if (!env.TURNSTILE_SECRET_KEY || !token) return false;
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET_KEY);
  body.append('response', token);
  const ip = headers.get('CF-Connecting-IP');
  if (ip) body.append('remoteip', ip);
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const result = await response.json<{ success?: boolean }>();
    return result.success === true;
  } catch {
    return false;
  }
}
