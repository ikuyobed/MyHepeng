import { z } from 'zod';
import { isoDateTime, positiveMinor, uuid } from './common.ts';

export const TRANSACTION_TYPES = ['income', 'expense', 'transfer', 'adjustment'] as const;

const description = z.string().trim().max(200);
const notes = z.string().max(2000);

/** Income/expense. Mata uang & snapshot kurs ditentukan server dari wallet — klien tidak mengirimnya. */
export const transactionCreateSchema = z
  .object({
    transaction_type: z.enum(['income', 'expense']),
    wallet_id: uuid,
    category_id: uuid.nullish(),
    amount_minor: positiveMinor,
    transaction_date: isoDateTime,
    description: description.default(''),
    notes: notes.nullish(),
  })
  .strict();

export const transactionUpdateSchema = z
  .object({
    category_id: uuid.nullable(),
    amount_minor: positiveMinor,
    destination_amount_minor: positiveMinor,
    transaction_date: isoDateTime,
    description,
    notes: notes.nullable(),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Tidak ada field yang diubah');

export const transferCreateSchema = z
  .object({
    source_wallet_id: uuid,
    destination_wallet_id: uuid,
    amount_minor: positiveMinor,
    /** Wajib bila mata uang kedua wallet berbeda (jumlah yang benar-benar diterima). */
    destination_amount_minor: positiveMinor.optional(),
    transaction_date: isoDateTime,
    description: description.default(''),
    notes: notes.nullish(),
  })
  .strict()
  .refine((o) => o.source_wallet_id !== o.destination_wallet_id, {
    message: 'Wallet sumber dan tujuan harus berbeda',
    path: ['destination_wallet_id'],
  });

export const transactionListQuery = z.object({
  wallet_id: uuid.optional(),
  category_id: uuid.optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const idParam = z.object({ id: uuid });
