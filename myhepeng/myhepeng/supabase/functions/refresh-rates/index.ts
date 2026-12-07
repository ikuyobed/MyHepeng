// Dipanggil terjadwal (Supabase Cron / pg_cron + pg_net) dengan header `x-cron-secret`.
// Mengambil kurs dari provider dan menyimpannya; tidak dapat dipanggil oleh klien biasa.
import { env } from '../_shared/server/env.ts';
import { adminClient, FrankfurterProvider, refreshRates } from '../_shared/server/rates.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  if (req.headers.get('x-cron-secret') !== env.cronSecret) return new Response('Unauthorized', { status: 401 });
  try {
    const written = await refreshRates(adminClient(), new FrankfurterProvider());
    return Response.json({ ok: true, pairs: written, at: new Date().toISOString() });
  } catch (e) {
    console.error('refresh-rates gagal:', (e as Error).message);
    return Response.json({ ok: false, error: 'REFRESH_FAILED' }, { status: 502 });
  }
});
