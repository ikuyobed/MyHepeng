import type { SupabaseClient } from '@supabase/supabase-js';
import { Hono } from 'hono';
import {
  buildDedupeKeys, convertMinor, localDateToUtc, parseStatement, resolveRate, sha256Hex, toExternalIds,
} from '../../_shared/domain/index.ts';
import { csvImportSchema } from '../../_shared/shared/index.ts';
import { ApiError, check, must, ok, parseBody } from '../lib/http.ts';
import { getProfile, type AppEnv, type Ctx } from '../lib/context.ts';
import { loadRatesFor, minorUnitOf, safeNumber } from '../lib/util.ts';

export const imports = new Hono<AppEnv>();

interface Analysis {
  walletId: string;
  walletCurrency: string;
  fileHash: string;
  alreadyImported: boolean;
  rows: ReturnType<typeof parseStatement>['rows'];
  errors: ReturnType<typeof parseStatement>['errors'];
  externalIds: string[];
  duplicate: boolean[];
}

async function existingIds(db: SupabaseClient, walletId: string, ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from('transactions').select('external_transaction_id')
      .eq('source_wallet_id', walletId).in('external_transaction_id', ids.slice(i, i + 100));
    check(error);
    for (const r of data ?? []) found.add((r as { external_transaction_id: string }).external_transaction_id);
  }
  return found;
}

async function analyze(c: Ctx): Promise<Analysis & { fileName: string }> {
  const body = await parseBody(c, csvImportSchema);
  const db = c.get('db');
  const wallet = must(await db.from('wallets').select('id, currency_code, is_active').eq('id', body.wallet_id).maybeSingle(), 'Wallet tidak ditemukan');
  if (!wallet.is_active) throw new ApiError(422, 'WALLET_INACTIVE', 'Wallet nonaktif tidak dapat menerima impor');
  const minor = await minorUnitOf(db, wallet.currency_code);
  const parsed = parseStatement(body.csv_text, body.mapping, minor);
  const keys = buildDedupeKeys(parsed.rows);
  const externalIds = await toExternalIds(parsed.rows, keys);
  const seen = await existingIds(db, wallet.id, externalIds);
  const fileHash = await sha256Hex(body.csv_text);
  const { data: batch, error } = await db.from('import_batches').select('id').eq('wallet_id', wallet.id)
    .eq('file_hash', fileHash).eq('import_status', 'completed').limit(1);
  check(error);
  return {
    walletId: wallet.id, walletCurrency: wallet.currency_code, fileHash, fileName: body.file_name,
    alreadyImported: (batch?.length ?? 0) > 0, rows: parsed.rows, errors: parsed.errors, externalIds,
    duplicate: externalIds.map((id) => seen.has(id)),
  };
}

imports.post('/imports/csv/preview', async (c) => {
  const a = await analyze(c);
  const dupCount = a.duplicate.filter(Boolean).length;
  return ok(c, {
    file_hash: a.fileHash,
    already_imported: a.alreadyImported,
    total_rows: a.rows.length + a.errors.length,
    new_rows: a.rows.length - dupCount,
    duplicate_rows: dupCount,
    error_rows: a.errors.length,
    errors: a.errors.slice(0, 100).map((e) => ({ row_number: e.rowNumber, message: e.message })),
    preview: a.rows.slice(0, 200).map((r, i) => ({
      row_number: r.rowNumber, date: r.date, description: r.description,
      amount_minor: safeNumber(r.amountMinor), status: a.duplicate[i] ? 'duplicate' : 'new',
    })),
  });
});

async function confirmImport(c: Ctx) {
  const a = await analyze(c);
  if (a.alreadyImported) throw new ApiError(409, 'ALREADY_IMPORTED', 'File yang sama sudah pernah diimpor ke wallet ini');
  const db = c.get('db');
  const profile = await getProfile(c);
  const userId = c.get('user').id;

  // satu kurs untuk seluruh batch; dicatat pada setiap transaksi sebagai snapshot
  let rate = '1';
  let rateTs = new Date().toISOString();
  if (a.walletCurrency !== profile.base_currency) {
    const resolved = resolveRate((await loadRatesFor()).rates, a.walletCurrency, profile.base_currency, new Date());
    if (!resolved) throw new ApiError(503, 'RATE_UNAVAILABLE', 'Kurs belum tersedia untuk mengimpor ke wallet ini');
    rate = resolved.rate;
    rateTs = resolved.fetchedAt;
  }
  const fromMinor = await minorUnitOf(db, a.walletCurrency);
  const toMinor = await minorUnitOf(db, profile.base_currency);

  const batch = must(await db.from('import_batches').insert({
    user_id: userId, wallet_id: a.walletId, file_name: a.fileName, file_hash: a.fileHash,
    import_status: 'importing', total_rows: a.rows.length + a.errors.length,
  }).select('*').single());

  const todo = a.rows.map((r, i) => ({ r, id: a.externalIds[i]!, dup: a.duplicate[i]! })).filter((x) => !x.dup);
  const errorReport: Array<{ row: number; message: string }> = a.errors.map((e) => ({ row: e.rowNumber, message: e.message }));
  let imported = 0;
  let failed = a.errors.length;

  for (let i = 0; i < todo.length; i += 200) {
    const chunk = todo.slice(i, i + 200);
    const payload = chunk.map(({ r, id }) => {
      const abs = r.amountMinor < 0n ? -r.amountMinor : r.amountMinor;
      return {
        user_id: userId,
        transaction_type: r.amountMinor < 0n ? 'expense' : 'income',
        source_wallet_id: a.walletId,
        amount_minor: safeNumber(abs),
        currency_code: a.walletCurrency,
        base_amount_minor: safeNumber(convertMinor(abs, fromMinor, toMinor, rate)),
        base_currency_code: profile.base_currency,
        exchange_rate: rate,
        exchange_rate_timestamp: rateTs,
        description: r.description,
        transaction_date: localDateToUtc(r.date, profile.timezone).toISOString(),
        source_type: 'csv_import',
        external_transaction_id: id,
        import_batch_id: batch.id,
      };
    });
    const { error } = await db.from('transactions').insert(payload); // satu chunk = satu statement (atomik)
    if (error) {
      failed += chunk.length;
      for (const { r } of chunk) errorReport.push({ row: r.rowNumber, message: `Gagal menyimpan (${error.code ?? 'error'})` });
    } else imported += chunk.length;
  }

  const skipped = a.duplicate.filter(Boolean).length;
  const status = imported === 0 && todo.length > 0 ? 'failed' : 'completed';
  const finalBatch = must(await db.from('import_batches').update({
    import_status: status, successful_rows: imported, skipped_rows: skipped, failed_rows: failed,
    error_report: errorReport.slice(0, 500),
  }).eq('id', batch.id).select('*').single());
  return ok(c, finalBatch, undefined, 201);
}

imports.post('/imports/csv/confirm', confirmImport);
imports.post('/transactions/import', confirmImport);

imports.get('/imports/history', async (c) => {
  const { data, error } = await c.get('db').from('import_batches')
    .select('id, wallet_id, file_name, import_status, total_rows, successful_rows, skipped_rows, failed_rows, created_at')
    .order('created_at', { ascending: false }).limit(100);
  check(error);
  return ok(c, data ?? []);
});
