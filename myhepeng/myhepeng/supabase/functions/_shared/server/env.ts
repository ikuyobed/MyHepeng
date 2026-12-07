// Variabel SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY disuntik otomatis oleh Supabase.
const read = (name: string, fallback?: string): string => {
  const v = Deno.env.get(name) ?? fallback;
  if (v === undefined) throw new Error(`Environment variable ${name} belum diatur`);
  return v;
};

export const env = {
  get supabaseUrl() { return read('SUPABASE_URL'); },
  get anonKey() { return read('SUPABASE_ANON_KEY'); },
  get serviceRoleKey() { return read('SUPABASE_SERVICE_ROLE_KEY'); },
  get rateBaseUrl() { return read('EXCHANGE_RATE_BASE_URL', 'https://api.frankfurter.dev'); },
  get rateTtlSeconds() { return Number(read('EXCHANGE_RATE_TTL_SECONDS', '3600')); },
  get cronSecret() { return read('CRON_SECRET'); },
  get allowedOrigin() { return read('ALLOWED_ORIGIN', '*'); },
};
