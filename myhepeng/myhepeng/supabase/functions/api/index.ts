// MyHepeng — Edge Function `api`. Seluruh endpoint /api/v1/* dilayani router ini.
// URL publik: https://<project>.supabase.co/functions/v1/api/v1/...
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from '../_shared/server/env.ts';
import { account } from './routes/account.ts';
import { budgets } from './routes/budgets.ts';
import { connections } from './routes/connections.ts';
import { dashboard } from './routes/dashboard.ts';
import { exchange } from './routes/exchange.ts';
import { exportsRoute } from './routes/exports.ts';
import { imports } from './routes/imports.ts';
import { transactions } from './routes/transactions.ts';
import { wallets } from './routes/wallets.ts';
import { handleError } from './lib/http.ts';
import { requireAuth, type AppEnv } from './lib/context.ts';

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', cors({
  origin: env.allowedOrigin,
  allowHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-client-info', 'apikey'],
  allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
}));
app.onError(handleError);
app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Endpoint tidak ditemukan' } }, 404));

const v1 = new Hono<AppEnv>();

// --- publik ---
v1.get('/health', (c) => c.json({ data: { status: 'ok' } }));
// Webhook: belum ada provider resmi terverifikasi. Saat ada, wajib verifikasi signature + timestamp + idempotensi.
v1.post('/webhooks/:provider', (c) =>
  c.json({ error: { code: 'NOT_SUPPORTED', message: `Webhook untuk "${c.req.param('provider')}" belum tersedia` } }, 501));

// --- terautentikasi ---
v1.use('*', requireAuth);
for (const r of [account, wallets, transactions, dashboard, exchange, budgets, connections, imports, exportsRoute]) {
  v1.route('/', r);
}

app.route('/v1', v1);
Deno.serve(app.fetch);
