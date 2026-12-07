import { Hono } from 'hono';
import {
  idParam, transactionCreateSchema, transactionListQuery, transactionUpdateSchema, transferCreateSchema,
} from '../../_shared/shared/index.ts';
import { convertMinor } from '../../_shared/domain/index.ts';
import { ApiError, check, must, ok, parseBody, parseParams, parseQuery, pgToApi } from '../lib/http.ts';
import { admin, getProfile, type AppEnv, type Ctx } from '../lib/context.ts';
import { notifyBudgetThresholds } from '../lib/budgets.ts';
import { listTransactions } from '../lib/txlist.ts';
import { buildSnapshot, minorUnitOf, rateToDecimal, safeNumber } from '../lib/util.ts';

export const transactions = new Hono<AppEnv>();

interface WalletRow { id: string; currency_code: string; is_active: boolean }
async function loadWallet(c: Ctx, id: string): Promise<WalletRow> {
  const w = must(await c.get('db').from('wallets').select('id, currency_code, is_active').eq('id', id).maybeSingle(), 'Wallet tidak ditemukan') as WalletRow;
  if (!w.is_active) throw new ApiError(422, 'WALLET_INACTIVE', 'Wallet nonaktif tidak dapat dipakai untuk transaksi baru');
  return w;
}

function idempotencyKey(c: Ctx): string | null {
  const key = c.req.header('Idempotency-Key');
  if (key === undefined) return null;
  if (key.length < 8 || key.length > 100) throw new ApiError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key harus 8–100 karakter');
  return key;
}

async function insertTransaction(c: Ctx, row: Record<string, unknown>, key: string | null, rateStatus: string) {
  const db = c.get('db');
  const res = await db.from('transactions').insert(row).select('*').single();
  if (res.error) {
    if (res.error.code === '23505' && key && res.error.message.includes('transactions_idempotency_uq')) {
      const existing = must(await db.from('transactions').select('*').eq('idempotency_key', key).maybeSingle());
      return ok(c, existing, { idempotent_replay: true });
    }
    throw pgToApi(res.error);
  }
  return ok(c, res.data, { rate_status: rateStatus }, 201);
}

transactions.get('/transactions', async (c) => {
  const q = parseQuery(c, transactionListQuery);
  const { rows, total } = await listTransactions(c.get('db'), q);
  return ok(c, rows, { total, limit: q.limit, offset: q.offset });
});

transactions.get('/transactions/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  return ok(c, must(await c.get('db').from('transactions').select('*').eq('id', id).maybeSingle(), 'Transaksi tidak ditemukan'));
});

transactions.post('/transactions', async (c) => {
  const body = await parseBody(c, transactionCreateSchema);
  const key = idempotencyKey(c);
  const wallet = await loadWallet(c, body.wallet_id);
  const profile = await getProfile(c);
  const snap = await buildSnapshot(c, wallet.currency_code, BigInt(body.amount_minor));
  const row = {
    user_id: c.get('user').id,
    transaction_type: body.transaction_type,
    category_id: body.category_id ?? null,
    source_wallet_id: wallet.id,
    amount_minor: body.amount_minor,
    currency_code: wallet.currency_code,
    base_amount_minor: safeNumber(snap.baseAmountMinor),
    base_currency_code: profile.base_currency,
    exchange_rate: snap.rate,
    exchange_rate_timestamp: snap.rateTimestamp,
    description: body.description,
    notes: body.notes ?? null,
    transaction_date: body.transaction_date,
    source_type: 'manual',
    idempotency_key: key,
  };
  const response = await insertTransaction(c, row, key, snap.status);
  if (body.transaction_type === 'expense' && response.status === 201) {
    await notifyBudgetThresholds(c.get('db'), admin(), c.get('user').id, row, profile.timezone);
  }
  return response;
});

