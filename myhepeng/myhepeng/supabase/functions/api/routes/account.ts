import { Hono } from 'hono';
import { z } from 'zod';
import {
  categoryCreateSchema, categoryUpdateSchema, idParam, profileUpdateSchema,
} from '../../_shared/shared/index.ts';
import { ApiError, check, must, ok, parseBody, parseParams } from '../lib/http.ts';
import { admin, getProfile, type AppEnv } from '../lib/context.ts';
import { loadCurrencies } from '../lib/util.ts';

export const account = new Hono<AppEnv>();

account.get('/auth/me', async (c) => {
  const user = c.get('user');
  return ok(c, { user, profile: await getProfile(c) });
});

account.patch('/profile', async (c) => {
  const body = await parseBody(c, profileUpdateSchema);
  const db = c.get('db');
  const profile = await getProfile(c);
  if (body.base_currency && body.base_currency !== profile.base_currency) {
    const currency = (await loadCurrencies(db)).get(body.base_currency);
    if (!currency?.is_active) throw new ApiError(422, 'UNKNOWN_CURRENCY', 'Mata uang dasar tidak tersedia');
    const { count, error } = await db.from('transactions').select('id', { count: 'exact', head: true });
    check(error);
    if ((count ?? 0) > 0) {
      throw new ApiError(409, 'BASE_CURRENCY_LOCKED', 'Mata uang dasar tidak dapat diubah setelah ada transaksi, karena snapshot kurs historis memakai mata uang dasar saat ini.');
    }
  }
  const updated = must(await db.from('user_profiles').update(body).eq('user_id', c.get('user').id).select('*').single());
  return ok(c, updated);
});

account.get('/currencies', async (c) => {
  const { data, error } = await c.get('db').from('currencies').select('*').eq('is_active', true).order('code');
  check(error);
  return ok(c, data ?? []);
});

account.get('/categories', async (c) => {
  const { data, error } = await c.get('db').from('categories').select('id, name, transaction_type, icon, color, is_active')
    .order('transaction_type').order('name');
  check(error);
  return ok(c, data ?? []);
});

account.post('/categories', async (c) => {
  const body = await parseBody(c, categoryCreateSchema);
  const row = must(await c.get('db').from('categories').insert({ ...body, user_id: c.get('user').id }).select('*').single());
  return ok(c, row, undefined, 201);
});

account.patch('/categories/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  const body = await parseBody(c, categoryUpdateSchema);
  return ok(c, must(await c.get('db').from('categories').update(body).eq('id', id).select('*').single()));
});

// Hapus akun: menghapus pengguna di Supabase Auth; seluruh data keuangan ikut terhapus lewat ON DELETE CASCADE.
account.delete('/account', async (c) => {
  const { confirm } = await parseBody(c, z.object({ confirm: z.literal('HAPUS') }).strict());
  void confirm;
  const { error } = await admin().auth.admin.deleteUser(c.get('user').id);
  if (error) {
    console.error('deleteUser gagal:', error.message);
    throw new ApiError(500, 'DELETE_FAILED', 'Akun tidak dapat dihapus saat ini');
  }
  return ok(c, { deleted: true });
});
