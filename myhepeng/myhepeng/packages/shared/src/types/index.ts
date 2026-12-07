/** Bentuk data yang dikembalikan API (snake_case, nominal = integer minor unit). */

export type RateStatus = 'LIVE' | 'STALE';
export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment';
export type WalletType = 'digital_wallet' | 'bank_account' | 'cash' | 'custom';
export type ConnectionStatus =
  | 'connected' | 'disconnected' | 'pending_authorization' | 'syncing' | 'sync_failed' | 'manual_only' | 'not_supported';

export interface Currency { code: string; name: string; symbol: string; minor_unit: number; is_active: boolean }

export interface Profile {
  id: string; user_id: string; display_name: string; email: string | null;
  avatar_url: string | null; base_currency: string; timezone: string;
}

export interface Category {
  id: string; name: string; transaction_type: 'income' | 'expense';
  icon: string | null; color: string | null; is_active: boolean;
}

export interface Wallet {
  id: string; wallet_name: string; provider: string; wallet_type: WalletType; currency_code: string;
  opening_balance_minor: number; is_active: boolean; created_at: string; updated_at: string;
}

export interface WalletOverview {
  id: string; wallet_name: string; provider: string; wallet_type: WalletType; currency_code: string;
  is_active: boolean; current_balance_minor: number; last_transaction_at: string | null;
  connection_status: ConnectionStatus; last_synced_at: string | null;
}

export interface Transaction {
  id: string; transaction_type: TransactionType; category_id: string | null;
  source_wallet_id: string; destination_wallet_id: string | null;
  amount_minor: number; currency_code: string;
  destination_amount_minor: number | null; destination_currency_code: string | null;
  base_amount_minor: number; base_currency_code: string;
  exchange_rate: number; exchange_rate_timestamp: string | null;
  description: string; notes: string | null; transaction_date: string;
  source_type: 'manual' | 'csv_import' | 'api_sync' | 'recurring' | 'reconciliation';
  external_transaction_id: string | null; import_batch_id: string | null;
  created_at: string; updated_at: string;
}

export interface Budget {
  id: string; category_id: string | null; budget_name: string; amount_minor: number; currency_code: string;
  period_type: 'weekly' | 'monthly' | 'annual'; start_date: string; end_date: string | null; is_archived: boolean;
}
export interface BudgetUsage extends Budget {
  period_start: string | null; period_end_exclusive: string | null;
  spent_minor: number; remaining_minor: number; percent: number;
  level: 'ok' | 'warn50' | 'warn80' | 'reached100' | 'exceeded' | 'inactive';
}

export interface RateInfo {
  base: string; quote: string; rate: string; provider: string;
  fetched_at: string; expires_at: string; status: RateStatus;
  path: 'identity' | 'direct' | 'inverse' | 'cross';
  change_percent: number | null;
}
export interface ConvertResult {
  amount_minor: number; from: string; to: string; converted_minor: number;
  rate: string; status: RateStatus; fetched_at: string; provider: string;
}
export interface RateHistoryPoint { fetched_at: string; rate: string; provider: string }

export interface DashboardTotals {
  total_balance_minor: number;
  /** false bila ada wallet non-IDR tanpa kurs sehingga total belum lengkap. */
  balance_complete: boolean;
  available_balance_minor: number;
  income_minor: number;
  expense_minor: number;
  savings_minor: number;
}
export interface DashboardData {
  base_currency: string; timezone: string; period: { from: string; to: string };
  totals: DashboardTotals;
  budget: BudgetUsage | null;
  wallets: Array<WalletOverview & { balance_base_minor: number | null }>;
  recent_transactions: Transaction[];
  expense_by_category: Array<{ category_id: string | null; total_minor: number }>;
  rate_status: RateStatus | null;
}
export interface StatisticsData {
  base_currency: string; period: { from: string; to: string }; bucket: 'day' | 'month';
  series: Array<{ bucket: string; income_minor: number; expense_minor: number }>;
  expense_by_category: Array<{ category_id: string | null; total_minor: number }>;
  wallet_distribution: Array<{ wallet_id: string; wallet_name: string; balance_base_minor: number }>;
  currency_distribution: Array<{ currency_code: string; balance_base_minor: number }>;
}

export interface ConnectionSummary {
  wallet_id: string; wallet_name: string; provider: string;
  connection_id: string | null; connection_status: ConnectionStatus;
  authorization_type: string; last_synced_at: string | null; note: string;
}
export interface ImportPreview {
  file_hash: string; already_imported: boolean; total_rows: number; new_rows: number;
  duplicate_rows: number; error_rows: number;
  errors: Array<{ row_number: number; message: string }>;
  preview: Array<{ row_number: number; date: string; description: string; amount_minor: number; status: 'new' | 'duplicate' }>;
}
export interface ImportBatch {
  id: string; wallet_id: string; file_name: string; import_status: string;
  total_rows: number; successful_rows: number; skipped_rows: number; failed_rows: number; created_at: string;
}
export interface ReconcileResult { transaction_id: string | null; message: string }

export interface ApiEnvelope<T> { data: T; meta?: { total?: number; limit?: number; offset?: number; [k: string]: unknown } }
export interface ApiErrorBody { error: { code: string; message: string; details?: unknown } }
