import type { Context } from 'hono';
import { z, ZodError, type ZodTypeAny } from 'zod';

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

export const ok = <T>(c: Context, data: T, meta?: Record<string, unknown>, status: 200 | 201 = 200) =>
  c.json({ data, ...(meta ? { meta } : {}) }, status);

interface PgLike { code?: string; message?: string }
const isPgLike = (e: unknown): e is PgLike => typeof e === 'object' && e !== null && 'message' in e;

/** Terjemahkan error PostgREST/Postgres menjadi ApiError tanpa membocorkan detail internal. */
export function pgToApi(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const pg: PgLike = isPgLike(e) ? e : {};
  switch (pg.code) {
    case '23505': return new ApiError(409, 'DUPLICATE', 'Data yang sama sudah ada');
    case '23503': return new ApiError(409, 'REFERENCE_CONFLICT', 'Data masih dipakai oleh data lain atau referensinya tidak valid');
    case '23514': return new ApiError(422, 'CONSTRAINT_VIOLATION', pg.message ?? 'Data melanggar aturan integritas');
    case '22P02': case '22003': case '22007': case '22023':
      return new ApiError(422, 'INVALID_VALUE', 'Nilai tidak valid');
    case 'P0002': case 'PGRST116': return new ApiError(404, 'NOT_FOUND', 'Data tidak ditemukan');
    case '42501': return new ApiError(403, 'FORBIDDEN', 'Tidak diizinkan');
    default:
      console.error('Database error:', pg.code, pg.message);
      return new ApiError(500, 'INTERNAL', 'Terjadi kesalahan pada server');
  }
}

/** Lempar ApiError bila ada error dari supabase-js. */
export function check(error: unknown): void {
  if (error) throw pgToApi(error);
}

/** Ambil data; error -> ApiError, data kosong -> 404. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function must<T = any>(res: { data: unknown; error: unknown }, notFound = 'Data tidak ditemukan'): T {
  check(res.error);
  if (res.data === null || res.data === undefined) throw new ApiError(404, 'NOT_FOUND', notFound);
  return res.data as T;
}

export async function parseBody<S extends ZodTypeAny>(c: Context, schema: S): Promise<z.infer<S>> {
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Body harus berupa JSON');
  }
  return schema.parse(json);
}
export const parseQuery = <S extends ZodTypeAny>(c: Context, schema: S): z.infer<S> => schema.parse(c.req.query());
export const parseParams = <S extends ZodTypeAny>(c: Context, schema: S): z.infer<S> => schema.parse(c.req.param());

export function handleError(err: unknown, c: Context) {
  if (err instanceof ApiError) {
    return c.json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status as 400);
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return c.json({ error: { code: 'VALIDATION_FAILED', message: 'Input tidak valid', details } }, 422);
  }
  console.error('Unhandled error:', err);
  return c.json({ error: { code: 'INTERNAL', message: 'Terjadi kesalahan pada server' } }, 500);
}
