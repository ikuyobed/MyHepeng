import { z } from 'zod';
import { uuid } from './common.ts';

const columnRef = z.union([z.string().min(1).max(100), z.number().int().min(0).max(200)]);

export const csvMappingSchema = z
  .object({
    delimiter: z.string().length(1).optional(),
    skipRows: z.number().int().min(0).max(50).optional(),
    hasHeader: z.boolean(),
    dateColumn: columnRef,
    dateFormat: z.enum(['yyyy-MM-dd', 'dd/MM/yyyy', 'dd-MM-yyyy', 'MM/dd/yyyy', 'dd MMM yyyy']),
    descriptionColumn: columnRef,
    externalIdColumn: columnRef.optional(),
    decimalSeparator: z.enum(['comma', 'dot', 'auto']),
    amount: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('signed'), column: columnRef, flipSign: z.boolean().optional() }),
      z.object({ kind: z.literal('debit_credit'), debitColumn: columnRef, creditColumn: columnRef }),
      z.object({
        kind: z.literal('amount_direction'),
        amountColumn: columnRef,
        directionColumn: columnRef,
        debitMarkers: z.array(z.string().min(1).max(20)).min(1).max(10),
        creditMarkers: z.array(z.string().min(1).max(20)).min(1).max(10),
      }),
    ]),
  })
  .strict();

export const csvImportSchema = z
  .object({
    wallet_id: uuid,
    file_name: z.string().trim().min(1).max(200),
    csv_text: z.string().min(1).max(5_000_000),
    mapping: csvMappingSchema,
  })
  .strict();
