import { z } from 'zod';
import { currencyCode, minorAmount } from './common.ts';

export const convertSchema = z.object({ amount_minor: minorAmount, from: currencyCode, to: currencyCode }).strict();

export const ratesQuery = z.object({
  base: currencyCode.default('USD'),
  quotes: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean) : undefined))
    .pipe(z.array(currencyCode).max(20).optional()),
});

export const ratesHistoryQuery = z.object({
  base: currencyCode,
  quote: currencyCode,
  days: z.coerce.number().int().min(1).max(730).default(90),
});
