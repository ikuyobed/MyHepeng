import { MoneyError, parseMajorToMinor } from './money.ts';
import { formatYmd, parseYmd } from './time.ts';

/* ------------------------------------------------------------------ parser CSV (RFC 4180) */

export function detectDelimiter(firstLine: string): string {
  let best = ',';
  let bestCount = 0;
  for (const d of [',', ';', '\t', '|']) {
    const count = firstLine.split(d).length - 1;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsv(text: string, delimiter?: string, skipEmpty = true): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const delim = delimiter ?? detectDelimiter(s.split(/\r\n|\n|\r/, 1)[0] ?? '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return skipEmpty ? rows.filter((r) => !(r.length === 1 && (r[0] ?? '').trim() === '')) : rows;
}

/* ------------------------------------------------------------------ nominal & tanggal */

export type DecimalSeparator = 'comma' | 'dot' | 'auto';

/**
 * Ubah teks nominal dari statement ("Rp1.600.000,50", "(1,000.00)", "-5.000") menjadi
 * { negative, plain: "1600000.50" }. 'comma' = titik ribuan/koma desimal (id-ID), 'dot' = sebaliknya (en-US).
 * 'auto' menebak; kasus ambigu seperti "1.600" dianggap ribuan — set eksplisit di mapping bila perlu.
 */
export function normalizeAmount(raw: string, decimal: DecimalSeparator): { negative: boolean; plain: string } {
  let s = raw.trim();
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[^\d.,+-]/g, '');
  if (s.startsWith('-') || s.endsWith('-')) negative = true;
  s = s.replace(/[+-]/g, '');
  if (s === '') throw new MoneyError(`invalid amount: "${raw}"`);

  let dec: 'comma' | 'dot' | 'none' = 'none';
  if (decimal === 'comma') dec = 'comma';
  else if (decimal === 'dot') dec = 'dot';
  else {
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) dec = lastComma > lastDot ? 'comma' : 'dot';
    else {
      const sep = lastComma >= 0 ? ',' : lastDot >= 0 ? '.' : '';
      if (sep) {
        const count = s.split(sep).length - 1;
        const digitsAfter = s.length - s.lastIndexOf(sep) - 1;
        const isThousands = count > 1 || digitsAfter === 3;
        if (!isThousands) dec = sep === ',' ? 'comma' : 'dot';
      }
    }
  }
  const plain = dec === 'comma' ? s.replace(/\./g, '').replace(',', '.')
    : dec === 'dot' ? s.replace(/,/g, '')
    : s.replace(/[.,]/g, '');
  if (!/^\d+(\.\d+)?$/.test(plain)) throw new MoneyError(`invalid amount: "${raw}"`);
  return { negative, plain };
}

export function parseAmountToMinor(raw: string, decimal: DecimalSeparator, minorUnit: number): bigint {
  const { negative, plain } = normalizeAmount(raw, decimal);
  const v = parseMajorToMinor(plain, minorUnit);
  return negative ? -v : v;
}

export type DateFormat = 'yyyy-MM-dd' | 'dd/MM/yyyy' | 'dd-MM-yyyy' | 'MM/dd/yyyy' | 'dd MMM yyyy';

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7,
  agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

