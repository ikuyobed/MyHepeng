import type {
  ApiEnvelope, ApiErrorBody, Budget, BudgetUsage, Category, ConnectionSummary, ConvertResult,
  DashboardData, Currency, ImportBatch, ImportPreview, Profile, RateHistoryPoint, RateInfo,
  ReconcileResult, StatisticsData, Transaction, Wallet, WalletOverview,
} from '@myhepeng/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  /** Contoh: `${SUPABASE_URL}/functions/v1/api/v1` */
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

type Query = Record<string, string | number | boolean | undefined | null>;
interface RequestOptions { query?: Query; body?: unknown; idempotencyKey?: string }

export const newIdempotencyKey = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function createApiClient(options: ApiClientOptions) {
  const doFetch = options.fetchImpl ?? fetch;

  async function raw<T>(method: string, path: string, opts: RequestOptions = {}): Promise<ApiEnvelope<T>> {
    const token = await options.getAccessToken();
    if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Belum masuk');
    const url = new URL(`${options.baseUrl.replace(/\/$/, '')}${path}`);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    const res = await doFetch(url.toString(), {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* respons bukan JSON */
    }
    if (!res.ok) {
      const err = (json as ApiErrorBody | null)?.error;
      throw new ApiError(res.status, err?.code ?? 'HTTP_ERROR', err?.message ?? `Permintaan gagal (${res.status})`, err?.details);
    }
    return json as ApiEnvelope<T>;
  }

  const get = async <T>(path: string, query?: Query): Promise<T> => (await raw<T>('GET', path, { query })).data;
  const send = async <T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> =>
    (await raw<T>(method, path, { body, idempotencyKey })).data;

  type NewTx = {
    transaction_type: 'income' | 'expense'; wallet_id: string; category_id?: string | null;
    amount_minor: number; transaction_date: string; description?: string; notes?: string | null;
  };
  type NewTransfer = {
    source_wallet_id: string; destination_wallet_id: string; amount_minor: number;
    destination_amount_minor?: number; transaction_date: string; description?: string; notes?: string | null;
  };
  type TxFilter = {
    wallet_id?: string; category_id?: string; type?: string; from?: string; to?: string;
    q?: string; limit?: number; offset?: number;
  };

  return {
    me: () => get<{ user: { id: string; email: string | null }; profile: Profile }>('/auth/me'),
    updateProfile: (b: Partial<Pick<Profile, 'display_name' | 'base_currency' | 'timezone'>>) => send<Profile>('PATCH', '/profile', b),

    deleteAccount: (confirm: 'HAPUS') => send<{ deleted: boolean }>('DELETE', '/account', { confirm }),

    dashboard: (q?: { range?: string; from?: string; to?: string }) => get<DashboardData>('/dashboard', q),
    statistics: (q?: { range?: string; from?: string; to?: string; bucket?: 'day' | 'month' }) => get<StatisticsData>('/dashboard/statistics', q),

    categories: () => get<Category[]>('/categories'),
    createCategory: (b: { name: string; transaction_type: 'income' | 'expense'; icon?: string | null; color?: string | null }) => send<Category>('POST', '/categories', b),
    updateCategory: (id: string, b: Partial<Pick<Category, 'name' | 'icon' | 'color' | 'is_active'>>) => send<Category>('PATCH', `/categories/${id}`, b),

    wallets: {
      list: (includeInactive = false) => get<WalletOverview[]>('/wallets', { include_inactive: includeInactive }),
      get: (id: string) => get<Wallet>(`/wallets/${id}`),
      create: (b: { wallet_name: string; provider?: string; wallet_type: Wallet['wallet_type']; currency_code: string; opening_balance_minor?: number }) => send<Wallet>('POST', '/wallets', b),
      update: (id: string, b: Partial<Pick<Wallet, 'wallet_name' | 'opening_balance_minor' | 'is_active'>>) => send<Wallet>('PATCH', `/wallets/${id}`, b),
      remove: (id: string) => send<{ id: string }>('DELETE', `/wallets/${id}`),
      balance: (id: string) => get<{ wallet_id: string; currency_code: string; opening_balance_minor: number; current_balance_minor: number }>(`/wallets/${id}/balance`),
      transactions: (id: string, q?: TxFilter) => raw<Transaction[]>('GET', `/wallets/${id}/transactions`, { query: q }),
      reconcile: (id: string, b: { actual_balance_minor: number; note?: string }) => send<ReconcileResult>('POST', `/wallets/${id}/reconcile`, b),
    },

    transactions: {
      list: (q?: TxFilter) => raw<Transaction[]>('GET', '/transactions', { query: q }),
      get: (id: string) => get<Transaction>(`/transactions/${id}`),
      create: (b: NewTx, idempotencyKey = newIdempotencyKey()) => send<Transaction>('POST', '/transactions', b, idempotencyKey),
      transfer: (b: NewTransfer, idempotencyKey = newIdempotencyKey()) => send<Transaction>('POST', '/transactions/transfer', b, idempotencyKey),
      update: (id: string, b: Partial<Pick<Transaction, 'category_id' | 'amount_minor' | 'destination_amount_minor' | 'transaction_date' | 'description' | 'notes'>>) => send<Transaction>('PATCH', `/transactions/${id}`, b),
      remove: (id: string) => send<{ id: string }>('DELETE', `/transactions/${id}`),
    },

    currencies: () => get<Currency[]>('/currencies'),
    rates: {
      latest: (base = 'USD', quotes?: string[]) => get<RateInfo[]>('/exchange-rates', { base, quotes: quotes?.join(',') }),
      history: (base: string, quote: string, days = 90) => get<RateHistoryPoint[]>('/exchange-rates/history', { base, quote, days }),
      convert: (b: { amount_minor: number; from: string; to: string }) => send<ConvertResult>('POST', '/exchange-rates/convert', b),
    },

    budgets: {
      list: () => get<BudgetUsage[]>('/budgets'),
      create: (b: { category_id?: string | null; budget_name: string; amount_minor: number; currency_code: string; period_type: Budget['period_type']; start_date: string; end_date?: string | null }) => send<Budget>('POST', '/budgets', b),
      update: (id: string, b: Partial<Pick<Budget, 'budget_name' | 'amount_minor' | 'end_date' | 'is_archived'>>) => send<Budget>('PATCH', `/budgets/${id}`, b),
      remove: (id: string) => send<{ id: string }>('DELETE', `/budgets/${id}`),
    },

    connections: {
      list: () => get<ConnectionSummary[]>('/connections'),
    },

    imports: {
      preview: (b: { wallet_id: string; file_name: string; csv_text: string; mapping: unknown }) => send<ImportPreview>('POST', '/imports/csv/preview', b),
      confirm: (b: { wallet_id: string; file_name: string; csv_text: string; mapping: unknown }) => send<ImportBatch>('POST', '/imports/csv/confirm', b),
      history: () => get<ImportBatch[]>('/imports/history'),
    },

    /** Ekspor mengembalikan file CSV mentah (bukan envelope JSON). */
    exportTransactions: async (q?: { from?: string; to?: string }): Promise<string> => {
      const token = await options.getAccessToken();
      if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Belum masuk');
      const url = new URL(`${options.baseUrl.replace(/\/$/, '')}/exports/transactions`);
      for (const [k, v] of Object.entries(q ?? {})) if (v) url.searchParams.set(k, v);
      const res = await doFetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new ApiError(res.status, 'EXPORT_FAILED', 'Ekspor gagal');
      return res.text();
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
