import { Hono } from 'hono';
import {
  idParam, reconcileSchema, transactionListQuery, walletCreateSchema, walletListQuery, walletUpdateSchema,
} from '../../_shared/shared/index.ts';
import { resolveRate } from '../../_shared/domain/index.ts';
import { ApiError, check, must, ok, parseBody, parseParams, parseQuery } from '../lib/http.ts';
import { getProfile, type AppEnv } from '../lib/context.ts';
import { listTransactions } from '../lib/txlist.ts';
import { loadCurrencies, loadRatesFor } from '../lib/util.ts';

export const wallets = new Hono<AppEnv>();

wallets.get('/wallets', async (c) => {
  const q = parseQuery(c, walletListQuery);
  let query = c.get('db').from('wallet_overview').select('*').order('wallet_name');
  if (q.include_inactive === 'false') query = query.eq('is_active', true);
  const { data, error } = await query;
  check(error);
  return ok(c, data ?? []);
});

wallets.post('/wallets', async (c) => {
  const body = await parseBody(c, walletCreateSchema);
  const db = c.get('db');
  if (!(await loadCurrencies(db)).get(body.currency_code)?.is_active) {
    throw new ApiError(422, 'UNKNOWN_CURRENCY', `Mata uang ${body.currency_code} tidak tersedia`);
  }
  const row = must(await db.from('wallets').insert({ ...body, user_id: c.get('user').id }).select('*').single());
  return ok(c, row, undefined, 201);
});

wallets.get('/wallets/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  return ok(c, must(await c.get('db').from('wallets').select('*').eq('id', id).maybeSingle(), 'Wallet tidak ditemukan'));
});

wallets.patch('/wallets/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  const body = await parseBody(c, walletUpdateSchema);
  return ok(c, must(await c.get('db').from('wallets').update(body).eq('id', id).select('*').maybeSingle(), 'Wallet tidak ditemukan'));
});

wallets.delete('/wallets/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  const { data, error } = await c.get('db').from('wallets').delete().eq('id', id).select('id');
  if (error?.code === '23503') {
    throw new ApiError(409, 'WALLET_HAS_TRANSACTIONS', 'Wallet memiliki transaksi atau riwayat impor. Nonaktifkan (arsipkan) wallet ini sebagai gantinya.');
  }
  check(error);
  if (!data?.length) throw new ApiError(404, 'NOT_FOUND', 'Wallet tidak ditemukan');
  return ok(c, { id });
});

wallets.get('/wallets/:id/balance', async (c) => {
  const { id } = parseParams(c, idParam);
  const row = must(await c.get('db').from('wallet_balances').select('*').eq('wallet_id', id).maybeSingle(), 'Wallet tidak ditemukan');
  return ok(c, row);
});

wallets.get('/wallets/:id/transactions', async (c) => {
  const { id } = parseParams(c, idParam);
  const q = parseQuery(c, transactionListQuery);
  const { rows, total } = await listTransactions(c.get('db'), { ...q, wallet_id: id });
  return ok(c, rows, { total, limit: q.limit, offset: q.offset });
});

wallets.post('/wallets/:id/reconcile', async (c) => {
  const { id } = parseParams(c, idParam);
  const body = await parseBody(c, reconcileSchema);
  const db = c.get('db');
  const wallet = must(await db.from('wallets').select('id, currency_code').eq('id', id).maybeSingle(), 'Wallet tidak ditemukan');
  const profile = await getProfile(c);
  let rate: string | null = null;
  let rateTs: string | null = null;
  if (wallet.currency_code !== profile.base_currency) {
    const { rates } = await loadRatesFor();
    const resolved = resolveRate(rates, wallet.currency_code, profile.base_currency, new Date());
    if (!resolved) throw new ApiError(503, 'RATE_UNAVAILABLE', 'Kurs belum tersedia untuk rekonsiliasi wallet ini');
    rate = resolved.rate;
    rateTs = resolved.fetchedAt;
  }
  const { data, error } = await db.rpc('reconcile_wallet', {
    p_wallet_id: id,
    p_actual_balance_minor: body.actual_balance_minor,
    p_exchange_rate: rate,
    p_rate_timestamp: rateTs,
    p_note: body.note ?? null,
  });
  check(error);
  return ok(c, {
    transaction_id: (data as string | null) ?? null,
    message: data ? 'Saldo disesuaikan dengan transaksi penyesuaian' : 'Saldo sudah sesuai, tidak ada perubahan',
  });
});
