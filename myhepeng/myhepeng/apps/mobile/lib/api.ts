import { createApiClient } from '@myhepeng/api-client';
import { supabase } from './supabase';

export const api = createApiClient({
  baseUrl: `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/api/v1`,
  getAccessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
});
