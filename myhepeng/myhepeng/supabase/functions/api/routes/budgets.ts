import { Hono } from 'hono';
import { budgetCreateSchema, budgetUpdateSchema, idParam, type Budget } from '../../_shared/shared/index.ts';
import { ApiError, check, must, ok, parseBody, parseParams } from '../lib/http.ts';
import { getProfile, type AppEnv } from '../lib/context.ts';
import { computeUsage } from '../lib/budgets.ts';

export const budgets = new Hono<AppEnv>();

budgets.get('/budgets', async (c) => {
  const db = c.get('db');
  const profile = await getProfile(c);
  const archived = c.req.query('archived') === 'true';
  const { data, error } = await db.from('budgets').select('*').eq('is_archived', archived).order('created_at');
  check(error);
  const usage = await Promise.all(((data ?? []) as Budget[]).map((b) => computeUsage(db, b, profile.timezone)));
  return ok(c, usage);
});

budgets.post('/budgets', async (c) => {
  const body = await parseBody(c, budgetCreateSchema);
  const db = c.get('db');
  const profile = await getProfile(c);
  if (body.currency_code !== profile.base_currency) {
    throw new ApiError(422, 'BUDGET_CURRENCY_MISMATCH', `Anggaran harus dalam mata uang dasar (${profile.base_currency})`);
  }
  if (body.category_id) {
    const cat = must(await db.from('categories').select('transaction_type').eq('id', body.category_id).maybeSingle(), 'Kategori tidak ditemukan');
    if (cat.transaction_type !== 'expense') throw new ApiError(422, 'INVALID_CATEGORY', 'Anggaran hanya untuk kategori pengeluaran');
  }
  const row = must(await db.from('budgets').insert({ ...body, category_id: body.category_id ?? null, end_date: body.end_date ?? null, user_id: c.get('user').id }).select('*').single());
  return ok(c, row, undefined, 201);
});

budgets.patch('/budgets/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  const body = await parseBody(c, budgetUpdateSchema);
  return ok(c, must(await c.get('db').from('budgets').update(body).eq('id', id).select('*').maybeSingle(), 'Anggaran tidak ditemukan'));
});

budgets.delete('/budgets/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  const { data, error } = await c.get('db').from('budgets').delete().eq('id', id).select('id');
  check(error);
  if (!data?.length) throw new ApiError(404, 'NOT_FOUND', 'Anggaran tidak ditemukan');
  return ok(c, { id });
});
