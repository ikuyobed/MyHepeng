-- MyHepeng — 0002 security (RLS, grants, storage)
-- Prinsip: deny by default. Setiap baris data keuangan hanya terlihat oleh pemiliknya (user_id).
-- Edge Function memakai klien Supabase dengan JWT pengguna, jadi RLS tetap berlaku.
-- service_role (melewati RLS) hanya untuk: refresh kurs, webhook, sync terjadwal, penyimpanan token.

-- anon tidak boleh menyentuh apa pun di schema public
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on functions from anon;

-- ---------------------------------------------------------------------------
-- Tabel dengan CRUD penuh milik pemilik
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['wallets', 'categories', 'budgets', 'transactions',
                           'import_batches', 'transaction_attachments']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))',
      t || '_owner_all', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Profil: baca + ubah sendiri (baris dibuat oleh trigger signup)
-- ---------------------------------------------------------------------------
alter table public.user_profiles enable row level security;
create policy user_profiles_select on public.user_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_profiles_update on public.user_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Referensi bersama: baca saja
-- ---------------------------------------------------------------------------
alter table public.currencies enable row level security;
create policy currencies_read on public.currencies for select to authenticated using (true);

alter table public.exchange_rates enable row level security;
create policy exchange_rates_read on public.exchange_rates for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Ditulis server saja (status koneksi harus mencerminkan verifikasi server, bukan klaim klien)
-- ---------------------------------------------------------------------------
alter table public.wallet_connections enable row level security;
create policy wallet_connections_select on public.wallet_connections for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.sync_logs enable row level security;
create policy sync_logs_select on public.sync_logs for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.audit_logs enable row level security;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Notifikasi: dibuat server; pemilik boleh baca, tandai dibaca, hapus
-- ---------------------------------------------------------------------------
alter table public.notifications enable row level security;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Storage: bucket privat untuk bukti transaksi, path = {user_id}/{transaction_id}/{file}
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy attachments_owner_all on storage.objects for all to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
