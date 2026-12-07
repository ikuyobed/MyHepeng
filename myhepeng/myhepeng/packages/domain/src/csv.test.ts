import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDedupeKeys, normalizeAmount, parseAmountToMinor, parseCsv, parseStatement,
  parseStatementDate, toExternalIds, type CsvMapping,
} from './csv.ts';

test('parseCsv: kutip, koma/baris baru dalam kutip, CRLF, BOM, delimiter otomatis', () => {
  const text = '\uFEFFa;b;c\r\n1;"x;y";"he said ""hi"""\r\n"multi\nline";2;3\r\n\r\n';
  assert.deepEqual(parseCsv(text), [
    ['a', 'b', 'c'],
    ['1', 'x;y', 'he said "hi"'],
    ['multi\nline', '2', '3'],
  ]);
  assert.deepEqual(parseCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('5" pipe,x'), [['5" pipe', 'x']]); // kutip di tengah = literal
});

test('normalizeAmount: id-ID, en-US, negatif, kurung, simbol', () => {
  assert.deepEqual(normalizeAmount('Rp1.600.000,50', 'comma'), { negative: false, plain: '1600000.50' });
  assert.deepEqual(normalizeAmount('1,600,000.50', 'dot'), { negative: false, plain: '1600000.50' });
  assert.deepEqual(normalizeAmount('-5.000', 'comma'), { negative: true, plain: '5000' });
  assert.deepEqual(normalizeAmount('(1,000.00)', 'dot'), { negative: true, plain: '1000.00' });
  assert.deepEqual(normalizeAmount('1.600.000,50', 'auto'), { negative: false, plain: '1600000.50' });
  assert.deepEqual(normalizeAmount('1,600,000.50', 'auto'), { negative: false, plain: '1600000.50' });
  assert.deepEqual(normalizeAmount('1.600.000', 'auto'), { negative: false, plain: '1600000' });
  assert.deepEqual(normalizeAmount('12,5', 'auto'), { negative: false, plain: '12.5' });
  assert.throws(() => normalizeAmount('abc', 'auto'));
  assert.throws(() => normalizeAmount('', 'auto'));
  assert.equal(parseAmountToMinor('-1.600.000,5', 'comma', 2), -160000050n);
  assert.equal(parseAmountToMinor('1,005', 'dot', 2), 100500n); // koma = ribuan
  assert.throws(() => parseAmountToMinor('1.005', 'dot', 2)); // 3 desimal untuk mata uang 2 desimal
});

test('parseStatementDate', () => {
  assert.equal(parseStatementDate('2026-11-26 13:45:00', 'yyyy-MM-dd'), '2026-11-26');
  assert.equal(parseStatementDate('26/11/2026', 'dd/MM/yyyy'), '2026-11-26');
  assert.equal(parseStatementDate('11/26/2026', 'MM/dd/yyyy'), '2026-11-26');
  assert.equal(parseStatementDate('26-11-2026', 'dd-MM-yyyy'), '2026-11-26');
  assert.equal(parseStatementDate('05 Agu 2026', 'dd MMM yyyy'), '2026-08-05');
  assert.equal(parseStatementDate('5 Dec 2026', 'dd MMM yyyy'), '2026-12-05');
  assert.throws(() => parseStatementDate('31/02/2026', 'dd/MM/yyyy'), RangeError);
  assert.throws(() => parseStatementDate('2026/11/26', 'yyyy-MM-dd'), RangeError);
});

const base = { hasHeader: true, dateColumn: 'Tanggal', dateFormat: 'dd/MM/yyyy' as const, descriptionColumn: 'Keterangan', decimalSeparator: 'comma' as const };

test('parseStatement: kolom nominal bertanda', () => {
  const mapping: CsvMapping = { ...base, amount: { kind: 'signed', column: 'Nominal' }, externalIdColumn: 'Ref' };
  const csv = [
    'Tanggal;Keterangan;Nominal;Ref',
    '01/11/2026;Gaji November;5.000.000,00;R1',
    '02/11/2026;  Makan   siang ;-45.000,00;',
    '',
    '03/11/2026;Nol;0,00;',
    '31/02/2026;Tanggal rusak;1,00;',
  ].join('\n');
  const r = parseStatement(csv, mapping, 2);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { rowNumber: 2, date: '2026-11-01', description: 'Gaji November', amountMinor: 500000000n, externalId: 'R1' });
  assert.deepEqual(r.rows[1], { rowNumber: 3, date: '2026-11-02', description: 'Makan siang', amountMinor: -4500000n, externalId: null });
  assert.deepEqual(r.errors.map((e) => e.rowNumber), [5, 6]);
  assert.match(r.errors[0]!.message, /zero/);
});

