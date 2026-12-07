-- MyHepeng — pgTAP: invarian keuangan inti. Jalankan: `supabase test db`.
-- STATUS: ditulis tetapi BELUM dijalankan (tidak ada PostgreSQL di lingkungan pembuatnya). Perbaiki bila ada error.
begin;
select plan(15);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local');

-- Bertindak sebagai pengguna A (auth.uid() membaca klaim ini)
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select is((select count(*)::int from public.categories where user_id = '11111111-1111-1111-1111-111111111111'), 19, 'kategori default dibuat saat signup');
select is((select base_currency from public.user_profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'IDR', 'profil dibuat dengan mata uang dasar IDR');

insert into public.wallets (id, user_id, wallet_name, provider, wallet_type, currency_code, opening_balance_minor) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'BCA',      'bca',    'bank_account',   'IDR', 50000000),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'GoPay',    'gopay',  'digital_wallet', 'IDR', 0),
  ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'USD Cash', 'custom', 'cash',           'USD', 0);

-- income 1.000.000, expense 250.000, transfer 300.000 BCA -> GoPay (nominal dalam minor unit, IDR = 2 desimal)
insert into public.transactions (user_id, transaction_type, source_wallet_id, amount_minor, currency_code, base_amount_minor, base_currency_code, description, transaction_date) values
  ('11111111-1111-1111-1111-111111111111', 'income',  'aaaaaaaa-0000-0000-0000-000000000001', 100000000, 'IDR', 100000000, 'IDR', 'gaji',  now()),
  ('11111111-1111-1111-1111-111111111111', 'expense', 'aaaaaaaa-0000-0000-0000-000000000001',  25000000, 'IDR',  25000000, 'IDR', 'makan', now());
insert into public.transactions (user_id, transaction_type, source_wallet_id, destination_wallet_id, amount_minor, currency_code, destination_amount_minor, destination_currency_code, base_amount_minor, base_currency_code, transaction_date) values
  ('11111111-1111-1111-1111-111111111111', 'transfer', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 30000000, 'IDR', 30000000, 'IDR', 30000000, 'IDR', now());

select is((select current_balance_minor from public.wallet_balances where wallet_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 95000000::bigint, 'saldo BCA = awal + income - expense - transfer keluar');
select is((select current_balance_minor from public.wallet_balances where wallet_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 30000000::bigint, 'saldo GoPay = transfer masuk');

select is((select total_income_minor  from public.get_period_summary(now() - interval '1 day', now() + interval '1 day')), 100000000::bigint, 'ringkasan: pemasukan tidak termasuk transfer');
select is((select total_expense_minor from public.get_period_summary(now() - interval '1 day', now() + interval '1 day')),  25000000::bigint, 'ringkasan: pengeluaran tidak termasuk transfer');

select throws_ok($$ insert into public.transactions (user_id, transaction_type, source_wallet_id, destination_wallet_id, amount_minor, currency_code, destination_amount_minor, destination_currency_code, base_amount_minor, base_currency_code, transaction_date)
  values ('11111111-1111-1111-1111-111111111111', 'transfer', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 100, 'IDR', 100, 'IDR', 100, 'IDR', now()) $$,
  '23514', null, 'transfer ke wallet yang sama ditolak');

select throws_ok($$ insert into public.transactions (user_id, transaction_type, source_wallet_id, amount_minor, currency_code, base_amount_minor, base_currency_code, transaction_date)
  values ('11111111-1111-1111-1111-111111111111', 'expense', 'aaaaaaaa-0000-0000-0000-000000000003', 100, 'IDR', 100, 'IDR', now()) $$,
  '23514', null, 'mata uang transaksi harus sama dengan mata uang wallet');

insert into public.transactions (user_id, transaction_type, source_wallet_id, amount_minor, currency_code, base_amount_minor, base_currency_code, external_transaction_id, transaction_date)
  values ('11111111-1111-1111-1111-111111111111', 'expense', 'aaaaaaaa-0000-0000-0000-000000000002', 100, 'IDR', 100, 'IDR', 'EXT-1', now());
select throws_ok($$ insert into public.transactions (user_id, transaction_type, source_wallet_id, amount_minor, currency_code, base_amount_minor, base_currency_code, external_transaction_id, transaction_date)
  values ('11111111-1111-1111-1111-111111111111', 'expense', 'aaaaaaaa-0000-0000-0000-000000000002', 100, 'IDR', 100, 'IDR', 'EXT-1', now()) $$,
  '23505', null, 'external_transaction_id yang sama ditolak (anti-duplikat impor)');

select is(public.convert_minor(10000, 'USD', 'IDR', '16000.5'), 160005000::bigint, 'convert_minor: USD 100 @ 16000.5 = Rp1.600.050');

-- rekonsiliasi: saldo aktual BCA 900.000 (di aplikasi 950.000) -> adjustment -50.000
select isnt(public.reconcile_wallet('aaaaaaaa-0000-0000-0000-000000000001', 90000000), null, 'rekonsiliasi membuat transaksi penyesuaian');
select is((select current_balance_minor from public.wallet_balances where wallet_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 90000000::bigint, 'saldo sesuai saldo aktual setelah rekonsiliasi');
select is((select total_expense_minor from public.get_period_summary(now() - interval '1 day', now() + interval '1 day')), 25000000::bigint, 'penyesuaian tidak dihitung sebagai pengeluaran');

select throws_ok($$ delete from public.wallets where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$, '23503', null, 'wallet bertransaksi tidak bisa dihapus');

-- RLS: pengguna B tidak melihat data A
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
set local role authenticated;
create temp table rls_b as select (select count(*) from public.wallets)::int as wallets, (select count(*) from public.transactions)::int as txs;
reset role;
select is((select wallets + txs from rls_b), 0, 'RLS: pengguna lain tidak melihat wallet/transaksi A');

select * from finish();
rollback;
