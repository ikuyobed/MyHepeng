-- MyHepeng — 0001 core schema
-- Tabel inti, constraint, index, dan trigger integritas data.
-- Konvensi: uang = bigint dalam minor unit; kurs = numeric; timestamp = timestamptz (UTC).

-- ---------------------------------------------------------------------------
-- Helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- currencies (data referensi; mata uang baru = INSERT baris baru)
-- ---------------------------------------------------------------------------
create table public.currencies (
  code       text primary key check (code ~ '^[A-Z]{3}$'),
  name       text not null,
  symbol     text not null,
  minor_unit smallint not null check (minor_unit between 0 and 4),
  is_active  boolean not null default true
);

insert into public.currencies (code, name, symbol, minor_unit) values
  ('IDR', 'Indonesian Rupiah',   'Rp', 2),
  ('USD', 'United States Dollar','$',  2),
  ('EUR', 'Euro',                '€',  2),
  ('SGD', 'Singapore Dollar',    'S$', 2),
  ('JPY', 'Japanese Yen',        '¥',  0),
  ('GBP', 'British Pound',       '£',  2),
  ('AUD', 'Australian Dollar',   'A$', 2),
  ('MYR', 'Malaysian Ringgit',   'RM', 2);

-- ---------------------------------------------------------------------------
-- user_profiles
-- ---------------------------------------------------------------------------
create table public.user_profiles (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references auth.users (id) on delete cascade,
  display_name  text not null default '',
  email         text,
  avatar_url    text,
  base_currency text not null default 'IDR' references public.currencies (code),
  timezone      text not null default 'Asia/Jakarta',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- wallets
-- ---------------------------------------------------------------------------
create table public.wallets (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  wallet_name           text not null check (length(btrim(wallet_name)) between 1 and 80),
  provider              text not null default 'custom',  -- gopay, dana, ovo, shopeepay, bca, bri, mandiri, bni, cash, custom
  wallet_type           text not null check (wallet_type in ('digital_wallet', 'bank_account', 'cash', 'custom')),
  currency_code         text not null references public.currencies (code),
  opening_balance_minor bigint not null default 0,
  is_active             boolean not null default true,   -- false = diarsipkan/dinonaktifkan
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, user_id)                                   -- target FK komposit
);
create unique index wallets_user_active_name_uq on public.wallets (user_id, lower(wallet_name)) where is_active;

create or replace function public.guard_wallet_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.currency_code <> old.currency_code and exists (
    select 1 from public.transactions t
    where t.source_wallet_id = old.id or t.destination_wallet_id = old.id
  ) then
    raise exception 'wallet currency cannot change after transactions exist'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table public.categories (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  name             text not null check (length(btrim(name)) between 1 and 60),
  transaction_type text not null check (transaction_type in ('income', 'expense')),
  icon             text,
  color            text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  is_active        boolean not null default true,
  unique (id, user_id),
  unique (user_id, transaction_type, name)
);

-- ---------------------------------------------------------------------------
-- import_batches (dibuat sebelum transactions karena direferensikan)
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  wallet_id       uuid not null,
  file_name       text not null,
  file_hash       text not null,                          -- sha256 isi file
  import_status   text not null default 'pending'
                  check (import_status in ('pending', 'previewed', 'importing', 'completed', 'failed', 'cancelled')),
  total_rows      integer not null default 0 check (total_rows >= 0),
  successful_rows integer not null default 0 check (successful_rows >= 0),
  skipped_rows    integer not null default 0 check (skipped_rows >= 0),  -- duplikat
  failed_rows     integer not null default 0 check (failed_rows >= 0),
  error_report    jsonb,                                  -- [{row, column, message}]
  created_at      timestamptz not null default now(),
  unique (id, user_id),
  foreign key (wallet_id, user_id) references public.wallets (id, user_id) on delete restrict
);
-- file yang sama tidak boleh diimpor dua kali ke wallet yang sama
create unique index import_batches_completed_file_uq
  on public.import_batches (user_id, wallet_id, file_hash) where import_status = 'completed';