/** Kembalikan tanggal "YYYY-MM-DD". Bagian jam (jika ada) diabaikan. */
export function parseStatementDate(raw: string, format: DateFormat): string {
  const s = raw.trim();
  const fail = (): never => {
    throw new RangeError(`invalid date "${raw}" (expected ${format})`);
  };
  let y: number;
  let m: number;
  let d: number;
  if (format === 'dd MMM yyyy') {
    const t = /^(\d{1,2})[\s-]+([A-Za-z]{3,})\.?[\s-]+(\d{4})/.exec(s);
    if (!t) return fail();
    const month = MONTHS[(t[2] ?? '').slice(0, 3).toLowerCase()];
    if (!month) return fail();
    d = Number(t[1]);
    m = month;
    y = Number(t[3]);
  } else {
    const pattern = format === 'yyyy-MM-dd' ? /^(\d{4})-(\d{1,2})-(\d{1,2})/
      : format === 'dd/MM/yyyy' ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})/
      : format === 'dd-MM-yyyy' ? /^(\d{1,2})-(\d{1,2})-(\d{4})/
      : /^(\d{1,2})\/(\d{1,2})\/(\d{4})/;
    const t = pattern.exec(s);
    if (!t) return fail();
    const [a, b, c] = [Number(t[1]), Number(t[2]), Number(t[3])];
    if (format === 'yyyy-MM-dd') [y, m, d] = [a, b, c];
    else if (format === 'MM/dd/yyyy') [m, d, y] = [a, b, c];
    else [d, m, y] = [a, b, c];
  }
  const ymd = formatYmd(y, m, d);
  try {
    parseYmd(ymd);
  } catch {
    return fail();
  }
  return ymd;
}

/* ------------------------------------------------------------------ mapping statement */

export type ColumnRef = string | number; // nama header atau indeks kolom (0-based)

export type AmountMapping =
  | { kind: 'signed'; column: ColumnRef; flipSign?: boolean }
  | { kind: 'debit_credit'; debitColumn: ColumnRef; creditColumn: ColumnRef }
  | { kind: 'amount_direction'; amountColumn: ColumnRef; directionColumn: ColumnRef; debitMarkers: string[]; creditMarkers: string[] };

export interface CsvMapping {
  delimiter?: string;
  skipRows?: number; // baris pembuka sebelum header (judul laporan, dsb.)
  hasHeader: boolean;
  dateColumn: ColumnRef;
  dateFormat: DateFormat;
  descriptionColumn: ColumnRef;
  externalIdColumn?: ColumnRef;
  decimalSeparator: DecimalSeparator;
  amount: AmountMapping;
}

