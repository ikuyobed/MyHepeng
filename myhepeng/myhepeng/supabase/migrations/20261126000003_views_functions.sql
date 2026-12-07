-- MyHepeng — 0003 views, fungsi domain, audit, bootstrap pengguna baru

-- ---------------------------------------------------------------------------
-- Konversi minor unit antar mata uang. Pembulatan: half away from zero (numeric round).
-- ---------------------------------------------------------------------------
create or replace function public.convert_minor(p_amount_minor bigint, p_from text, p_to text, p_rate numeric)
returns bigint language sql stable set search_path = '' as $$
  select round(
           p_amount_minor::numeric / power(10::numeric, f.minor_unit::numeric)
           * p_rate
           * power(10::numeric, t.minor_unit::numeric)
         )::bigint
  from public.currencies f, public.currencies t
  where f.code = p_from and t.code = p_to;
$$;

-- ---------------------------------------------------------------------------
-- Saldo wallet = saldo awal + seluruh transaksi terkait (tidak pernah disimpan manual)
-- ---------------------------------------------------------------------------
create or replace view public.wallet_balances with (security_invoker = true) as
select
  w.id as wallet_id,
  w.user_id,
  w.currency_code,
  w.opening_balance_minor,
  w.opening_balance_minor + coalesce(m.delta_minor, 0) as current_balance_minor,
  m.last_transaction_at
from public.wallets w
left join lateral (
  select sum(x.delta_minor)::bigint as delta_minor, max(x.transaction_date) as last_transaction_at
  from (
    select t.transaction_date,
           case t.transaction_type
             when 'income'     then t.amount_minor
             when 'adjustment' then t.amount_minor      -- sudah bertanda
             else -t.amount_minor                       -- expense, transfer keluar
           end as delta_minor
    from public.transactions t
    where t.source_wallet_id = w.id
    union all
    select t.transaction_date, t.destination_amount_minor   -- transfer masuk
    from public.transactions t
    where t.destination_wallet_id = w.id
  ) x
) m on true;

create or replace view public.wallet_overview with (security_invoker = true) as
select
  w.id, w.user_id, w.wallet_name, w.provider, w.wallet_type, w.currency_code, w.is_active,
  b.current_balance_minor,
  b.last_transaction_at,
  coalesce(c.connection_status, 'manual_only') as connection_status,
  c.last_synced_at
from public.wallets w
join public.wallet_balances b on b.wallet_id = w.id
left join public.wallet_connections c on c.wallet_id = w.id;

-- ---------------------------------------------------------------------------
-- Ringkasan periode (mata uang dasar). Transfer & adjustment TIDAK dihitung.
-- p_to eksklusif.
-- ---------------------------------------------------------------------------
create or replace function public.get_period_summary(p_from timestamptz, p_to timestamptz)
returns table (
  base_currency       text,
  total_income_minor  bigint,
  total_expense_minor bigint,
  net_minor           bigint,
  transaction_count   bigint
)
language sql stable set search_path = '' as $$
  select
    t.base_currency_code,
    coalesce(sum(t.base_amount_minor) filter (where t.transaction_type = 'income'), 0)::bigint,
    coalesce(sum(t.base_amount_minor) filter (where t.transaction_type = 'expense'), 0)::bigint,
    (coalesce(sum(t.base_amount_minor) filter (where t.transaction_type = 'income'), 0)
     - coalesce(sum(t.base_amount_minor) filter (where t.transaction_type = 'expense'), 0))::bigint,
    count(*)
  from public.transactions t
  where t.user_id = (select auth.uid())
    and t.transaction_type in ('income', 'expense')
    and t.transaction_date >= p_from
    and t.transaction_date <  p_to
  group by t.base_currency_code;
$$;

create or replace function public.get_expense_by_category(p_from timestamptz, p_to timestamptz)
returns table (category_id uuid, category_name text, base_currency text, total_minor bigint)
language sql stable set search_path = '' as $$
  select t.category_id, coalesce(c.name, 'Uncategorized'), t.base_currency_code,
         sum(t.base_amount_minor)::bigint
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.user_id = (select auth.uid())
    and t.transaction_type = 'expense'
    and t.transaction_date >= p_from
    and t.transaction_date <  p_to
  group by t.category_id, c.name, t.base_currency_code
  order by 4 desc;
$$;

