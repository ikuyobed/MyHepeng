-- MyHepeng — 0004 realtime
-- Web & Android berlangganan perubahan transaksi/wallet milik pengguna (RLS tetap berlaku pada Realtime).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.transactions;
    alter publication supabase_realtime add table public.wallets;
    alter publication supabase_realtime add table public.budgets;
  end if;
end $$;