export interface ParsedRow {
  rowNumber: number; // nomor record dalam file (1-based)
  date: string; // YYYY-MM-DD (tanggal lokal pada statement)
  description: string;
  amountMinor: bigint; // bertanda: negatif = uang keluar
  externalId: string | null;
}
export interface ParseError {
  rowNumber: number;
  message: string;
}
export interface ParseResult {
  headers: string[] | null;
  rows: ParsedRow[];
  errors: ParseError[];
}

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function parseStatement(text: string, mapping: CsvMapping, minorUnit: number): ParseResult {
  const table = parseCsv(text, mapping.delimiter, false);
  const skip = mapping.skipRows ?? 0;
  const headerRow = mapping.hasHeader ? table[skip] ?? null : null;
  const headers = headerRow ? headerRow.map((h) => h.trim()) : null;
  const firstData = skip + (mapping.hasHeader ? 1 : 0);

  const resolve = (ref: ColumnRef, label: string): number => {
    if (typeof ref === 'number') return ref;
    if (!headers) throw new Error(`${label}: column name "${ref}" requires a header row`);
    const idx = headers.findIndex((h) => norm(h) === norm(ref));
    if (idx < 0) throw new Error(`${label}: column "${ref}" not found in header`);
    return idx;
  };

  const rows: ParsedRow[] = [];
  const errors: ParseError[] = [];
  let cols: {
    date: number; description: number; external: number | null;
    amount: number; debit: number; credit: number; direction: number;
  };
  try {
    const a = mapping.amount;
    cols = {
      date: resolve(mapping.dateColumn, 'dateColumn'),
      description: resolve(mapping.descriptionColumn, 'descriptionColumn'),
      external: mapping.externalIdColumn === undefined ? null : resolve(mapping.externalIdColumn, 'externalIdColumn'),
      amount: a.kind === 'signed' ? resolve(a.column, 'amount.column') : a.kind === 'amount_direction' ? resolve(a.amountColumn, 'amount.amountColumn') : -1,
      debit: a.kind === 'debit_credit' ? resolve(a.debitColumn, 'amount.debitColumn') : -1,
      credit: a.kind === 'debit_credit' ? resolve(a.creditColumn, 'amount.creditColumn') : -1,
      direction: a.kind === 'amount_direction' ? resolve(a.directionColumn, 'amount.directionColumn') : -1,
    };
  } catch (e) {
    return { headers, rows, errors: [{ rowNumber: skip + 1, message: (e as Error).message }] };
  }

  for (let i = firstData; i < table.length; i++) {
    const row = table[i]!;
    const rowNumber = i + 1;
    if (row.every((c) => c.trim() === '')) continue;
    const cell = (idx: number): string => (row[idx] ?? '').trim();
    try {
      const date = parseStatementDate(cell(cols.date), mapping.dateFormat);
      const description = cell(cols.description).replace(/\s+/g, ' ');
      const a = mapping.amount;
      const dec = mapping.decimalSeparator;
      let amountMinor: bigint;
      if (a.kind === 'signed') {
        amountMinor = parseAmountToMinor(cell(cols.amount), dec, minorUnit);
        if (a.flipSign) amountMinor = -amountMinor;
      } else if (a.kind === 'debit_credit') {
        const debitRaw = cell(cols.debit);
        const creditRaw = cell(cols.credit);
        const debit = debitRaw ? parseAmountToMinor(debitRaw, dec, minorUnit) : 0n;
        const credit = creditRaw ? parseAmountToMinor(creditRaw, dec, minorUnit) : 0n;
        if (debit !== 0n && credit !== 0n) throw new Error('both debit and credit are filled');
        amountMinor = credit !== 0n ? (credit < 0n ? -credit : credit) : -(debit < 0n ? -debit : debit);
      } else {
        const magnitude = parseAmountToMinor(cell(cols.amount), dec, minorUnit);
        const abs = magnitude < 0n ? -magnitude : magnitude;
        const marker = cell(cols.direction).toUpperCase();
        if (a.debitMarkers.some((m) => m.toUpperCase() === marker)) amountMinor = -abs;
        else if (a.creditMarkers.some((m) => m.toUpperCase() === marker)) amountMinor = abs;
        else throw new Error(`unknown direction marker "${cell(cols.direction)}"`);
      }
      if (amountMinor === 0n) throw new Error('amount is zero');
      const externalId = cols.external === null ? null : cell(cols.external) || null;
      rows.push({ rowNumber, date, description, amountMinor, externalId });
    } catch (e) {
      errors.push({ rowNumber, message: (e as Error).message });
    }
  }
  return { headers, rows, errors };
}

/* ------------------------------------------------------------------ deteksi duplikat */

/**
 * Kunci dedupe stabil per baris. Pakai ID eksternal bila ada; bila tidak, tanggal|nominal|deskripsi
 * ditambah penghitung kemunculan (`#n`) agar dua transaksi identik yang sah di hari yang sama tidak saling menimpa.
 */
export function buildDedupeKeys(rows: readonly ParsedRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    if (r.externalId) return r.externalId;
    const base = `${r.date}|${r.amountMinor}|${norm(r.description)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}#${n}`;
  });
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Nilai `external_transaction_id` untuk disimpan. ID eksternal asli dipakai apa adanya;
 * kunci turunan di-hash dan diberi prefiks `csvhash:`.
 */
export async function toExternalIds(rows: readonly ParsedRow[], keys: readonly string[]): Promise<string[]> {
  return Promise.all(
    rows.map(async (r, i) => (r.externalId ? r.externalId : `csvhash:${await sha256Hex(keys[i]!)}`)),
  );
}

/* ------------------------------------------------------------------ ekspor CSV */

/** Serialisasi CSV (CRLF). Sel teks yang diawali = + - @ diberi apostrof agar tidak dieksekusi sebagai formula spreadsheet. */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string | number | bigint | null | undefined>>): string {
  const esc = (v: string | number | bigint | null | undefined): string => {
    let s = v === null || v === undefined ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}
