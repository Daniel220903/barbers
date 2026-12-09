import { customerLoyalty } from './loyalty';
import { bookings } from './bookings';
import { owner } from './owner';
import { ownerAuth, type OwnerBindings } from './auth';
import { Hono } from 'hono';
import { catalogSchema, slugSchema, healthPath, type Health } from '@micrositios/shared';
import { checkDatabase, getPublicCatalog } from '@micrositios/database';
import { publicLimit } from './protection';

const app = new Hono<{ Bindings: OwnerBindings }>();

app.get(healthPath, async (c) => {
  const ok = await checkDatabase(c.env.DB).catch(() => false);
  c.header('Cache-Control', 'no-store');
  return c.json({ ok } satisfies Health, ok ? 200 : 503);
});

app.use('/api/public/*', publicLimit);
app.use('/api/customer/*', publicLimit);

app.get('/api/public/:slug/catalog', async (c) => {
  c.header('Cache-Control', 'no-store');
  const slug = slugSchema.safeParse(c.req.param('slug'));
  if (!slug.success) return c.json({ error: 'invalid_slug' }, 400);
  const catalog = await getPublicCatalog(c.env.DB, slug.data);
  if (!catalog) return c.json({ error: 'not_found' }, 404);
  return c.json(catalogSchema.parse({ ...catalog, turnstileSiteKey: c.env.TURNSTILE_SITE_KEY }));
});

app.route('/api', bookings);
app.route('/api/owner', owner);
app.route('/api/customer/loyalty', customerLoyalty);
app.post('/api/auth/*', async c => {
  if (!['/api/auth/sign-in/email','/api/auth/sign-out'].includes(c.req.path)) return c.notFound();
  if (c.req.header('Origin') !== new URL(c.env.BETTER_AUTH_URL).origin) return c.json({ error: 'origin' },403);
  const result = await ownerAuth(c.env).handler(c.req.raw);
  const response = new Response(result.body, result);
  response.headers.set('Cache-Control', 'no-store');
  return response;
});

export default app;





