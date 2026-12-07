import { z } from 'zod';

export const uuid = z.string().uuid();
export const currencyCode = z.string().regex(/^[A-Z]{3}$/, 'Kode mata uang harus 3 huruf kapital');
/** Nominal dalam minor unit; integer aman JSON. */
export const minorAmount = z.number().int().safe();
export const positiveMinor = minorAmount.positive();
export const decimalString = z.string().regex(/^\d+(\.\d{1,12})?$/, 'Desimal tidak valid');
export const isoDateTime = z.string().datetime({ offset: true });
export const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format YYYY-MM-DD');
export const rangePreset = z.enum(['today', 'this_week', 'this_month', 'last_month', 'this_year']);

export const isValidTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
