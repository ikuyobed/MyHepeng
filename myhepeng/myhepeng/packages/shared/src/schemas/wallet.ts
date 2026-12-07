import { z } from 'zod';
import { currencyCode, minorAmount, uuid } from './common.ts';

export const WALLET_TYPES = ['digital_wallet', 'bank_account', 'cash', 'custom'] as const;

export const walletCreateSchema = z
  .object({
    wallet_name: z.string().trim().min(1).max(80),
    provider: z.string().trim().min(1).max(40).default('custom'),
    wallet_type: z.enum(WALLET_TYPES),
    currency_code: currencyCode,
    opening_balance_minor: minorAmount.default(0),
  })
  .strict();

export const walletUpdateSchema = z
  .object({
    wallet_name: z.string().trim().min(1).max(80),
    opening_balance_minor: minorAmount,
    is_active: z.boolean(),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Tidak ada field yang diubah');

export const reconcileSchema = z
  .object({ actual_balance_minor: minorAmount, note: z.string().max(500).optional() })
  .strict();

export const walletListQuery = z.object({ include_inactive: z.enum(['true', 'false']).default('false') });
export const walletIdParam = z.object({ id: uuid });

export const categoryCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    transaction_type: z.enum(['income', 'expense']),
    icon: z.string().max(40).nullish(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
  })
  .strict();

export const categoryUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    icon: z.string().max(40).nullable(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
    is_active: z.boolean(),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Tidak ada field yang diubah');
