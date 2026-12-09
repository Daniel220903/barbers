import { betterAuth } from 'better-auth';

export type OwnerBindings = { DB: D1Database; BETTER_AUTH_SECRET: string; BETTER_AUTH_URL: string;
  TURNSTILE_SITE_KEY: string; TURNSTILE_SECRET_KEY: string; PUBLIC_LIMITER: RateLimit };
export function ownerAuth(env: OwnerBindings) {
  if (!env.BETTER_AUTH_SECRET || !env.BETTER_AUTH_URL) throw new Error('Missing auth configuration');
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    emailAndPassword: { enabled: true, disableSignUp: true },
    rateLimit: { enabled: true, storage: 'database' },
    session: { expiresIn: 8 * 3600, cookieCache: { enabled: false } },
  });
}