-- ---------------------------------------------------------------------------
-- Rekonsiliasi: samakan saldo aplikasi dengan saldo aktual lewat transaksi 'adjustment'.
-- Wallet non-IDR (non-base) wajib menyertakan kurs (diambil server dari exchange_rates).
-- ---------------------------------------------------------------------------
create or replace function public.reconcile_wallet(
  p_wallet_id            uuid,
  p_actual_balance_minor bigint,
  p_exchange_rate        numeric     default null,
  p_rate_timestamp       timestamptz default null,
  p_note                 text        default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_wallet  public.wallets%rowtype;
  v_current bigint;
  v_diff    bigint;
  v_base    text;
  v_rate    numeric;
  v_rate_ts timestamptz;
  v_tx_id   uuid;
begin
  select * into v_wallet from public.wallets where id = p_wallet_id;   -- RLS membatasi ke milik sendiri
  if not found then
    raise exception 'wallet not found' using errcode = 'P0002';
  end if;

  select b.current_balance_minor into v_current from public.wallet_balances b where b.wallet_id = p_wallet_id;
  v_diff := p_actual_balance_minor - v_current;
  if v_diff = 0 then
    return null;   -- sudah sinkron
  end if;

  select p.base_currency into v_base from public.user_profiles p where p.user_id = (select auth.uid());

  if v_wallet.currency_code = v_base then
    v_rate := 1;
    v_rate_ts := now();
  elsif p_exchange_rate is not null and p_exchange_rate > 0 then
    v_rate := p_exchange_rate;
    v_rate_ts := coalesce(p_rate_timestamp, now());
  else
    raise exception 'exchange rate required for non-base currency wallet' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.transactions (
    user_id, transaction_type, source_wallet_id, amount_minor, currency_code,
    base_amount_minor, base_currency_code, exchange_rate, exchange_rate_timestamp,
    description, notes, transaction_date, source_type
  ) values (
    v_wallet.user_id, 'adjustment', v_wallet.id, v_diff, v_wallet.currency_code,
    public.convert_minor(v_diff, v_wallet.currency_code, v_base, v_rate), v_base, v_rate, v_rate_ts,
    'Rekonsiliasi saldo', p_note, now(), 'reconciliation'
  ) returning id into v_tx_id;

  return v_tx_id;
end $$;

-- ---------------------------------------------------------------------------
-- Audit log untuk perubahan data keuangan penting
-- ---------------------------------------------------------------------------
create or replace function public.log_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;

  -- saat akun dihapus (cascade), user sudah hilang: jangan mencatat
  if not exists (select 1 from auth.users u where u.id = r.user_id) then
    return null;
  end if;

  insert into public.audit_logs (user_id, action, entity_type, entity_id, metadata)
  values (
    r.user_id, lower(tg_op), tg_table_name, r.id,
    jsonb_build_object(
      'before', case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
      'after',  case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
    )
  );
  return null;
end $$;
revoke execute on function public.log_audit() from public, anon, authenticated;

create trigger transactions_audit       after insert or update or delete on public.transactions       for each row execute function public.log_audit();
create trigger wallets_audit            after insert or update or delete on public.wallets            for each row execute function public.log_audit();
create trigger budgets_audit            after insert or update or delete on public.budgets            for each row execute function public.log_audit();
create trigger wallet_connections_audit after insert or update or delete on public.wallet_connections for each row execute function public.log_audit();

-- ---------------------------------------------------------------------------
-- Bootstrap pengguna baru: profil + kategori default
-- ---------------------------------------------------------------------------
create or replace function public.seed_default_categories(p_user_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.categories (user_id, name, transaction_type, icon) values
    (p_user_id, 'Food & Beverage',   'expense', 'utensils'),
    (p_user_id, 'Transportation',    'expense', 'car'),
    (p_user_id, 'Shopping',          'expense', 'shopping-bag'),
    (p_user_id, 'Entertainment',     'expense', 'clapperboard'),
    (p_user_id, 'Education',         'expense', 'graduation-cap'),
    (p_user_id, 'Technology',        'expense', 'cpu'),
    (p_user_id, 'Bills & Utilities', 'expense', 'receipt'),
    (p_user_id, 'Health',            'expense', 'heart-pulse'),
    (p_user_id, 'Subscription',      'expense', 'repeat'),
    (p_user_id, 'Travel',            'expense', 'plane'),
    (p_user_id, 'Personal Care',     'expense', 'sparkles'),
    (p_user_id, 'Other',             'expense', 'ellipsis'),
    (p_user_id, 'Salary',            'income',  'wallet'),
    (p_user_id, 'Freelance',         'income',  'laptop'),
    (p_user_id, 'Business',          'income',  'store'),
    (p_user_id, 'Allowance',         'income',  'hand-coins'),
    (p_user_id, 'Investment Income', 'income',  'trending-up'),
    (p_user_id, 'Gift',              'income',  'gift'),
    (p_user_id, 'Other',             'income',  'ellipsis')
  on conflict (user_id, transaction_type, name) do nothing;
$$;
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (user_id, email, display_name)
  values (
    new.id, new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1))
  );
  perform public.seed_default_categories(new.id);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