test('parseStatement: debit/kredit terpisah, skipRows, tanpa header (indeks kolom)', () => {
  const mapping: CsvMapping = {
    hasHeader: false, skipRows: 2, delimiter: ',', dateColumn: 0, dateFormat: 'yyyy-MM-dd',
    descriptionColumn: 1, decimalSeparator: 'dot', amount: { kind: 'debit_credit', debitColumn: 2, creditColumn: 3 },
  };
  const csv = 'LAPORAN\nPeriode Nov\n2026-11-01,Gaji,,"5,000,000.00"\n2026-11-02,Kopi,25000.00,\n2026-11-03,Ganda,1.00,2.00';
  const r = parseStatement(csv, mapping, 2);
  assert.deepEqual(r.rows.map((x) => x.amountMinor), [500000000n, -2500000n]);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0]!.message, /both debit and credit/);
});

test('parseStatement: nominal + penanda arah, flipSign, kolom tidak ada', () => {
  const dir: CsvMapping = { ...base, decimalSeparator: 'dot', amount: { kind: 'amount_direction', amountColumn: 'Jumlah', directionColumn: 'DK', debitMarkers: ['DB', 'D'], creditMarkers: ['CR', 'K'] } };
  const r = parseStatement('Tanggal,Keterangan,Jumlah,DK\n01/11/2026,A,"1,000.00",db\n02/11/2026,B,"2,000.00",CR\n03/11/2026,C,"3,000.00",??', dir, 2);
  assert.deepEqual(r.rows.map((x) => x.amountMinor), [-100000n, 200000n]);
  assert.match(r.errors[0]!.message, /unknown direction marker/);

  const flip: CsvMapping = { ...base, amount: { kind: 'signed', column: 'N', flipSign: true } };
  assert.equal(parseStatement('Tanggal;Keterangan;N\n01/11/2026;X;10,00', flip, 2).rows[0]!.amountMinor, -1000n);

  const missing = parseStatement('A;B\n1;2', { ...base, amount: { kind: 'signed', column: 'N' } }, 2);
  assert.equal(missing.rows.length, 0);
  assert.match(missing.errors[0]!.message, /not found in header/);
});

test('dedupe: baris identik di hari sama tetap unik; ID eksternal dipakai langsung; hash stabil', async () => {
  const mapping: CsvMapping = { ...base, amount: { kind: 'signed', column: 'N' }, externalIdColumn: 'Ref' };
  const csv = 'Tanggal;Keterangan;N;Ref\n01/11/2026;Kopi;-25.000,00;\n01/11/2026;kopi ;-25.000,00;\n01/11/2026;Kopi;-25.000,00;\n02/11/2026;Gaji;1.000,00;ID-9';
  const { rows } = parseStatement(csv, mapping, 2);
  const keys = buildDedupeKeys(rows);
  assert.deepEqual(keys, ['2026-11-01|-2500000|kopi#1', '2026-11-01|-2500000|kopi#2', '2026-11-01|-2500000|kopi#3', 'ID-9']);
  const ids = await toExternalIds(rows, keys);
  assert.equal(new Set(ids).size, 4);
  assert.ok(ids[0]!.startsWith('csvhash:') && ids[0]!.length === 'csvhash:'.length + 64);
  assert.equal(ids[3], 'ID-9');
  assert.deepEqual(await toExternalIds(rows, keys), ids); // deterministik -> impor ulang terdeteksi duplikat
});

import { toCsv } from './csv.ts';

test('toCsv: escape & proteksi formula', () => {
  assert.equal(
    toCsv([['a', 'b,c', 'say "hi"'], [1, -5n, null], ['=SUM(A1)', '@x', 'line\nbreak']]),
    'a,"b,c","say ""hi"""\r\n1,-5,\r\n\'=SUM(A1),\'@x,"line\nbreak"\r\n',
  );
});
