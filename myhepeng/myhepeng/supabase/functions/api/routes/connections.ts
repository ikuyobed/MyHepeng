import { Hono } from 'hono';
import { idParam, type ConnectionSummary } from '../../_shared/shared/index.ts';
import { ApiError, check, must, ok, parseParams } from '../lib/http.ts';
import { admin, type AppEnv } from '../lib/context.ts';

export const connections = new Hono<AppEnv>();

const NOT_VERIFIED =
  'Integrasi API resmi belum diverifikasi untuk provider ini. Gunakan impor CSV atau input transaksi manual.';

connections.get('/connections', async (c) => {
  const db = c.get('db');
  const [w, conn] = await Promise.all([
    db.from('wallets').select('id, wallet_name, provider').eq('is_active', true).order('wallet_name'),
    db.from('wallet_connections').select('*'),
  ]);
  check(w.error);
  check(conn.error);
  const byWallet = new Map((conn.data ?? []).map((r: { wallet_id: string }) => [r.wallet_id, r]));
  const out: ConnectionSummary[] = (w.data ?? []).map((wallet: { id: string; wallet_name: string; provider: string }) => {
    const row = byWallet.get(wallet.id) as Record<string, string | null> | undefined;
    return {
      wallet_id: wallet.id,
      wallet_name: wallet.wallet_name,
      provider: wallet.provider,
      connection_id: row?.id ?? null,
      connection_status: (row?.connection_status ?? 'manual_only') as ConnectionSummary['connection_status'],
      authorization_type: row?.authorization_type ?? 'none',
      last_synced_at: row?.last_synced_at ?? null,
      note: row ? '' : NOT_VERIFIED,
    };
  });
  return ok(c, out);
});

// Tidak ada adapter provider resmi yang terverifikasi: jangan pernah mengklaim koneksi berhasil.
connections.post('/connections/:provider/start', (c) => {
  throw new ApiError(409, 'NOT_SUPPORTED', `Provider "${c.req.param('provider')}": ${NOT_VERIFIED}`);
});
connections.post('/connections/:id/sync', () => {
  throw new ApiError(409, 'NOT_SUPPORTED', NOT_VERIFIED);
});

connections.get('/connections/:id/status', async (c) => {
  const { id } = parseParams(c, idParam);
  return ok(c, must(await c.get('db').from('wallet_connections').select('*').eq('id', id).maybeSingle(), 'Koneksi tidak ditemukan'));
});

connections.get('/connections/:id/logs', async (c) => {
  const { id } = parseParams(c, idParam);
  const { data, error } = await c.get('db').from('sync_logs').select('*').eq('connection_id', id)
    .order('started_at', { ascending: false }).limit(100);
  check(error);
  return ok(c, data ?? []);
});

connections.delete('/connections/:id', async (c) => {
  const { id } = parseParams(c, idParam);
  must(await c.get('db').from('wallet_connections').select('id').eq('id', id).maybeSingle(), 'Koneksi tidak ditemukan'); // cek kepemilikan (RLS)
  const { error } = await admin().from('wallet_connections').delete().eq('id', id); // tulis hanya oleh server
  check(error);
  return ok(c, { id });
});
