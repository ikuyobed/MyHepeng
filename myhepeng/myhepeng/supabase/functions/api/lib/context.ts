import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@supabase/supabase-js';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { env } from '../../_shared/server/env.ts';
import { adminClient } from '../../_shared/server/rates.ts';
import type { Profile } from '../../_shared/shared/index.ts';
import { ApiError, check } from './http.ts';

export type AppEnv = {
  Variables: {
    user: { id: string; email: string | null };
    db: SupabaseClient; // klien dengan JWT pengguna -> RLS berlaku
    profile?: Profile;
  };
};
export type Ctx = Context<AppEnv>;

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Token tidak ada');
  const db = createClient(env.supabaseUrl, env.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new ApiError(401, 'UNAUTHENTICATED', 'Sesi tidak valid atau kedaluwarsa');
  c.set('user', { id: data.user.id, email: data.user.email ?? null });
  c.set('db', db);
  await next();
});

export const admin = (): SupabaseClient => adminClient();

export async function getProfile(c: Ctx): Promise<Profile> {
  const cached = c.get('profile');
  if (cached) return cached;
  const { data, error } = await c.get('db').from('user_profiles').select('*').eq('user_id', c.get('user').id).maybeSingle();
  check(error);
  if (!data) throw new ApiError(404, 'PROFILE_NOT_FOUND', 'Profil belum dibuat');
  c.set('profile', data as Profile);
  return data as Profile;
}