transactions.post('/transactions/transfer', async (c) => {
  const body = await parseBody(c, transferCreateSchema);
  const key = idempotencyKey(c);
  const [src, dst] = await Promise.all([loadWallet(c, body.source_wallet_id), loadWallet(c, body.destination_wallet_id)]);
  let destinationAmount = body.destination_amount_minor;
  if (src.currency_code === dst.currency_code) {
    if (destinationAmount !== undefined && destinationAmount !== body.amount_minor) {
      throw new ApiError(422, 'DESTINATION_AMOUNT_MISMATCH', 'Transfer satu mata uang harus bernilai sama di sumber dan tujuan');
    }
    destinationAmount = body.amount_minor;
  } else if (destinationAmount === undefined) {
    throw new ApiError(422, 'DESTINATION_AMOUNT_REQUIRED', `Isi jumlah yang diterima dalam ${dst.currency_code} (mata uang wallet tujuan berbeda)`);
  }
  const profile = await getProfile(c);
  const snap = await buildSnapshot(c, src.currency_code, BigInt(body.amount_minor));
  const row = {
    user_id: c.get('user').id,
    transaction_type: 'transfer',
    category_id: null,
    source_wallet_id: src.id,
    destination_wallet_id: dst.id,
    amount_minor: body.amount_minor,
    currency_code: src.currency_code,
    destination_amount_minor: destinationAmount,
    destination_currency_code: dst.currency_code,
    base_amount_minor: safeNumber(snap.baseAmountMinor),
    base_currency_code: profile.base_currency,
    exchange_rate: snap.rate,
    exchange_rate_timestamp: snap.rateTimestamp,
    description: body.description,
    notes: body.notes ?? null,
    transaction_date: body.transaction_date,
    source_type: 'manual',
    idempotency_key: key,
  };
  return insertTransaction(c, row, key, snap.status);
});

transactions.patch('/transactions/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  const body = await parseBody(c, transactionUpdateSchema);
  const db = c.get('db');
  const existing = must(await db.from('transactions').select('*').eq('id', id).maybeSingle(), 'Transaksi tidak ditemukan');
  const patch: Record<string, unknown> = {};

  if (existing.transaction_type === 'adjustment' && (body.amount_minor !== undefined || body.destination_amount_minor !== undefined || body.category_id !== undefined)) {
    throw new ApiError(422, 'ADJUSTMENT_IMMUTABLE', 'Transaksi penyesuaian saldo tidak dapat diubah nominalnya; hapus lalu rekonsiliasi ulang');
  }
  for (const k of ['category_id', 'transaction_date', 'description', 'notes'] as const) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (body.amount_minor !== undefined) {
    // snapshot kurs asli dipertahankan; hanya nominal basis yang dihitung ulang dengan kurs yang sama
    const rate = rateToDecimal(existing.exchange_rate);
    const from = await minorUnitOf(db, existing.currency_code);
    const to = await minorUnitOf(db, existing.base_currency_code);
    patch.amount_minor = body.amount_minor;
    patch.base_amount_minor = safeNumber(convertMinor(BigInt(body.amount_minor), from, to, rate));
    if (existing.transaction_type === 'transfer') {
      if (existing.currency_code === existing.destination_currency_code) patch.destination_amount_minor = body.amount_minor;
      else if (body.destination_amount_minor === undefined) {
        throw new ApiError(422, 'DESTINATION_AMOUNT_REQUIRED', 'Transfer lintas mata uang: isi juga jumlah yang diterima');
      }
    }
  }
  if (body.destination_amount_minor !== undefined && existing.transaction_type === 'transfer' && existing.currency_code !== existing.destination_currency_code) {
    patch.destination_amount_minor = body.destination_amount_minor;
  }
  if (Object.keys(patch).length === 0) return ok(c, existing);
  return ok(c, must(await db.from('transactions').update(patch).eq('id', id).select('*').maybeSingle()));
});

transactions.delete('/transactions/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  const { data, error } = await c.get('db').from('transactions').delete().eq('id', id).select('id');
  check(error);
  if (!data?.length) throw new ApiError(404, 'NOT_FOUND', 'Transaksi tidak ditemukan');
  return ok(c, { id });
});
