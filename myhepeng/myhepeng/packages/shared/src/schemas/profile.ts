import { z } from 'zod';
import { currencyCode, isValidTimeZone } from './common.ts';

export const profileUpdateSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80),
    base_currency: currencyCode,
    timezone: z.string().refine(isValidTimeZone, 'Zona waktu tidak dikenal'),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Tidak ada field yang diubah');

export const dashboardQuery = z.object({
  range: z.enum(['today', 'this_week', 'this_month', 'last_month', 'this_year']).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  bucket: z.enum(['day', 'month']).default('day'),
});
