'use client';
import { createApiClient, type ApiClient } from '@myhepeng/api-client';
import { supabaseBrowser } from './supabase/client';

let api: ApiClient | null = null;

export function useApi(): ApiClient {
  api ??= createApiClient({
    baseUrl: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/api/v1`,
    getAccessToken: async () => (await supabaseBrowser().auth.getSession()).data.session?.access_token ?? null,
  });
  return api;
}
