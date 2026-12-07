import { z } from 'zod';
import { currencyCode, positiveMinor, uuid, ymd } from './common.ts';

export const budgetCreateSchema = z
  .object({
    category_id: uuid.nullish(), // kosong = anggaran total
    budget_name: z.string().trim().min(1).max(80),
    amount_minor: positiveMinor,
    currency_code: currencyCode,
    period_type: z.enum(['weekly', 'monthly', 'annual']),
    start_date: ymd,
    end_date: ymd.nullish(),
  })
  .strict()
  .refine((o) => !o.end_date || o.end_date >= o.start_date, { message: 'end_date harus >= start_date', path: ['end_date'] });

export const budgetUpdateSchema = z
  .object({
    budget_name: z.string().trim().min(1).max(80),
    amount_minor: positiveMinor,
    end_date: ymd.nullable(),
    is_archived: z.boolean(),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Tidak ada field yang diubah');
