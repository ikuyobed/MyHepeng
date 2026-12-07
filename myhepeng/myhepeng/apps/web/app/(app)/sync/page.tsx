'use client';
import { useQuery } from '@tanstack/react-query';
import { CsvImport } from '@/components/CsvImport';
import { PageHeader } from '@/components/Header';
import { Card, Empty, ErrorBox, Loading, StatusBadge } from '@/components/ui';
import { useApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useMe } from '@/lib/hooks';

export default function SyncPage() {
  const api = useApi();
  const { data: me } = useMe();
  const conns = useQuery({ queryKey: ['connections'], queryFn: () => api.connections.list() });
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';
  return (
    <>
      <PageHeader title="Synchronization" subtitle="Hanya baca. Tidak ada scraping, PIN, OTP, atau password yang pernah diminta." />
      <Card>
        <h2 className="mb-2 font-semibold">Status koneksi</h2>
        <ErrorBox error={conns.error} />
        {conns.isLoading ? <Loading /> : !conns.data?.length ? <Empty>Belum ada wallet.</Empty> : (
          <ul className="divide-y divide-line">
            {conns.data.map((c) => (
              <li key={c.wallet_id} className="space-y-1 py-3">
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{c.wallet_name}</span><StatusBadge status={c.connection_status} /></div>
                <p className="text-xs text-muted">{c.last_synced_at ? `Sinkron terakhir ${formatDateTime(c.last_synced_at, tz)}` : 'Belum pernah sinkron otomatis'}{c.note ? ` · ${c.note}` : ''}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <CsvImport />
    </>
  );
}