-- ---------------------------------------------------------------------------
-- transactions
--   income     : + amount ke source wallet
--   expense    : - amount dari source wallet
--   transfer   : - amount dari source, + destination_amount ke destination (SATU baris => atomik)
--   adjustment : amount BERTANDA (+/-) pada source wallet; bukan pemasukan/pengeluaran
-- ---------------------------------------------------------------------------
create table public.transactions (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references auth.users (id) on delete cascade,
  transaction_type          text not null check (transaction_type in ('income', 'expense', 'transfer', 'adjustment')),
  category_id               uuid,
  source_wallet_id          uuid not null,
  destination_wallet_id     uuid,
  amount_minor              bigint not null,
  currency_code             text not null references public.currencies (code),
  destination_amount_minor  bigint,
  destination_currency_code text references public.currencies (code),
  -- snapshot kurs saat transaksi dicatat; tidak pernah dihitung ulang
  base_amount_minor         bigint not null,
  base_currency_code        text not null references public.currencies (code),
  exchange_rate             numeric(30, 12) not null default 1 check (exchange_rate > 0),
  exchange_rate_timestamp   timestamptz,
  description               text not null default '',
  notes                     text,
  transaction_date          timestamptz not null,
  source_type               text not null default 'manual'
                            check (source_type in ('manual', 'csv_import', 'api_sync', 'recurring', 'reconciliation')),
  external_transaction_id   text,
  idempotency_key           text,
  import_batch_id           uuid,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),

  unique (id, user_id),
  foreign key (source_wallet_id, user_id)      references public.wallets (id, user_id)        on delete restrict,
  foreign key (destination_wallet_id, user_id) references public.wallets (id, user_id)        on delete restrict,
  foreign key (category_id, user_id)           references public.categories (id, user_id)     on delete restrict,
  foreign key (import_batch_id, user_id)       references public.import_batches (id, user_id) on delete restrict,

  constraint tx_amount_sign check (
    (transaction_type in ('income', 'expense', 'transfer') and amount_minor > 0)
    or (transaction_type = 'adjustment' and amount_minor <> 0)
  ),
  constraint tx_base_sign check (
    (amount_minor > 0 and base_amount_minor >= 0) or (amount_minor < 0 and base_amount_minor <= 0)
  ),
  constraint tx_transfer_shape check (
    (
      transaction_type = 'transfer'
      and destination_wallet_id is not null
      and destination_wallet_id <> source_wallet_id
      and destination_amount_minor is not null and destination_amount_minor > 0
      and destination_currency_code is not null
      and category_id is null
    ) or (
      transaction_type <> 'transfer'
      and destination_wallet_id is null
      and destination_amount_minor is null
      and destination_currency_code is null
    )
  ),
  constraint tx_adjustment_no_category check (transaction_type <> 'adjustment' or category_id is null)
);

create index transactions_user_date_idx   on public.transactions (user_id, transaction_date desc);
create index transactions_source_idx      on public.transactions (source_wallet_id, transaction_date desc);
create index transactions_destination_idx on public.transactions (destination_wallet_id) where destination_wallet_id is not null;
create index transactions_category_idx    on public.transactions (user_id, category_id) where category_id is not null;
create index transactions_batch_idx       on public.transactions (import_batch_id) where import_batch_id is not null;
-- anti-duplikat impor/sinkronisasi dan retry klien
create unique index transactions_external_uq
  on public.transactions (user_id, source_wallet_id, external_transaction_id) where external_transaction_id is not null;
create unique index transactions_idempotency_uq
  on public.transactions (user_id, idempotency_key) where idempotency_key is not null;

-- Validasi lintas-tabel yang tidak bisa dinyatakan dengan CHECK
create or replace function public.validate_transaction()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_src_currency text;
  v_src_active   boolean;
  v_dst_currency text;
  v_cat_type     text;
begin
  select w.currency_code, w.is_active into v_src_currency, v_src_active
  from public.wallets w where w.id = new.source_wallet_id;

  if new.currency_code <> v_src_currency then
    raise exception 'currency_code must match source wallet currency (%)', v_src_currency
      using errcode = 'check_violation';
  end if;

  if not v_src_active and (tg_op = 'INSERT' or new.source_wallet_id is distinct from old.source_wallet_id) then
    raise exception 'source wallet is inactive' using errcode = 'check_violation';
  end if;

  if new.transaction_type = 'transfer' then
    select w.currency_code into v_dst_currency from public.wallets w where w.id = new.destination_wallet_id;
    if new.destination_currency_code <> v_dst_currency then
      raise exception 'destination_currency_code must match destination wallet currency (%)', v_dst_currency
        using errcode = 'check_violation';
    end if;
    if v_src_currency = v_dst_currency and new.destination_amount_minor <> new.amount_minor then
      raise exception 'same-currency transfer must have destination_amount_minor = amount_minor'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.category_id is not null then
    select c.transaction_type into v_cat_type from public.categories c where c.id = new.category_id;
    if v_cat_type <> new.transaction_type then
      raise exception 'category type (%) does not match transaction type (%)', v_cat_type, new.transaction_type
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $$;

create trigger transactions_validate before insert or update on public.transactions
  for each row execute function public.validate_transaction();
create trigger wallets_guard_update before update on public.wallets
  for each row execute function public.guard_wallet_update();

-- ---------------------------------------------------------------------------
-- budgets (category_id NULL = anggaran total)
-- ---------------------------------------------------------------------------
create table public.budgets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  category_id   uuid,
  budget_name   text not null check (length(btrim(budget_name)) between 1 and 80),
  amount_minor  bigint not null check (amount_minor > 0),
  currency_code text not null references public.currencies (code),
  period_type   text not null check (period_type in ('weekly', 'monthly', 'annual')),
  start_date    date not null,
  end_date      date,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  unique (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete restrict
);
create index budgets_user_active_idx on public.budgets (user_id) where not is_archived;

-- ---------------------------------------------------------------------------
-- exchange_rates (histori; ditulis hanya oleh server/service role)
-- ---------------------------------------------------------------------------
create table public.exchange_rates (
  id             uuid primary key default gen_random_uuid(),
  base_currency  text not null references public.currencies (code),
  quote_currency text not null references public.currencies (code),
  exchange_rate  numeric(30, 12) not null check (exchange_rate > 0),  -- 1 base = rate quote
  provider       text not null,
  fetched_at     timestamptz not null default now(),
  expires_at     timestamptz not null,                                 -- lewat = STALE
  check (base_currency <> quote_currency),
  unique (base_currency, quote_currency, provider, fetched_at)
);
create index exchange_rates_pair_idx on public.exchange_rates (base_currency, quote_currency, fetched_at desc);

-- ---------------------------------------------------------------------------
-- wallet_connections / sync_logs
-- ---------------------------------------------------------------------------
create table public.wallet_connections (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references auth.users (id) on delete cascade,
  wallet_id                 uuid not null,
  provider                  text not null,
  connection_status         text not null default 'manual_only'
                            check (connection_status in ('connected', 'disconnected', 'pending_authorization',
                                                         'syncing', 'sync_failed', 'manual_only', 'not_supported')),
  authorization_type        text not null default 'none'
                            check (authorization_type in ('none', 'oauth', 'partner_api', 'webhook', 'csv_import')),
  encrypted_token_reference text,   -- REFERENSI ke secret store (mis. Supabase Vault), bukan token itu sendiri
  last_synced_at            timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  unique (id, user_id),
  unique (wallet_id),
  foreign key (wallet_id, user_id) references public.wallets (id, user_id) on delete cascade
);

create table public.sync_logs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  connection_id     uuid not null,
  sync_status       text not null check (sync_status in ('running', 'succeeded', 'partial', 'failed')),
  records_processed integer not null default 0,
  records_imported  integer not null default 0,
  records_skipped   integer not null default 0,
  error_message     text,
  started_at        timestamptz not null default now(),
  completed_at      timestamptz,
  foreign key (connection_id, user_id) references public.wallet_connections (id, user_id) on delete cascade
);
create index sync_logs_connection_idx on public.sync_logs (connection_id, started_at desc);

-- ---------------------------------------------------------------------------
-- transaction_attachments (file ada di Storage bucket privat "attachments")
-- ---------------------------------------------------------------------------
create table public.transaction_attachments (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  transaction_id uuid not null,
  file_path      text not null,   -- {user_id}/{transaction_id}/{filename}
  file_type      text not null,   -- MIME type
  uploaded_at    timestamptz not null default now(),
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete cascade
);
create index transaction_attachments_tx_idx on public.transaction_attachments (transaction_id);

-- ---------------------------------------------------------------------------
-- notifications / audit_logs
-- ---------------------------------------------------------------------------
create table public.notifications (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  title             text not null,
  message           text not null,
  notification_type text not null
                    check (notification_type in ('budget_50', 'budget_80', 'budget_100', 'budget_exceeded',
                                                 'sync_failed', 'rate_stale', 'system')),
  dedupe_key        text,         -- mis. 'budget:<id>:2026-11:80' agar ambang tidak dikirim berulang
  is_read           boolean not null default false,
  created_at        timestamptz not null default now()
);
create unique index notifications_dedupe_uq on public.notifications (user_id, dedupe_key) where dedupe_key is not null;
create index notifications_unread_idx on public.notifications (user_id, created_at desc) where not is_read;

create table public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  action      text not null check (action in ('insert', 'update', 'delete')),
  entity_type text not null,
  entity_id   uuid not null,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_user_idx on public.audit_logs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger user_profiles_updated_at     before update on public.user_profiles     for each row execute function public.set_updated_at();
create trigger wallets_updated_at           before update on public.wallets           for each row execute function public.set_updated_at();
create trigger transactions_updated_at      before update on public.transactions      for each row execute function public.set_updated_at();
create trigger budgets_updated_at           before update on public.budgets           for each row execute function public.set_updated_at();
create trigger wallet_connections_updated_at before update on public.wallet_connections for each row execute function public.set_updated_at();
